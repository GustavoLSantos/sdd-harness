export type Policy = "full_history" | "artifact_boundary";

export type PhaseName = "specify" | "plan" | "tasks" | "implement" | "qa";

export type RunStatus = "pending" | "running" | "done" | "failed" | "aborted";

export type StopReason =
  | "qa_approved"
  | "max_qa_rounds"
  | "token_budget"
  | "cost_budget"
  | "timeout"
  | "missing_artifact"
  | "usage_limit"
  | "model_mismatch"
  | "error";

export interface ExperimentConfig {
  experimentName: string;
  model: string;
  /** ID exato que o evento system/init deve reportar. Divergencia encerra a execucao. */
  expectedModel: string | null;
  policies: Policy[];
  tasks: string[];
  repetitions: number;
  seed: number;
  allowedTools: string;
  permissionMode: string;
  phaseTimeoutMs: number;
  maxQaRounds: number;
  maxTokensPerRun: number;
  maxCostUsdPerRun: number;
  artifactsDirName: string;
  targetRepo: string | null;
  /** Diretorio de configuracao da CLI. Isola skills, agents e plugins do ambiente pessoal. */
  claudeConfigDir: string | null;
}

export interface PricingEntry {
  match: string;
  input: number;
  output: number;
  cache_read: number;
  cache_creation: number;
}

export interface Pricing {
  models: Record<string, PricingEntry>;
}

export interface CallUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  costUsd: number;
  numToolUses: number;
  ts: string;
}

export interface ToolUse {
  ts: string;
  toolName: string;
  target: string | null;
}

export interface ResultUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheCreationTokens: number | null;
  costUsdReported: number | null;
  rawJson: string;
}

export interface PhaseResult {
  sessionId: string | null;
  calls: CallUsage[];
  toolUses: ToolUse[];
  totalTokens: number;
  reportedCostUsd: number;
  exitCode: number | null;
  timedOut: boolean;
  usageLimitHit: boolean;
  resultText: string;
  transcriptPath: string;
  parseWarnings: string[];
  /** Agregado do evento final. Medida oficial da fase quando presente. */
  resultUsage: ResultUsage | null;
  /** Evento system/init verbatim: ambiente carregado pela CLI naquela fase. */
  initEvent: string | null;
}

export interface Cell {
  task: string;
  policy: Policy;
  repetition: number;
}
