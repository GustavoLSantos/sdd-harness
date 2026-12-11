import { readFileSync } from "node:fs";
import { join } from "node:path";
import { paths } from "./config.ts";
import { interpolate } from "./util.ts";
import type { PhaseName, Policy } from "./types.ts";

export interface PhaseContext {
  taskSlug: string;
  workspace: string;
  artifactsDir: string;
  qaRound: number;
  qaReportPath: string | null;
  /** session_id da fase anterior, independente da politica. */
  previousSessionId: string | null;
}

export interface Invocation {
  prompt: string;
  resumeSessionId: string | null;
}

/**
 * Unico ponto do harness em que a politica de contexto importa.
 * O texto do prompt e identico nas duas politicas: so o que o agente herda muda.
 */
export function buildPhaseInvocation(
  policy: Policy,
  phase: PhaseName,
  ctx: PhaseContext,
): Invocation {
  const template = readFileSync(join(paths.prompts, `${phase}.md`), "utf8");
  const prompt = interpolate(template, {
    TASK_TITLE: ctx.taskSlug,
    TASK_DIR: join(paths.tasks, ctx.taskSlug),
    WORKSPACE: ctx.workspace,
    ARTIFACTS_DIR: ctx.artifactsDir,
    QA_ROUND: String(ctx.qaRound),
    QA_REPORT: ctx.qaReportPath ?? "nenhum",
  });

  const resumeSessionId = policy === "full_history" ? ctx.previousSessionId : null;
  return { prompt, resumeSessionId };
}

/** Prompt do juiz: sempre sessao limpa, em qualquer politica. */
export function buildJudgeInvocation(ctx: PhaseContext): Invocation {
  const template = readFileSync(join(paths.prompts, "judge.md"), "utf8");
  const prompt = interpolate(template, {
    TASK_TITLE: ctx.taskSlug,
    TASK_DIR: join(paths.tasks, ctx.taskSlug),
    WORKSPACE: ctx.workspace,
    ARTIFACTS_DIR: ctx.artifactsDir,
    QA_ROUND: String(ctx.qaRound),
    QA_REPORT: ctx.qaReportPath ?? "nenhum",
  });
  return { prompt, resumeSessionId: null };
}
