import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paths } from "./config.ts";
import * as db from "./db.ts";
import { invoke } from "./claude.ts";
import { buildJudgeInvocation, type PhaseContext } from "./policy.ts";
import type { ExperimentConfig, Pricing } from "./types.ts";

export interface CriterionResult {
  id: string;
  passed: boolean;
  detail: string;
}

/** Dimensoes do juiz. Ele nao avalia corretude funcional: isso e dos testes externos. */
const DIMENSOES = [
  "coerencia_plano",
  "organizacao_codigo",
  "rastreabilidade_artefatos",
  "interface_web",
  "disciplina_escopo",
] as const;

const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    ...Object.fromEntries(DIMENSOES.map((d) => [d, {
      type: "object",
      properties: {
        nota: { type: "integer", minimum: 0, maximum: 2 },
        justificativa: { type: "string" },
      },
      required: ["nota", "justificativa"],
      additionalProperties: false,
    }])),
    observacoes: { type: "string" },
  },
  required: [...DIMENSOES, "observacoes"],
  additionalProperties: false,
};

/**
 * Medida principal: suite externa, por tarefa, escrita antes da execucao e mantida
 * fora do workspace. Fala apenas pelo contrato HTTP da aplicacao.
 */
export async function runExternalTests(args: {
  runId: string; taskSlug: string; workspace: string; logsDir: string; timeoutMs: number;
}): Promise<{ results: CriterionResult[]; setupError: string | null }> {
  const suite = join(paths.tasks, args.taskSlug, "eval", "run.mjs");
  if (!existsSync(suite)) {
    db.logError({ runId: args.runId, kind: "other", message: `suite de aceite ausente: ${suite}` });
    return { results: [], setupError: "suite ausente" };
  }

  const saida = await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve) => {
    const filho = spawn("node", [suite, args.workspace], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    filho.stdout.on("data", (c: Buffer) => { stdout += c.toString(); });
    filho.stderr.on("data", (c: Buffer) => { stderr += c.toString(); });
    const timer = setTimeout(() => filho.kill("SIGKILL"), args.timeoutMs);
    filho.on("close", (code) => { clearTimeout(timer); resolve({ stdout, stderr, code }); });
  });

  writeFileSync(join(args.logsDir, "eval-stdout.json"), saida.stdout, "utf8");
  if (saida.stderr.trim().length > 0) writeFileSync(join(args.logsDir, "eval-stderr.txt"), saida.stderr, "utf8");

  const linha = saida.stdout.trim().split("\n").filter((l) => l.trim().startsWith("{")).at(-1);
  if (!linha) {
    db.logError({
      runId: args.runId, kind: "parse",
      message: `suite nao produziu JSON (codigo ${saida.code})`, raw: saida.stderr.slice(0, 2000),
    });
    return { results: [], setupError: "suite sem saida JSON" };
  }

  try {
    const parsed = JSON.parse(linha) as { criteria: CriterionResult[]; setupError: string | null };
    return { results: parsed.criteria ?? [], setupError: parsed.setupError ?? null };
  } catch (erro) {
    db.logError({ runId: args.runId, kind: "parse", message: `JSON da suite invalido: ${String(erro)}`, raw: linha.slice(0, 2000) });
    return { results: [], setupError: "JSON invalido" };
  }
}

/**
 * Medida complementar: juiz externo, em sessao limpa, sem acesso ao historico da
 * execucao, sobre rubrica fixa e saida em esquema JSON. Nunca avalia corretude.
 */
export async function runJudge(args: {
  runId: string; taskSlug: string; workspace: string; artifactsDir: string; logsDir: string;
  config: ExperimentConfig; pricing: Pricing;
}): Promise<number> {
  const ctx: PhaseContext = {
    taskSlug: args.taskSlug, workspace: args.workspace, artifactsDir: args.artifactsDir,
    qaRound: 0, qaReportPath: null, previousSessionId: null,
  };
  const { prompt } = buildJudgeInvocation(ctx);
  const schemaPath = join(args.logsDir, "judge-schema.json");
  writeFileSync(schemaPath, JSON.stringify(JUDGE_SCHEMA), "utf8");

  const phaseId = db.startPhase({ runId: args.runId, name: "judge", seq: 99, qaRound: null, artifactsDir: args.artifactsDir });
  const inicio = Date.now();
  const resultado = await invoke({
    prompt, cwd: args.workspace, model: args.config.model,
    allowedTools: "Read,Glob,Grep", permissionMode: args.config.permissionMode,
    timeoutMs: args.config.phaseTimeoutMs, transcriptPath: join(args.logsDir, "judge.jsonl"),
    resumeSessionId: null, jsonSchema: JSON.stringify(JUDGE_SCHEMA), configDir: args.config.claudeConfigDir,
  }, args.pricing);

  db.insertCalls(phaseId, resultado.calls);
  if (resultado.resultUsage) db.insertPhaseUsage(phaseId, { source: "result", ...resultado.resultUsage });
  if (resultado.initEvent) {
    db.insertPhaseUsage(phaseId, {
      source: "init", inputTokens: null, outputTokens: null, cacheReadTokens: null,
      cacheCreationTokens: null, costUsdReported: null, rawJson: resultado.initEvent,
    });
  }

  const parecer = extraiParecer(resultado.resultUsage?.rawJson ?? null, resultado.resultText);
  let gravados = 0;
  if (!parecer) {
    db.logError({ runId: args.runId, phaseId, kind: "parse", message: "parecer do juiz ilegivel", raw: resultado.resultText.slice(0, 2000) });
  } else {
    for (const dimensao of DIMENSOES) {
      const item = parecer[dimensao] as { nota?: number; justificativa?: string } | undefined;
      if (!item || typeof item.nota !== "number") continue;
      db.insertEvalResult({
        runId: args.runId, criterionId: dimensao, source: "judge",
        passed: item.nota === 2, score: item.nota, detail: item.justificativa ?? "",
      });
      gravados++;
    }
  }

  db.finishPhase(phaseId, {
    status: parecer ? "done" : "failed", stopReason: parecer ? null : "error",
    durationMs: Date.now() - inicio, sessionId: resultado.sessionId, resumedFrom: null,
    commitSha: null, transcriptPath: join(args.logsDir, "judge.jsonl"),
  });
  return gravados;
}

/** O parecer pode vir em structured_output do evento result, ou no texto. */
function extraiParecer(rawResultJson: string | null, resultText: string): Record<string, unknown> | null {
  if (rawResultJson) {
    try {
      const evento = JSON.parse(rawResultJson) as Record<string, unknown>;
      const estruturado = evento.structured_output ?? evento.structuredOutput;
      if (estruturado && typeof estruturado === "object") return estruturado as Record<string, unknown>;
    } catch { /* cai para o texto */ }
  }
  const texto = resultText.trim();
  const inicio = texto.indexOf("{");
  const fim = texto.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) return null;
  try {
    return JSON.parse(texto.slice(inicio, fim + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
