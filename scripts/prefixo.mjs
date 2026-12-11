#!/usr/bin/env node
/**
 * Quanto da diferenca de custo entre as politicas vem do prefixo fixo de cada sessao nova.
 * Em artifact_boundary, a primeira chamada de cada fase depois do specify abre sessao nova e
 * escreve no cache o prefixo inteiro (prompt de sistema, ferramentas, listagem de skills e
 * plugins). Em full_history, a primeira chamada da fase retomada escreve so o prompt da fase.
 * Excesso de prefixo = soma, nas fases plan..qa, do cache creation da primeira chamada de AB
 * menos a mediana do mesmo valor em FH. E um limite superior do efeito do ambiente carregado.
 *
 * Uso: node scripts/prefixo.mjs   (sem argumentos; usa exp1 a8fc33c9 e exp2 a76425ad)
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(join(root, "data", "harness.db"), { readOnly: true });
const preco = JSON.parse(readFileSync(join(root, "config", "pricing.json"), "utf8")).models["sonnet-5-5"];
const mediana = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const FASES = ["plan", "tasks", "implement", "qa"];

for (const [prefixo, nome] of [["a8fc33c9", "Experimento 1"], ["a76425ad", "Experimento 2"]]) {
  const runs = db.prepare(`SELECT id, policy FROM runs WHERE experiment_id LIKE ? AND status = 'done'
    AND EXISTS (SELECT 1 FROM eval_results e WHERE e.run_id = runs.id AND e.source = 'test')`).all(prefixo + "%");
  const primeira = db.prepare(`SELECT c.cache_creation_tokens cc FROM calls c JOIN phases p ON p.id = c.phase_id
    WHERE p.run_id = ? AND p.name = ? AND (p.qa_round IS NULL OR p.qa_round = 1) ORDER BY c.seq LIMIT 1`);
  const porRun = (id) => FASES.map((f) => primeira.get(id, f)?.cc ?? 0);
  const fh = runs.filter((r) => r.policy === "full_history").map((r) => porRun(r.id));
  const ab = runs.filter((r) => r.policy === "artifact_boundary").map((r) => porRun(r.id));
  const base = mediana(fh.flat());
  const excesso = ab.map((v) => v.reduce((s, x) => s + (x - base), 0));
  const tok = mediana(excesso), usd = (tok * preco.cache_creation) / 1e6;

  const custo = (pol) => mediana(db.prepare(`SELECT r.id FROM runs r WHERE r.experiment_id LIKE ? AND r.policy = ? AND r.status = 'done'
      AND EXISTS (SELECT 1 FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test')`).all(prefixo + "%", pol).map(({ id }) => {
    const t = db.prepare(`SELECT sum(u.input_tokens) i, sum(u.output_tokens) o, sum(u.cache_read_tokens) cr, sum(u.cache_creation_tokens) cc
      FROM phases p JOIN phase_usage u ON u.phase_id = p.id AND u.source = 'result' WHERE p.run_id = ? AND p.name <> 'judge'`).get(id);
    return (t.i * preco.input + t.o * preco.output + t.cr * preco.cache_read + t.cc * preco.cache_creation) / 1e6;
  }));
  const cFH = custo("full_history"), cAB = custo("artifact_boundary"), dif = cAB - cFH;
  console.log(`${nome}: primeira chamada, cache creation mediano FH ${base} por fase; ` +
    `excesso de prefixo em AB ${Math.round(tok)} tokens por execucao (US$ ${usd.toFixed(3)}); ` +
    `diferenca de custo mediana US$ ${dif.toFixed(3)} (+${(100 * dif / cFH).toFixed(1)}%); ` +
    `prefixo explica ${(100 * usd / dif).toFixed(0)}% dela; sem ele, AB ficaria +${(100 * (dif - usd) / cFH).toFixed(1)}%`);
}
