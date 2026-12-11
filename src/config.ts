import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import type { ExperimentConfig, Pricing } from "./types.ts";
import { hashDir, hashTree, sha256 } from "./util.ts";

export const ROOT = resolve(import.meta.dirname, "..");

/** Campos que precisam existir e ter valor. */
const REQUIRED: (keyof ExperimentConfig)[] = [
  "experimentName", "model", "policies", "tasks", "repetitions", "seed",
  "allowedTools", "permissionMode", "phaseTimeoutMs", "maxQaRounds",
  "maxTokensPerRun", "maxCostUsdPerRun", "artifactsDirName",
];

/** Campos que precisam estar declarados, mas aceitam null como decisao explicita. */
const REQUIRED_PRESENT: (keyof ExperimentConfig)[] = [
  "expectedModel", "claudeConfigDir", "targetRepo",
];

/** Carrega e valida o experimento. Campo ausente e erro, nunca valor padrao silencioso. */
export function loadConfig(): { config: ExperimentConfig; raw: string; hash: string } {
  const path = join(ROOT, "config", "experiment.json");
  const raw = readFileSync(path, "utf8");
  const parsed = JSON.parse(raw) as Partial<ExperimentConfig>;

  const missing = REQUIRED.filter((k) => parsed[k] === undefined || parsed[k] === null);
  if (missing.length > 0) {
    throw new Error(`config/experiment.json: campos obrigatorios ausentes: ${missing.join(", ")}`);
  }
  const naoDeclarados = REQUIRED_PRESENT.filter((k) => !(k in parsed));
  if (naoDeclarados.length > 0) {
    throw new Error(
      `config/experiment.json: campos que precisam ser declarados, ainda que como null: ${naoDeclarados.join(", ")}`,
    );
  }
  if (!Array.isArray(parsed.policies) || parsed.policies.length === 0) {
    throw new Error("config/experiment.json: policies deve ser uma lista nao vazia");
  }
  if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
    throw new Error("config/experiment.json: tasks deve ser uma lista nao vazia");
  }
  if (!Number.isInteger(parsed.repetitions) || (parsed.repetitions as number) < 1) {
    throw new Error("config/experiment.json: repetitions deve ser inteiro >= 1");
  }
  if ((parsed.repetitions as number) < 3) {
    console.warn("AVISO: o protocolo exige 3 repeticoes por celula. Valor menor invalida a leitura de variabilidade.");
  }

  return { config: parsed as ExperimentConfig, raw, hash: sha256(raw) };
}

export function loadPricing(): Pricing {
  return JSON.parse(readFileSync(join(ROOT, "config", "pricing.json"), "utf8")) as Pricing;
}

export function promptsHash(): string {
  return hashDir(join(ROOT, "prompts"));
}

/**
 * Identidade do experimento: tudo que muda o comportamento de uma execucao.
 * Config, prompts, enunciados das tarefas, suites de avaliacao, template do workspace
 * e codigo do harness. Fora: docs/, scripts/, runs/, data/.
 */
export function experimentFingerprint(configRaw: string): string {
  return sha256([
    sha256(configRaw),
    hashDir(join(ROOT, "prompts")),
    hashTree(join(ROOT, "tasks")),
    hashTree(join(ROOT, "src"), [".ts", ".sql"]),
    hashTree(join(ROOT, "templates")),
  ].join("|"));
}

export function claudeVersion(): string {
  try {
    return execFileSync("claude", ["--version"], { encoding: "utf8" }).trim();
  } catch {
    throw new Error("CLI 'claude' nao encontrada no PATH. O harness depende dela.");
  }
}

export function harnessCommit(): string {
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
    const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim();
    return dirty.length > 0 ? `${sha}-dirty` : sha;
  } catch {
    return "no-git";
  }
}

export const paths = {
  root: ROOT,
  db: join(ROOT, "data", "harness.db"),
  runs: join(ROOT, "runs"),
  prompts: join(ROOT, "prompts"),
  tasks: join(ROOT, "tasks"),
  template: join(ROOT, "templates", "workspace"),
  schema: join(ROOT, "src", "schema.sql"),
};
