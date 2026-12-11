import { execFileSync } from "node:child_process";

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export function initRepo(workspace: string, branch: string): void {
  git(workspace, ["init", "--initial-branch", branch]);
  git(workspace, ["config", "user.name", "sdd-harness"]);
  git(workspace, ["config", "user.email", "harness@local"]);
  git(workspace, ["add", "-A"]);
  git(workspace, ["commit", "-m", `template: estado inicial (${branch})`, "--allow-empty"]);
}

/** Commita o estado da fase. Devolve o SHA, ou null se nada mudou. */
export function commitPhase(workspace: string, phase: string, runId: string): string | null {
  git(workspace, ["add", "-A"]);
  const pending = git(workspace, ["status", "--porcelain"]);
  if (pending.length === 0) return null;
  git(workspace, ["commit", "-m", `${phase}: ${runId}`]);
  return git(workspace, ["rev-parse", "HEAD"]);
}

export function tagPhase(workspace: string, tag: string): void {
  git(workspace, ["tag", tag]);
}

/** Envia a branch da execucao para o repositorio alvo, se configurado. */
export function pushToTarget(workspace: string, targetRepo: string, branch: string): void {
  git(workspace, ["remote", "add", "alvo", targetRepo]);
  git(workspace, ["push", "alvo", `HEAD:refs/heads/${branch}`]);
}
