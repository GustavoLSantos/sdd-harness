#!/usr/bin/env node
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { claudeVersion, experimentFingerprint, harnessCommit, loadConfig, loadPricing, paths, promptsHash } from "./config.ts";
import { supports } from "./capabilities.ts";
import * as db from "./db.ts";
import { abortCurrentRun, runCell } from "./runner.ts";
import { killActive } from "./claude.ts";
import { shuffle } from "./util.ts";
import type { Cell, Policy } from "./types.ts";

function buildMatrix(): Cell[] {
  const { config } = loadConfig();
  const cells: Cell[] = [];
  for (const task of config.tasks) {
    for (const policy of config.policies) {
      for (let rep = 1; rep <= config.repetitions; rep++) {
        cells.push({ task, policy, repetition: rep });
      }
    }
  }
  // Ordem aleatorizada por semente registrada: deriva temporal nao se concentra numa politica.
  return shuffle(cells, config.seed);
}

function cmdInit(): void {
  const { config, raw } = loadConfig();
  loadPricing();
  mkdirSync(paths.runs, { recursive: true });
  db.open();

  const problems: string[] = [];
  for (const task of config.tasks) {
    for (const file of ["task.md", "acceptance.md"]) {
      const path = join(paths.tasks, task, file);
      if (!existsSync(path)) problems.push(`faltando: ${path}`);
    }
  }
  for (const prompt of ["specify", "plan", "tasks", "implement", "qa", "judge"]) {
    const path = join(paths.prompts, `${prompt}.md`);
    if (!existsSync(path)) problems.push(`faltando: ${path}`);
  }
  if (!existsSync(paths.template)) problems.push(`faltando: ${paths.template}`);
  // A dependencia da aplicacao fica congelada no template: nenhuma execucao baixa pacote.
  if (!existsSync(join(paths.template, "node_modules", "express"))) {
    problems.push(
      `faltando: ${join(paths.template, "node_modules", "express")}. ` +
      `Rode uma vez: cd templates/workspace && npm install`,
    );
  }

  const version = (() => {
    try { return claudeVersion(); } catch (e) { problems.push(String(e instanceof Error ? e.message : e)); return "indisponivel"; }
  })();

  console.log(`experimento      ${config.experimentName}`);
  console.log(`modelo           ${config.model}`);
  console.log(`modelo esperado  ${config.expectedModel ?? "nao travado"}`);
  console.log(`ambiente CLI     ${config.claudeConfigDir ?? "o do usuario (skills e agents pessoais carregam)"}`);
  console.log(`politicas        ${config.policies.join(", ")}`);
  console.log(`tarefas          ${config.tasks.join(", ")}`);
  console.log(`repeticoes       ${config.repetitions}`);
  console.log(`celulas          ${config.tasks.length * config.policies.length * config.repetitions}`);
  console.log(`fingerprint      ${experimentFingerprint(raw).slice(0, 12)} (config + prompts + tasks + src + templates)`);
  console.log(`prompts hash     ${promptsHash().slice(0, 12)}`);
  console.log(`harness commit   ${harnessCommit().slice(0, 12)}`);
  console.log(`claude cli       ${version}`);
  const probe = ["--allowedTools", "--permission-mode", "--permission-prompts", "--json-schema", "--resume"];
  const missing = probe.filter((f) => !supports(f));
  console.log(`flags aceitas    ${probe.filter((f) => supports(f)).join(" ") || "nenhuma detectada"}`);
  if (missing.length > 0) {
    console.log(`flags ausentes    ${missing.join(" ")} (serao ignoradas, e registradas em errors)`);
  }
  console.log(`banco            ${paths.db}`);


  if (problems.length > 0) {
    console.error("\nPROBLEMAS:");
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log("\nok, pronto para executar.");
}

async function cmdRun(args: string[]): Promise<void> {
  const task = flag(args, "--task");
  const policy = flag(args, "--policy") as Policy | undefined;
  const rep = flag(args, "--rep");
  if (!task || !policy || !rep) {
    console.error("uso: sdd run --task <slug> --policy <full_history|artifact_boundary> --rep <n>");
    process.exit(1);
  }
  const outcome = await runCell({ task, policy, repetition: Number(rep) });
  report(outcome);
}

async function cmdMatrix(args: string[]): Promise<void> {
  const limit = Number(flag(args, "--limit") ?? "0");
  const dryRun = args.includes("--dry-run");
  const { config, raw } = loadConfig();
  const experimentId = db.insertExperiment({
    name: config.experimentName, configJson: raw, configHash: experimentFingerprint(raw), promptsHash: promptsHash(),
    model: config.model, claudeVersion: claudeVersion(), harnessCommit: harnessCommit(),
  });
  const done = db.completedCells(experimentId);
  const pending = buildMatrix().filter((c) => !done.has(`${c.task}|${c.policy}|${c.repetition}`));
  const selected = limit > 0 ? pending.slice(0, limit) : pending;

  console.log(`${done.size} celulas concluidas, ${pending.length} pendentes, ${selected.length} nesta rodada.`);
  if (dryRun) {
    selected.forEach((c, i) => console.log(`  ${i + 1}. ${c.task} / ${c.policy} / rep ${c.repetition}`));
    return;
  }
  // Execucao sempre em serie: paralelizar contamina tempo e disputa o limite da assinatura.
  for (const [index, cell] of selected.entries()) {
    console.log(`\n[${index + 1}/${selected.length}] ${cell.task} / ${cell.policy} / rep ${cell.repetition}`);
    const outcome = await runCell(cell, index);
    report(outcome);
  }
}

function cmdClean(): void {
  const n = db.abandonStaleRuns();
  console.log(n === 0 ? "nenhuma execucao presa." : `${n} execucao(oes) presa(s) marcada(s) como abortada(s).`);
}

function cmdStatus(): void {
  const rows = db.statusRows() as Record<string, unknown>[];
  if (rows.length === 0) { console.log("nenhuma execucao registrada."); return; }
  console.log("tarefa          politica            rep  tent status    motivo           qa  tokens      custo");
  for (const r of rows) {
    console.log(
      `${String(r.task_slug).padEnd(15)} ${String(r.policy).padEnd(19)} ${String(r.repetition).padEnd(4)} ` +
      `${String(r.attempt ?? 1).padEnd(4)} ` +
      `${String(r.status).padEnd(9)} ${String(r.stop_reason ?? "").padEnd(16)} ${String(r.qa_rounds).padEnd(3)} ` +
      `${String(r.total_tokens).padEnd(11)} ${Number(r.cost_usd_calculated).toFixed(2)}`,
    );
  }
}

function report(o: { runId: string; status: string; stopReason: string; totalTokens: number; costCalculated: number; qaRounds: number; corretude?: number | null }): void {
  console.log(`  run        ${o.runId}`);
  console.log(`  status     ${o.status} (${o.stopReason})`);
  console.log(`  rodadas QA ${o.qaRounds}`);
  console.log(`  tokens     ${o.totalTokens}`);
  console.log(`  custo est. US$ ${o.costCalculated.toFixed(2)}`);
  console.log(`  corretude  ${o.corretude === null || o.corretude === undefined ? "nao avaliada" : `${(o.corretude * 100).toFixed(1)}%`}`);
}

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

// Ctrl+C nao pode deixar a run presa em 'running': marca como abortada e encerra limpo.
let interrupting = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (interrupting) process.exit(130);
    interrupting = true;
    console.log("\ninterrompendo: matando a CLI e marcando a execucao como abortada...");
    killActive();
    try { abortCurrentRun("error"); } catch { /* best effort */ }
    setTimeout(() => process.exit(130), 1500);
  });
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case "init": cmdInit(); break;
  case "run": await cmdRun(rest); break;
  case "matrix": await cmdMatrix(rest); break;
  case "status": cmdStatus(); break;
  case "clean": cmdClean(); break;
  default:
    console.log("comandos: init | run --task X --policy Y --rep N | matrix [--limit N] [--dry-run] | status | clean");
    process.exit(command ? 1 : 0);
}
