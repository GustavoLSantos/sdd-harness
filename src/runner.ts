import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { experimentFingerprint, loadConfig, loadPricing, paths, promptsHash, claudeVersion, harnessCommit } from "./config.ts";
import * as db from "./db.ts";
import { calcCost, invoke } from "./claude.ts";
import { buildPhaseInvocation, type PhaseContext } from "./policy.ts";
import { buildManifest, writeManifest } from "./manifest.ts";
import { commitPhase, initRepo, pushToTarget } from "./vcs.ts";
import { runExternalTests, runJudge } from "./evaluator.ts";
import type { Cell, PhaseName, StopReason } from "./types.ts";

const BUILD_PHASES: PhaseName[] = ["specify", "plan", "tasks", "implement"];

/** Artefato que cada fase precisa produzir para liberar a seguinte. */
const EXPECTED_ARTIFACT: Record<PhaseName, (artifactsDir: string, qaRound: number) => string> = {
  specify: (d) => join(d, "spec.md"),
  plan: (d) => join(d, "plan.md"),
  tasks: (d) => join(d, "tasks.md"),
  implement: (d) => join(d, "implementation.md"),
  qa: (d, r) => join(d, `qa-report-${r}.md`),
};

/** Run em andamento, para que uma interrupcao nao deixe linha presa em 'running'. */
let currentRun: { runId: string; totals: () => { qaRounds: number; totalTokens: number; costReported: number; costCalculated: number } } | null = null;

export function abortCurrentRun(reason: StopReason = "error"): void {
  if (!currentRun) return;
  db.finishRun(currentRun.runId, "aborted", reason, currentRun.totals());
  db.logError({ runId: currentRun.runId, kind: "other", message: `execucao interrompida: ${reason}` });
  currentRun = null;
}

export interface RunOutcome {
  runId: string;
  status: "done" | "failed" | "aborted";
  stopReason: StopReason;
  totalTokens: number;
  costCalculated: number;
  qaRounds: number;
  /** Proporcao de criterios de aceite aprovados pela suite externa, ou null se nao avaliada. */
  corretude: number | null;
}

export async function runCell(cell: Cell, orderIndex = 0): Promise<RunOutcome> {
  const { config, raw, hash } = loadConfig();
  const pricing = loadPricing();
  const pHash = promptsHash();
  const version = claudeVersion();
  const commit = harnessCommit();

  // Repositorio sujo nao bloqueia mais: a identidade do experimento vem do fingerprint
  // do que afeta a execucao, e nao do commit. O estado sujo fica registrado.
  if (commit.endsWith("-dirty")) {
    db.logError({ kind: "other", message: "execucao iniciada com repositorio do harness sujo" });
  }

  const experimentId = db.insertExperiment({
    name: config.experimentName, configJson: raw, configHash: experimentFingerprint(raw), promptsHash: pHash,
    model: config.model, claudeVersion: version, harnessCommit: commit,
  });

  const branch = `run/${cell.task}/${cell.policy}/${cell.repetition}`;
  const runId = db.insertRun({
    experimentId, taskSlug: cell.task, policy: cell.policy, repetition: cell.repetition,
    model: config.model, claudeVersion: version, harnessCommit: commit, promptsHash: pHash,
    workspacePath: "", gitBranch: branch,
  });

  // Isolamento: toda execucao parte de uma copia limpa do template.
  const workspace = join(paths.runs, runId);
  mkdirSync(workspace, { recursive: true });
  cpSync(paths.template, workspace, { recursive: true });
  // O template guarda a config do agente como _claude/ porque .claude/ nao e gravavel
  // por ferramenta remota. Aqui ela volta ao nome que a CLI espera.
  const stagedClaudeDir = join(workspace, "_claude");
  if (existsSync(stagedClaudeDir)) renameSync(stagedClaudeDir, join(workspace, ".claude"));
  const artifactsDir = join(workspace, config.artifactsDirName);
  mkdirSync(artifactsDir, { recursive: true });
  const logsDir = join(workspace, ".harness");
  mkdirSync(logsDir, { recursive: true });

  db.open().prepare("UPDATE runs SET workspace_path = ? WHERE id = ?").run(workspace, runId);

  writeManifest(workspace, buildManifest({
    runId, experimentId, cell, config, claudeVersion: version, harnessCommit: commit,
    configHash: experimentFingerprint(raw), promptsHash: pHash, orderIndex,
  }));
  initRepo(workspace, branch);

  currentRun = {
    runId,
    totals: () => ({ qaRounds, totalTokens, costReported, costCalculated }),
  };

  let previousSessionId: string | null = null;
  let totalTokens = 0;
  let costReported = 0;
  let costCalculated = 0;
  let qaRounds = 0;
  let seq = 0;
  let stopReason: StopReason | null = null;

  const runPhase = async (phase: PhaseName, qaRound: number, qaReportPath: string | null) => {
    const phaseSeq = seq++;
    const phaseId = db.startPhase({
      runId, name: phase, seq: phaseSeq,
      qaRound: phase === "qa" || phase === "implement" ? qaRound : null,
      artifactsDir,
    });
    const ctx: PhaseContext = { taskSlug: cell.task, workspace, artifactsDir, qaRound, qaReportPath, previousSessionId };
    const { prompt, resumeSessionId } = buildPhaseInvocation(cell.policy, phase, ctx);

    const label = phase === "qa" || phase === "implement" ? `${phase}-${qaRound}` : phase;
    writeFileSync(join(logsDir, `prompt-${phaseSeq}-${label}.txt`), prompt, "utf8");
    const transcriptPath = join(logsDir, `${phaseSeq}-${label}.jsonl`);

    const started = Date.now();
    const result = await invoke({
      prompt, cwd: workspace, model: config.model, allowedTools: config.allowedTools,
      permissionMode: config.permissionMode, timeoutMs: config.phaseTimeoutMs,
      transcriptPath, resumeSessionId, configDir: config.claudeConfigDir,
    }, pricing);
    const durationMs = Date.now() - started;

    db.insertCalls(phaseId, result.calls);
    db.insertToolCalls(phaseId, result.toolUses);
    if (result.resultUsage) {
      db.insertPhaseUsage(phaseId, { source: "result", ...result.resultUsage });
    }
    // Proveniencia do ambiente: o que a CLI carregou nesta fase.
    if (result.initEvent) {
      db.insertPhaseUsage(phaseId, {
        source: "init", inputTokens: null, outputTokens: null, cacheReadTokens: null,
        cacheCreationTokens: null, costUsdReported: null, rawJson: result.initEvent,
      });
    } else {
      db.logError({ runId, phaseId, kind: "parse", message: "fase sem evento system/init" });
    }
    for (const warning of result.parseWarnings) {
      db.logError({ runId, phaseId, kind: "parse", message: warning });
    }

    // Medida oficial: o agregado do evento final. O somatorio por chamada e
    // fallback, porque o usage das mensagens intermediarias subestima a saida.
    const agg = result.resultUsage;
    const aggTotal = agg && agg.inputTokens !== null
      ? (agg.inputTokens ?? 0) + (agg.outputTokens ?? 0) +
        (agg.cacheReadTokens ?? 0) + (agg.cacheCreationTokens ?? 0)
      : null;
    totalTokens += aggTotal ?? result.totalTokens;
    costReported += result.reportedCostUsd;
    costCalculated += agg && agg.inputTokens !== null
      ? calcCost({
          model: config.model,
          inputTokens: agg.inputTokens ?? 0,
          outputTokens: agg.outputTokens ?? 0,
          cacheReadTokens: agg.cacheReadTokens ?? 0,
          cacheCreationTokens: agg.cacheCreationTokens ?? 0,
          costUsd: 0, numToolUses: 0, ts: "",
        }, pricing)
      : result.calls.reduce((s, c) => s + c.costUsd, 0);

    // O modelo e constante do experimento. O alias da CLI (por exemplo "sonnet")
    // pode resolver para versoes diferentes ao longo do tempo, o que invalidaria a
    // comparacao em silencio. Aqui a divergencia encerra a execucao.
    const efetivo = modelFromInit(result.initEvent);
    if (config.expectedModel && efetivo && efetivo !== config.expectedModel) {
      db.logError({
        runId, phaseId, kind: "other",
        message: `modelo efetivo "${efetivo}" difere do esperado "${config.expectedModel}"`,
      });
    }

    let phaseStop: StopReason | null = null;
    if (config.expectedModel && efetivo && efetivo !== config.expectedModel) phaseStop = "model_mismatch";
    else if (result.timedOut) phaseStop = "timeout";
    else if (result.usageLimitHit) phaseStop = "usage_limit";
    else if (!existsSync(EXPECTED_ARTIFACT[phase](artifactsDir, qaRound))) phaseStop = "missing_artifact";
    else if (totalTokens >= config.maxTokensPerRun) phaseStop = "token_budget";
    else if (costCalculated >= config.maxCostUsdPerRun) phaseStop = "cost_budget";

    const commitSha = commitPhase(workspace, label, runId);
    db.finishPhase(phaseId, {
      status: phaseStop ? "failed" : "done",
      stopReason: phaseStop,
      durationMs,
      sessionId: result.sessionId,
      resumedFrom: resumeSessionId,
      commitSha,
      transcriptPath,
    });

    // A sessao da fase vira a anterior apenas para efeito da politica full_history.
    previousSessionId = result.sessionId ?? previousSessionId;
    return phaseStop;
  };

  try {
    for (const phase of BUILD_PHASES) {
      const phaseStop = await runPhase(phase, 1, null);
      if (phaseStop) { stopReason = phaseStop; break; }
    }

    if (!stopReason) {
      for (let round = 1; round <= config.maxQaRounds; round++) {
        qaRounds = round;
        const qaStop = await runPhase("qa", round, null);
        if (qaStop) { stopReason = qaStop; break; }

        const reportPath = EXPECTED_ARTIFACT.qa(artifactsDir, round);
        const verdict = readVerdict(reportPath);
        if (verdict === "APROVADO") { stopReason = "qa_approved"; break; }
        if (verdict === null) {
          db.logError({ runId, kind: "parse", message: `veredito ilegivel em ${reportPath}` });
          stopReason = "error";
          break;
        }
        if (round === config.maxQaRounds) { stopReason = "max_qa_rounds"; break; }

        const fixStop = await runPhase("implement", round + 1, reportPath);
        if (fixStop) { stopReason = fixStop; break; }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    db.logError({ runId, kind: "crash", message });
    stopReason = "error";
  }

  const finalStop: StopReason = stopReason ?? "error";
  const status = finalStop === "qa_approved" ||
    finalStop === "max_qa_rounds" ||
    finalStop === "token_budget" ||
    finalStop === "cost_budget" ||
    finalStop === "timeout" ||
    finalStop === "missing_artifact"
    ? "done"          // encerramento previsto pelo protocolo: e dado valido
    : finalStop === "usage_limit"
      ? "aborted"     // repetir desde o inicio, a tentativa fica registrada
      : "failed";

  db.finishRun(runId, status, finalStop, { qaRounds, totalTokens, costReported, costCalculated });
  currentRun = null;

  // Avaliacao externa: medida principal. Roda sempre que ha implementacao a avaliar,
  // inclusive quando o QA nao aprovou: execucao reprovada tambem e dado.
  let corretude: number | null = null;
  const avaliavel = ["qa_approved", "max_qa_rounds", "token_budget", "cost_budget"].includes(finalStop);
  if (avaliavel) {
    try {
      const { results, setupError } = await runExternalTests({
        runId, taskSlug: cell.task, workspace, logsDir, timeoutMs: 180000,
      });
      for (const r of results) {
        db.insertEvalResult({
          runId, criterionId: r.id, source: "test", passed: r.passed, score: r.passed ? 1 : 0, detail: r.detail,
        });
      }
      if (results.length > 0) {
        corretude = results.filter((r) => r.passed).length / results.length;
      }
      if (setupError) {
        db.logError({ runId, kind: "other", message: `suite externa: ${setupError}` });
      }
    } catch (erro) {
      db.logError({ runId, kind: "crash", message: `avaliacao externa falhou: ${String(erro)}` });
    }

    try {
      await runJudge({
        runId, taskSlug: cell.task, workspace, artifactsDir, logsDir,
        config, pricing,
      });
    } catch (erro) {
      db.logError({ runId, kind: "crash", message: `juiz falhou: ${String(erro)}` });
    }
  }

  if (config.targetRepo) {
    try {
      pushToTarget(workspace, config.targetRepo, branch);
    } catch (error) {
      db.logError({ runId, kind: "other", message: `push para o repositorio alvo falhou: ${String(error)}` });
    }
  }

  return { runId, status, stopReason: finalStop, totalTokens, costCalculated, qaRounds, corretude };
}

/**
 * Le o veredito do relatorio de QA. Testa REPROVADO antes de APROVADO,
 * porque uma palavra contem a outra.
 */
function modelFromInit(initEvent: string | null): string | null {
  if (!initEvent) return null;
  try {
    const parsed = JSON.parse(initEvent) as Record<string, unknown>;
    return typeof parsed.model === "string" ? parsed.model : null;
  } catch {
    return null;
  }
}

export function readVerdict(reportPath: string): "APROVADO" | "REPROVADO" | null {
  if (!existsSync(reportPath)) return null;
  const text = readFileSync(reportPath, "utf8");
  const section = text.split(/^##\s*Veredito\s*$/im)[1];
  if (!section) return null;
  for (const line of section.split("\n")) {
    const value = line.trim().replace(/[*_`#]/g, "").toUpperCase();
    if (value.length === 0) continue;
    if (value.startsWith("REPROVADO")) return "REPROVADO";
    if (value.startsWith("APROVADO")) return "APROVADO";
    return null;
  }
  return null;
}
