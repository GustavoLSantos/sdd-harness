#!/usr/bin/env node
/**
 * B20.5: analise do experimento 2 (tarefa `inscricoes`) e comparacao com o experimento 1.
 * Mesma logica do b12.mjs: metricas de processo sem a fase do juiz, custo recalculado dos
 * tokens de cada fase, teste exato de Mann-Whitney por permutacao e delta de Cliff.
 *
 * Uso: node scripts/b20.mjs [--exp1 <prefixo>] [--exp2 <prefixo>]
 * Os prefixos sao do config_hash (fingerprint). Padrao: exp1 a8fc33c9 (id), exp2 927619ef (hash).
 * Saida: stdout e docs/resultados/exp2/b20.md, docs/resultados/exp2/execucoes.csv
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(join(root, "data", "harness.db"), { readOnly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const preco = JSON.parse(readFileSync(join(root, "config", "pricing.json"), "utf8")).models["sonnet-5-5"];
const custoDe = (t) => (t.i * preco.input + t.o * preco.output + t.cr * preco.cache_read + t.cc * preco.cache_creation) / 1e6;

const expId = (prefixo) => {
  const e = db.prepare("SELECT id FROM experiments WHERE id LIKE ? OR config_hash LIKE ?").all(prefixo + "%", prefixo + "%");
  if (e.length === 0) throw new Error(`experimento ${prefixo} nao encontrado`);
  return e.map((x) => x.id);
};
const EXP1 = expId(arg("--exp1", "a8fc33c9"));
const EXP2 = expId(arg("--exp2", "927619ef"));

function execucoes(ids) {
  const marcas = ids.map(() => "?").join(",");
  const runs = db.prepare(`SELECT r.id, r.task_slug tarefa, r.policy politica, r.repetition rep, r.qa_rounds qa,
      round((julianday(r.ended_at) - julianday(r.started_at)) * 86400) segundos,
      (SELECT round(100.0 * sum(passed) / count(*), 2) FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test') corretude,
      (SELECT avg(score) FROM eval_results e WHERE e.run_id = r.id AND e.source = 'judge') juiz
    FROM runs r WHERE r.experiment_id IN (${marcas}) AND r.status = 'done'
      AND EXISTS (SELECT 1 FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test')
    ORDER BY r.policy, r.task_slug, r.repetition`).all(...ids);
  const fases = db.prepare(`SELECT u.input_tokens i, u.output_tokens o, u.cache_read_tokens cr, u.cache_creation_tokens cc, p.duration_ms ms
    FROM phases p JOIN phase_usage u ON u.phase_id = p.id AND u.source = 'result' WHERE p.run_id = ? AND p.name <> 'judge'`);
  return runs.map((r) => {
    const f = fases.all(r.id);
    const s = f.reduce((a, x) => ({ i: a.i + x.i, o: a.o + x.o, cr: a.cr + x.cr, cc: a.cc + x.cc, ms: a.ms + (x.ms ?? 0) }), { i: 0, o: 0, cr: 0, cc: 0, ms: 0 });
    return { ...r, tokens: s.i + s.o + s.cr + s.cc, cache_read: s.cr, cache_creation: s.cc, saida: s.o,
      custo: custoDe(s), duracao: r.segundos };
  });
}

const mediana = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cliff = (a, b) => { let g = 0, l = 0; for (const x of a) for (const y of b) { if (x > y) g++; else if (x < y) l++; } return (g - l) / (a.length * b.length); };
function uDe(a, b) { let u = 0; for (const x of a) for (const y of b) u += x > y ? 1 : x === y ? 0.5 : 0; return u; }
function pExato(a, b) {
  const todos = [...a, ...b], n = a.length, media = (a.length * b.length) / 2, obs = Math.abs(uDe(a, b) - media);
  let extremos = 0, total = 0;
  const escolhe = (ini, sel) => {
    if (sel.length === n) {
      const ga = sel.map((i) => todos[i]), gb = todos.filter((_, i) => !sel.includes(i));
      total++; if (Math.abs(uDe(ga, gb) - media) >= obs - 1e-9) extremos++; return;
    }
    for (let i = ini; i < todos.length; i++) escolhe(i + 1, [...sel, i]);
  };
  escolhe(0, []);
  return { p: extremos / total, extremos, total };
}

const METRICAS = [["tokens", "Tokens totais"], ["cache_read", "Cache read"], ["cache_creation", "Cache creation"],
  ["saida", "Tokens de saida"], ["custo", "Custo estimado US$"], ["duracao", "Duracao (s)"], ["qa", "Rodadas de QA"],
  ["corretude", "Corretude (%)"], ["juiz", "Media do juiz (0 a 2)"]];
const fmt = (k, v) => k === "custo" ? v.toFixed(3) : k === "juiz" ? v.toFixed(2) : Math.round(v).toLocaleString("pt-BR");
const pct = (a, b) => b === 0 ? "0" : `${((a / b - 1) * 100).toFixed(1).replace(".", ",")}%`;

const linhas = [];
const out = (s = "") => { linhas.push(s); console.log(s); };

function tabela(titulo, runs) {
  const fh = runs.filter((r) => r.politica === "full_history"), ab = runs.filter((r) => r.politica === "artifact_boundary");
  out(`## ${titulo} (n = ${fh.length} + ${ab.length})\n`);
  out("| Metrica (mediana) | Full History | Artifact Boundary | Diferenca | p exato | delta Cliff |");
  out("| --- | --- | --- | --- | --- | --- |");
  const res = {};
  for (const [k, rot] of METRICAS) {
    const a = fh.map((r) => r[k]), b = ab.map((r) => r[k]);
    const ma = mediana(a), mb = mediana(b), t = pExato(b, a), d = cliff(b, a);
    res[k] = { fh: ma, ab: mb };
    out(`| ${rot} | ${fmt(k, ma)} | ${fmt(k, mb)} | ${pct(mb, ma)} | ${t.p.toFixed(3)} (${t.extremos}/${t.total}) | ${d >= 0 ? "+" : ""}${d.toFixed(2)} |`);
  }
  out();
  return res;
}

const r1 = execucoes(EXP1), r2 = execucoes(EXP2);
out("# B20.5: experimento 2 (`inscricoes`) e comparacao com o experimento 1\n");
out(`Gerado por \`node scripts/b20.mjs\`. Custo e estimativa de custo equivalente em API, recalculada dos tokens, nunca desembolso.\n`);
const s2 = tabela("Experimento 2, inscricoes", r2);
const s1 = tabela("Experimento 1, biblioteca e chamados", r1);

out("## Comparacao entre experimentos (medianas)\n");
out("| Metrica | Exp. 1 FH | Exp. 2 FH | Variacao FH | Exp. 1 AB | Exp. 2 AB | Variacao AB | Dif. AB/FH exp. 1 | Dif. AB/FH exp. 2 |");
out("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const k of ["tokens", "cache_read", "cache_creation", "custo", "duracao"]) {
  const [a, b] = [s1[k], s2[k]];
  out(`| ${k} | ${fmt(k, a.fh)} | ${fmt(k, b.fh)} | ${pct(b.fh, a.fh)} | ${fmt(k, a.ab)} | ${fmt(k, b.ab)} | ${pct(b.ab, a.ab)} | ${pct(a.ab, a.fh)} | ${pct(b.ab, b.fh)} |`);
}
out();
out("## Execucoes do experimento 2\n");
out("| Execucao | Politica | Rep | Tokens | Cache read | Cache creation | Saida | Custo US$ | Duracao s | QA | Corretude | Juiz |");
out("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of r2) out(`| ${r.id.slice(0, 8)} | ${r.politica} | ${r.rep} | ${fmt("tokens", r.tokens)} | ${fmt("tokens", r.cache_read)} | ${fmt("tokens", r.cache_creation)} | ${fmt("tokens", r.saida)} | ${r.custo.toFixed(3)} | ${Math.round(r.duracao)} | ${r.qa} | ${r.corretude} | ${r.juiz?.toFixed(2) ?? "-"} |`);

const dir = join(root, "docs", "resultados", "exp2");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "b20.md"), linhas.join("\n") + "\n");
const cols = ["id", "tarefa", "politica", "rep", "tokens", "cache_read", "cache_creation", "saida", "custo", "duracao", "qa", "corretude", "juiz"];
writeFileSync(join(dir, "execucoes.csv"), [cols.join(","), ...r2.map((r) => cols.map((c) => r[c] ?? "").join(","))].join("\n") + "\n");
