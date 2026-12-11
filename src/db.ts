import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { paths } from "./config.ts";
import { id, nowUtc, truncate } from "./util.ts";
import type { CallUsage, ToolUse } from "./types.ts";

const SCHEMA_VERSION = "3";

let db: DatabaseSync | null = null;

export function open(): DatabaseSync {
  if (db) return db;
  mkdirSync(dirname(paths.db), { recursive: true });
  db = new DatabaseSync(paths.db);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  return db;
}

/** Migracao idempotente: o banco nunca e recriado por conveniencia. */
function migrate(d: DatabaseSync): void {
  d.exec(readFileSync(paths.schema, "utf8"));
  const row = d.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
    | { value: string }
    | undefined;
  if (!row) {
    d.prepare("INSERT INTO meta (key, value) VALUES (?, ?)").run("schema_version", SCHEMA_VERSION);
  } else if (row.value === "1" || row.value === "2") {
    // v1 -> v2: phase_usage, ja criada pelo schema acima (IF NOT EXISTS).
    // v2 -> v3: remove o UNIQUE de runs, para permitir nova tentativa da mesma celula.
    rebuildRunsWithoutUnique(d);
    d.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(SCHEMA_VERSION);
  } else if (row.value !== SCHEMA_VERSION) {
    throw new Error(
      `Banco na versao de schema ${row.value}, harness espera ${SCHEMA_VERSION}. Escreva a migracao antes de rodar.`,
    );
  }
}

/**
 * SQLite nao remove constraint com ALTER. Reconstroi a tabela preservando as linhas.
 * ALTER TABLE ... RENAME reescreve as referencias das outras tabelas, por isso a
 * tabela nova nasce com nome definitivo e o rename final acontece com
 * legacy_alter_table ligado, que preserva as FKs de phases, eval_results e errors.
 */
function rebuildRunsWithoutUnique(d: DatabaseSync): void {
  const sql = d.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='runs'").get() as
    | { sql: string }
    | undefined;
  if (!sql || !sql.sql.includes("UNIQUE")) return;

  d.exec("PRAGMA foreign_keys = OFF;");
  d.exec("PRAGMA legacy_alter_table = ON;");
  d.exec("BEGIN;");
  try {
    d.exec(`CREATE TABLE runs_new (
      id TEXT PRIMARY KEY,
      experiment_id TEXT NOT NULL REFERENCES experiments(id),
      task_slug TEXT NOT NULL,
      policy TEXT NOT NULL CHECK (policy IN ('full_history','artifact_boundary')),
      repetition INTEGER NOT NULL,
      status TEXT NOT NULL,
      stop_reason TEXT,
      started_at TEXT,
      ended_at TEXT,
      model TEXT NOT NULL,
      claude_version TEXT NOT NULL,
      harness_commit TEXT NOT NULL,
      prompts_hash TEXT NOT NULL,
      workspace_path TEXT NOT NULL,
      git_branch TEXT,
      qa_rounds INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      cost_usd_reported REAL NOT NULL DEFAULT 0,
      cost_usd_calculated REAL NOT NULL DEFAULT 0,
      attempt INTEGER NOT NULL DEFAULT 1
    );`);
    d.exec(`INSERT INTO runs_new (id, experiment_id, task_slug, policy, repetition, status, stop_reason,
      started_at, ended_at, model, claude_version, harness_commit, prompts_hash, workspace_path,
      git_branch, qa_rounds, total_tokens, cost_usd_reported, cost_usd_calculated)
      SELECT id, experiment_id, task_slug, policy, repetition, status, stop_reason,
      started_at, ended_at, model, claude_version, harness_commit, prompts_hash, workspace_path,
      git_branch, qa_rounds, total_tokens, cost_usd_reported, cost_usd_calculated FROM runs;`);
    d.exec("DROP TABLE runs;");
    d.exec("ALTER TABLE runs_new RENAME TO runs;");
    d.exec("COMMIT;");
  } catch (error) {
    d.exec("ROLLBACK;");
    throw error;
  }
  d.exec("PRAGMA legacy_alter_table = OFF;");
  d.exec("PRAGMA foreign_keys = ON;");
}

export function insertExperiment(e: {
  name: string; configJson: string; configHash: string; promptsHash: string;
  model: string; claudeVersion: string; harnessCommit: string; notes?: string;
}): string {
  const d = open();
  // Identidade pelo fingerprint do que afeta a execucao. O commit fica como proveniencia.
  const existing = d
    .prepare("SELECT id FROM experiments WHERE config_hash = ?")
    .get(e.configHash) as { id: string } | undefined;
  if (existing) return existing.id;

  const expId = id();
  d.prepare(
    `INSERT INTO experiments (id, created_at, name, config_json, config_hash, prompts_hash, model, claude_version, harness_commit, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(expId, nowUtc(), e.name, e.configJson, e.configHash, e.promptsHash, e.model, e.claudeVersion, e.harnessCommit, e.notes ?? null);
  return expId;
}

export function insertRun(r: {
  experimentId: string; taskSlug: string; policy: string; repetition: number;
  model: string; claudeVersion: string; harnessCommit: string; promptsHash: string;
  workspacePath: string; gitBranch: string;
}): string {
  const d = open();
  const previous = d
    .prepare("SELECT count(*) n FROM runs WHERE experiment_id = ? AND task_slug = ? AND policy = ? AND repetition = ?")
    .get(r.experimentId, r.taskSlug, r.policy, r.repetition) as { n: number };
  const attempt = previous.n + 1;

  const runId = id();
  d.prepare(
    `INSERT INTO runs (id, experiment_id, task_slug, policy, repetition, status, started_at,
       model, claude_version, harness_commit, prompts_hash, workspace_path, git_branch, attempt)
     VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(runId, r.experimentId, r.taskSlug, r.policy, r.repetition, nowUtc(),
    r.model, r.claudeVersion, r.harnessCommit, r.promptsHash, r.workspacePath, r.gitBranch, attempt);
  return runId;
}

export function finishRun(runId: string, status: string, stopReason: string, totals: {
  qaRounds: number; totalTokens: number; costReported: number; costCalculated: number;
}): void {
  open()
    .prepare(
      `UPDATE runs SET status = ?, stop_reason = ?, ended_at = ?, qa_rounds = ?,
         total_tokens = ?, cost_usd_reported = ?, cost_usd_calculated = ? WHERE id = ?`,
    )
    .run(status, stopReason, nowUtc(), totals.qaRounds, totals.totalTokens,
      totals.costReported, totals.costCalculated, runId);
}

export function startPhase(p: {
  runId: string; name: string; seq: number; qaRound: number | null; artifactsDir: string;
}): string {
  const phaseId = id();
  open()
    .prepare(
      `INSERT INTO phases (id, run_id, name, seq, qa_round, started_at, status, artifacts_dir)
       VALUES (?, ?, ?, ?, ?, ?, 'running', ?)`,
    )
    .run(phaseId, p.runId, p.name, p.seq, p.qaRound, nowUtc(), p.artifactsDir);
  return phaseId;
}

export function finishPhase(phaseId: string, p: {
  status: string; stopReason: string | null; durationMs: number;
  sessionId: string | null; resumedFrom: string | null;
  commitSha: string | null; transcriptPath: string;
}): void {
  open()
    .prepare(
      `UPDATE phases SET status = ?, stop_reason = ?, ended_at = ?, duration_ms = ?,
         session_id = ?, resumed_from_session = ?, commit_sha = ?, transcript_path = ? WHERE id = ?`,
    )
    .run(p.status, p.stopReason, nowUtc(), p.durationMs, p.sessionId, p.resumedFrom,
      p.commitSha, p.transcriptPath, phaseId);
}

export function insertCalls(phaseId: string, calls: CallUsage[]): void {
  const stmt = open().prepare(
    `INSERT INTO calls (id, phase_id, seq, ts, model, input_tokens, output_tokens,
       cache_read_tokens, cache_creation_tokens, cost_usd, num_tool_uses)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  calls.forEach((c, i) => {
    stmt.run(id(), phaseId, i, c.ts, c.model, c.inputTokens, c.outputTokens,
      c.cacheReadTokens, c.cacheCreationTokens, c.costUsd, c.numToolUses);
  });
}

export function insertToolCalls(phaseId: string, uses: ToolUse[]): void {
  const stmt = open().prepare(
    "INSERT INTO tool_calls (id, phase_id, ts, tool_name, target) VALUES (?, ?, ?, ?, ?)",
  );
  for (const u of uses) {
    stmt.run(id(), phaseId, u.ts, u.toolName, u.target === null ? null : truncate(u.target));
  }
}

export function insertPhaseUsage(phaseId: string, u: {
  source: string;
  inputTokens: number | null; outputTokens: number | null;
  cacheReadTokens: number | null; cacheCreationTokens: number | null;
  costUsdReported: number | null; rawJson: string;
}): void {
  open()
    .prepare(
      `INSERT INTO phase_usage (id, phase_id, source, input_tokens, output_tokens,
         cache_read_tokens, cache_creation_tokens, cost_usd_reported, raw_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id(), phaseId, u.source, u.inputTokens, u.outputTokens, u.cacheReadTokens,
      u.cacheCreationTokens, u.costUsdReported, u.rawJson);
}

/** Marca como abortada toda run que ficou presa em 'running' (processo interrompido). */
export function abandonStaleRuns(): number {
  const d = open();
  const rows = d.prepare("SELECT id FROM runs WHERE status = 'running'").all() as { id: string }[];
  for (const r of rows) {
    d.prepare("UPDATE runs SET status = 'aborted', stop_reason = 'interrupted', ended_at = ? WHERE id = ?")
      .run(nowUtc(), r.id);
    d.prepare("UPDATE phases SET status = 'aborted', stop_reason = 'interrupted' WHERE run_id = ? AND status = 'running'")
      .run(r.id);
  }
  return rows.length;
}

export function insertEvalResult(r: {
  runId: string; criterionId: string; source: "test" | "judge";
  passed: boolean; score?: number | null; detail?: string;
}): void {
  open()
    .prepare(
      `INSERT INTO eval_results (id, run_id, criterion_id, source, passed, score, detail, evaluated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id(), r.runId, r.criterionId, r.source, r.passed ? 1 : 0, r.score ?? null, r.detail ?? null, nowUtc());
}

export function logError(e: {
  runId?: string | null; phaseId?: string | null; kind: string; message: string; raw?: string;
}): void {
  open()
    .prepare("INSERT INTO errors (id, run_id, phase_id, ts, kind, message, raw) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id(), e.runId ?? null, e.phaseId ?? null, nowUtc(), e.kind, e.message, e.raw ?? null);
}

export function completedCells(experimentId: string): Set<string> {
  const rows = open()
    .prepare("SELECT task_slug, policy, repetition FROM runs WHERE experiment_id = ? AND status = 'done'")
    .all(experimentId) as { task_slug: string; policy: string; repetition: number }[];
  return new Set(rows.map((r) => `${r.task_slug}|${r.policy}|${r.repetition}`));
}

export function statusRows(): unknown[] {
  return open()
    .prepare(
      `SELECT task_slug, policy, repetition, attempt, status, stop_reason, qa_rounds,
              total_tokens, cost_usd_calculated FROM runs
       ORDER BY task_slug, policy, repetition, attempt`,
    )
    .all();
}
