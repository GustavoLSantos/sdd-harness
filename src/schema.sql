-- Schema do harness. O banco guarda medida e proveniencia, nunca conteudo.
-- Transcripts, artefatos e codigo ficam no disco e no git, referenciados por caminho.

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiments (
  id             TEXT PRIMARY KEY,
  created_at     TEXT NOT NULL,
  name           TEXT NOT NULL,
  config_json    TEXT NOT NULL,
  config_hash    TEXT NOT NULL,
  prompts_hash   TEXT NOT NULL,
  model          TEXT NOT NULL,
  claude_version TEXT NOT NULL,
  harness_commit TEXT NOT NULL,
  notes          TEXT
);

CREATE TABLE IF NOT EXISTS runs (
  id                  TEXT PRIMARY KEY,
  experiment_id       TEXT NOT NULL REFERENCES experiments(id),
  task_slug           TEXT NOT NULL,
  policy              TEXT NOT NULL CHECK (policy IN ('full_history','artifact_boundary')),
  repetition          INTEGER NOT NULL,
  status              TEXT NOT NULL,
  stop_reason         TEXT,
  started_at          TEXT,
  ended_at            TEXT,
  model               TEXT NOT NULL,
  claude_version      TEXT NOT NULL,
  harness_commit      TEXT NOT NULL,
  prompts_hash        TEXT NOT NULL,
  workspace_path      TEXT NOT NULL,
  git_branch          TEXT,
  qa_rounds           INTEGER NOT NULL DEFAULT 0,
  total_tokens        INTEGER NOT NULL DEFAULT 0,
  cost_usd_reported   REAL NOT NULL DEFAULT 0,
  cost_usd_calculated REAL NOT NULL DEFAULT 0,
  attempt             INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS phases (
  id                   TEXT PRIMARY KEY,
  run_id               TEXT NOT NULL REFERENCES runs(id),
  name                 TEXT NOT NULL,
  seq                  INTEGER NOT NULL,
  qa_round             INTEGER,
  session_id           TEXT,
  resumed_from_session TEXT,
  started_at           TEXT NOT NULL,
  ended_at             TEXT,
  duration_ms          INTEGER,
  status               TEXT NOT NULL,
  stop_reason          TEXT,
  commit_sha           TEXT,
  artifacts_dir        TEXT,
  transcript_path      TEXT
);

CREATE TABLE IF NOT EXISTS calls (
  id                    TEXT PRIMARY KEY,
  phase_id              TEXT NOT NULL REFERENCES phases(id),
  seq                   INTEGER NOT NULL,
  ts                    TEXT NOT NULL,
  model                 TEXT NOT NULL,
  input_tokens          INTEGER NOT NULL DEFAULT 0,
  output_tokens         INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens     INTEGER NOT NULL DEFAULT 0,
  cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd              REAL NOT NULL DEFAULT 0,
  duration_ms           INTEGER,
  num_tool_uses         INTEGER NOT NULL DEFAULT 0
);

-- Uso agregado reportado pelo evento final da CLI. E a medida oficial da fase:
-- o usage das mensagens intermediarias e parcial e subestima tokens de saida.
-- raw_json guarda o evento inteiro, para re-derivar qualquer campo depois.
CREATE TABLE IF NOT EXISTS phase_usage (
  id                    TEXT PRIMARY KEY,
  phase_id              TEXT NOT NULL REFERENCES phases(id),
  source                TEXT NOT NULL,
  input_tokens          INTEGER,
  output_tokens         INTEGER,
  cache_read_tokens     INTEGER,
  cache_creation_tokens INTEGER,
  cost_usd_reported     REAL,
  raw_json              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id        TEXT PRIMARY KEY,
  phase_id  TEXT NOT NULL REFERENCES phases(id),
  ts        TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  target    TEXT,
  ok        INTEGER,
  duration_ms INTEGER
);

CREATE TABLE IF NOT EXISTS retrieval_queries (
  id              TEXT PRIMARY KEY,
  phase_id        TEXT NOT NULL REFERENCES phases(id),
  ts              TEXT NOT NULL,
  query           TEXT NOT NULL,
  hits            INTEGER NOT NULL,
  tokens_returned INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_results (
  id           TEXT PRIMARY KEY,
  run_id       TEXT NOT NULL REFERENCES runs(id),
  criterion_id TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('test','judge')),
  passed       INTEGER NOT NULL,
  score        REAL,
  detail       TEXT,
  evaluated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS errors (
  id       TEXT PRIMARY KEY,
  run_id   TEXT REFERENCES runs(id),
  phase_id TEXT REFERENCES phases(id),
  ts       TEXT NOT NULL,
  kind     TEXT NOT NULL,
  message  TEXT NOT NULL,
  raw      TEXT
);

CREATE INDEX IF NOT EXISTS idx_phases_run  ON phases(run_id);
CREATE INDEX IF NOT EXISTS idx_calls_phase ON calls(phase_id);
CREATE INDEX IF NOT EXISTS idx_tools_phase ON tool_calls(phase_id);
CREATE INDEX IF NOT EXISTS idx_eval_run    ON eval_results(run_id);
