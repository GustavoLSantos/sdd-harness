import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { platform, release, arch } from "node:os";
import { nowUtc } from "./util.ts";
import type { Cell, ExperimentConfig } from "./types.ts";

export interface Manifest {
  runId: string;
  experimentId: string;
  cell: Cell;
  model: string;
  claudeVersion: string;
  harnessCommit: string;
  configHash: string;
  promptsHash: string;
  seed: number;
  orderIndex: number;
  os: { platform: string; release: string; arch: string };
  claudeConfigDir: string | null;
  startedAt: string;
  endedAt?: string;
  stopReason?: string;
}

export function writeManifest(workspace: string, m: Manifest): void {
  writeFileSync(join(workspace, "manifest.json"), JSON.stringify(m, null, 2) + "\n", "utf8");
}

export function buildManifest(args: {
  runId: string; experimentId: string; cell: Cell; config: ExperimentConfig;
  claudeVersion: string; harnessCommit: string; configHash: string; promptsHash: string;
  orderIndex: number;
}): Manifest {
  return {
    runId: args.runId,
    experimentId: args.experimentId,
    cell: args.cell,
    model: args.config.model,
    claudeVersion: args.claudeVersion,
    harnessCommit: args.harnessCommit,
    configHash: args.configHash,
    promptsHash: args.promptsHash,
    seed: args.config.seed,
    orderIndex: args.orderIndex,
    os: { platform: platform(), release: release(), arch: arch() },
    claudeConfigDir: args.config.claudeConfigDir,
    startedAt: nowUtc(),
  };
}
