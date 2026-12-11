#!/usr/bin/env node
/**
 * B12: analise consolidada do experimento 1.
 *
 *   1. Restringe ao experimento oficial (o de mais execucoes avaliadas pela suite externa),
 *      em todas as secoes, sem misturar pilotos.
 *   2. Exclui a fase `judge` das metricas de processo: o juiz e instrumento de avaliacao,
 *      fora do fluxo SDD.
 *   3. Custo por fase e recalculado dos tokens da propria fase. Em sessao retomada
 *      (full_history), `total_cost_usd` e `modelUsage` do evento `result` sao CUMULATIVOS
 *      na sessao, enquanto `usage` e da invocacao. Somar o custo reportado por fase conta
 *      a mesma despesa varias vezes.
 *   4. Mann-Whitney com p exato por enumeracao (C(12,6) = 924), delta de Cliff e
 *      estimador de Hodges-Lehmann.
 *
 * Nao altera o banco. Escreve em docs/resultados/.
 * Uso: node scripts/b12.mjs
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const db = new DatabaseSync(join(root, "data", "harness.db"), { readOnly: true });
const OUT = join(root, "docs", "resultados");
mkdirSync(OUT, { recursive: true });

const preco = JSON.parse(readFileSync(join(root, "config", "pricing.json"), "utf8")).models["sonnet-5-5"];
const POLITICAS = ["full_history", "artifact_boundary"];
const ROTULO = { full_history: "Full History", artifact_boundary: "Artifact Boundary" };
const ROT_TEX = { full_history: "\\texttt{full\\_history}", artifact_boundary: "\\texttt{artifact\\_boundary}" };
const FASES = ["specify", "plan", "tasks", "implement", "qa"];
const custoDe = (t) =>
  (t.i * preco.input + t.o * preco.output + t.cr * preco.cache_read + t.cc * preco.cache_creation) / 1e6;

const log = [];
const out = (s = "") => { log.push(s); console.log(s); };

/* ---------- experimento oficial ---------- */
const EVAL = `EXISTS (SELECT 1 FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test')`;
const exps = db.prepare(`SELECT r.experiment_id id, count(*) n FROM runs r
  WHERE r.status = 'done' AND ${EVAL} GROUP BY 1 ORDER BY n DESC`).all();
if (exps.length !== 1) out(`ATENCAO: ${exps.length} experimentos com execucoes avaliadas; usando o maior.`);
const EXP = exps[0].id;

/* ---------- fases ---------- */
const fases = db.prepare(`
  SELECT r.id run_id, r.task_slug tarefa, r.policy politica, r.repetition rep, r.attempt tentativa,
         p.id phase_id, p.name fase, p.seq, p.qa_round, p.duration_ms,
         u.input_tokens i, u.output_tokens o, u.cache_read_tokens cr, u.cache_creation_tokens cc,
         u.cost_usd_reported custo_cli,
         (SELECT count(*) FROM tool_calls t WHERE t.phase_id = p.id) ferramentas
  FROM runs r JOIN phases p ON p.run_id = r.id
  JOIN phase_usage u ON u.phase_id = p.id AND u.source = 'result'
  WHERE r.experiment_id = ? AND r.status = 'done' AND ${EVAL}
  ORDER BY r.policy, r.task_slug, r.repetition, p.seq`).all(EXP)
  .map((f) => ({ ...f, tokens: f.i + f.o + f.cr + f.cc, custo: custoDe(f) }));

/* ---------- execucoes ---------- */
const runs = db.prepare(`
  SELECT r.id, r.task_slug tarefa, r.policy politica, r.repetition rep, r.attempt tentativa, r.qa_rounds,
         r.total_tokens, r.cost_usd_calculated,
         round((julianday(r.ended_at) - julianday(r.started_at)) * 86400) segundos,
         (SELECT round(100.0 * sum(e.passed) / count(*), 2) FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test') corretude,
         (SELECT count(*) FROM eval_results e WHERE e.run_id = r.id AND e.source = 'test') criterios,
         (SELECT avg(j.score) FROM eval_results j WHERE j.run_id = r.id AND j.source = 'judge') juiz
  FROM runs r WHERE r.experiment_id = ? AND r.status = 'done' AND ${EVAL}
  ORDER BY r.policy, r.task_slug, r.repetition`).all(EXP);

const execucoes = runs.map((r) => {
  const fs = fases.filter((f) => f.run_id === r.id && f.fase !== "judge");
  const juiz = fases.find((f) => f.run_id === r.id && f.fase === "judge");
  const soma = (k) => fs.reduce((s, f) => s + f[k], 0);
  const t = { i: soma("i"), o: soma("o"), cr: soma("cr"), cc: soma("cc") };
  // custo reportado pela CLI, lido corretamente: em sessao retomada e cumulativo, vale o da ultima fase
  const sessaoUnica = r.politica === "full_history";
  const custoCli = sessaoUnica ? fs[fs.length - 1].custo_cli : soma("custo_cli");
  return {
    id: r.id, tarefa: r.tarefa, politica: r.politica, rep: r.rep, tentativa: r.tentativa,
    qa_rounds: r.qa_rounds, segundos: r.segundos, criterios: r.criterios, corretude: r.corretude, juiz: r.juiz,
    entrada: t.i, saida: t.o, cache_read: t.cr, cache_creation: t.cc, tokens: t.i + t.o + t.cr + t.cc,
    custo: custoDe(t), custo_cli: custoCli,
    custo_entrada: (t.i * preco.input) / 1e6, custo_saida: (t.o * preco.output) / 1e6,
    custo_cache_read: (t.cr * preco.cache_read) / 1e6, custo_cache_creation: (t.cc * preco.cache_creation) / 1e6,
    ferramentas: soma("ferramentas"), fases: fs.length,
    juiz_tokens: juiz ? juiz.tokens : null, juiz_custo: juiz ? juiz.custo : null,
    _total_banco: r.total_tokens, _custo_banco: r.cost_usd_calculated,
  };
});

/* ---------- estatistica ---------- */
const ord = (xs) => [...xs].sort((a, b) => a - b);
const mediana = (xs) => { const s = ord(xs), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quartil = (xs, q) => { const s = ord(xs), p = (s.length - 1) * q, b = Math.floor(p), a = Math.ceil(p); return s[b] + (p - b) * (s[a] - s[b]); };
const uDe = (a, b) => { let u = 0; for (const x of a) for (const y of b) u += x > y ? 1 : x === y ? 0.5 : 0; return u; };
function combinacoes(n, k) {
  const res = [], c = [];
  (function rec(ini) { if (c.length === k) { res.push([...c]); return; } for (let i = ini; i < n; i++) { c.push(i); rec(i + 1); c.pop(); } })(0);
  return res;
}
/** Mann-Whitney bilateral, p exato por permutacao dos rotulos. */
function mannWhitneyExato(a, b) {
  const todos = [...a, ...b], n1 = a.length, n2 = b.length, media = (n1 * n2) / 2;
  const uObs = uDe(a, b), dObs = Math.abs(uObs - media);
  let extremos = 0;
  const cs = combinacoes(todos.length, n1);
  for (const c of cs) {
    const s = new Set(c);
    const ga = todos.filter((_, i) => s.has(i)), gb = todos.filter((_, i) => !s.has(i));
    if (Math.abs(uDe(ga, gb) - media) >= dObs - 1e-9) extremos++;
  }
  return { u: Math.min(uObs, n1 * n2 - uObs), p: extremos / cs.length };
}
/** delta de Cliff de b contra a: +1 = todo b maior que todo a. */
const cliff = (a, b) => { let s = 0; for (const x of a) for (const y of b) s += Math.sign(y - x); return s / (a.length * b.length); };
/** Hodges-Lehmann: mediana das diferencas b - a. */
const hodgesLehmann = (a, b) => mediana(a.flatMap((x) => b.map((y) => y - x)));

const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) : "--");
const sinal = (n, d = 1) => `${n > 0 ? "+" : n < 0 ? "\u2212" : ""}${fmt(Math.abs(n), d)}`;
const de = (p) => execucoes.filter((e) => e.politica === p);

const METRICAS = [
  { k: "tokens", nome: "Tokens totais", d: 0 },
  { k: "cache_read", nome: "Leitura de cache", d: 0 },
  { k: "cache_creation", nome: "Escrita de cache", d: 0 },
  { k: "saida", nome: "Tokens de saída", d: 0 },
  { k: "entrada", nome: "Tokens de entrada", d: 0 },
  { k: "custo", nome: "Custo estimado (US\\$)", d: 2 },
  { k: "segundos", nome: "Duração (s)", d: 0 },
  { k: "ferramentas", nome: "Chamadas de ferramenta", d: 0 },
  { k: "qa_rounds", nome: "Rodadas de QA", d: 0 },
  { k: "corretude", nome: "Corretude (\\%)", d: 0 },
  { k: "juiz", nome: "Juiz, média (0 a 2)", d: 2 },
];
const resumo = METRICAS.map((m) => {
  const a = de("full_history").map((e) => e[m.k]), b = de("artifact_boundary").map((e) => e[m.k]);
  const ma = mediana(a), mb = mediana(b);
  const mw = mannWhitneyExato(a, b);
  return { ...m, a, b, ma, mb, qa: [quartil(a, 0.25), quartil(a, 0.75)], qb: [quartil(b, 0.25), quartil(b, 0.75)],
    dif: ma === 0 ? NaN : (100 * (mb - ma)) / ma, p: mw.p, u: mw.u, cliff: cliff(a, b), hl: hodgesLehmann(a, b) };
});

/* ---------- relatorio no terminal ---------- */
out(`Experimento oficial: ${EXP}  (${execucoes.length} execucoes)`);
for (const p of POLITICAS) out(`  ${ROTULO[p].padEnd(18)} n=${de(p).length}`);
out();
out("Reconciliacao com o banco (soma das fases sem juiz contra runs.total_tokens e cost_usd_calculated):");
let ok = true;
for (const e of execucoes) {
  const dt = e.tokens - e._total_banco, dc = e.custo - e._custo_banco, dcli = (100 * (e.custo - e.custo_cli)) / e.custo_cli;
  if (dt !== 0 || Math.abs(dc) > 1e-6) ok = false;
  out(`  ${e.id.slice(0, 8)} ${e.politica.padEnd(18)} ${e.tarefa.padEnd(11)} r${e.rep}  dTokens=${dt}  dCusto=${dc.toExponential(1)}  recalculado vs CLI=${dcli.toFixed(3)}%`);
}
out(ok ? "  OK: todas as execucoes fecham." : "  DIVERGENCIA: revisar.");
out();
out(`${"metrica".padEnd(24)}${"Full History".padStart(30)}${"Artifact Boundary".padStart(30)}   dif.     p exato  Cliff  HL`);
for (const r of resumo) {
  const c = (m, q) => `${fmt(m, r.d)} [${fmt(q[0], r.d)}; ${fmt(q[1], r.d)}]`;
  out(`${r.nome.replace(/\\/g, "").padEnd(24)}${c(r.ma, r.qa).padStart(30)}${c(r.mb, r.qb).padStart(30)}   ${(Number.isFinite(r.dif) ? sinal(r.dif) + "%" : "--").padStart(7)}  ${r.p.toFixed(4)}  ${r.cliff.toFixed(2).padStart(5)}  ${fmt(r.hl, r.d)}`);
}

/* composicao agregada */
const comp = POLITICAS.map((p) => {
  const xs = de(p), s = (k) => xs.reduce((a, e) => a + e[k], 0);
  const tok = { entrada: s("entrada"), saida: s("saida"), cache_read: s("cache_read"), cache_creation: s("cache_creation") };
  const cus = { entrada: s("custo_entrada"), saida: s("custo_saida"), cache_read: s("custo_cache_read"), cache_creation: s("custo_cache_creation") };
  const tt = Object.values(tok).reduce((a, b) => a + b), ct = Object.values(cus).reduce((a, b) => a + b);
  return { p, tok, cus, tt, ct };
});
out();
out("Composicao agregada (6 execucoes por politica, sem juiz): % dos tokens | % do custo");
for (const c of comp) {
  out(`  ${ROTULO[c.p]}`);
  for (const k of Object.keys(c.tok)) out(`    ${k.padEnd(15)} ${(100 * c.tok[k] / c.tt).toFixed(2).padStart(6)}%   ${(100 * c.cus[k] / c.ct).toFixed(2).padStart(6)}%`);
}

/* fases */
const porFase = [];
for (const p of POLITICAS) for (const f of FASES) {
  const xs = fases.filter((x) => x.politica === p && x.fase === f);
  porFase.push({ politica: p, fase: f, n: xs.length,
    custo: mediana(xs.map((x) => x.custo)), custo_media: xs.reduce((s, x) => s + x.custo, 0) / xs.length,
    cache_read: mediana(xs.map((x) => x.cr)), cache_creation: mediana(xs.map((x) => x.cc)),
    saida: mediana(xs.map((x) => x.o)), tokens: mediana(xs.map((x) => x.tokens)),
    segundos: mediana(xs.map((x) => x.duration_ms / 1000)) });
}
out();
out("Por fase, mediana (custo recalculado dos tokens da propria fase):");
for (const r of porFase) out(`  ${ROTULO[r.politica].padEnd(18)} ${r.fase.padEnd(10)} n=${r.n}  US$ ${r.custo.toFixed(3)} (media ${r.custo_media.toFixed(3)})  cr ${fmt(r.cache_read)}  cc ${fmt(r.cache_creation)}  saida ${fmt(r.saida)}`);

const juizA = execucoes.map((e) => e.juiz_custo).filter(Number.isFinite);
out();
out(`Juiz (fora do processo): custo mediano US$ ${mediana(juizA).toFixed(3)}, tokens medianos ${fmt(mediana(execucoes.map((e) => e.juiz_tokens)))}`);

/* ---------- arquivos ---------- */
const csv = (linhas, cols) => [cols.join(","), ...linhas.map((l) => cols.map((c) => l[c] ?? "").join(","))].join("\n") + "\n";
writeFileSync(join(OUT, "execucoes.csv"), csv(execucoes, ["id","tarefa","politica","rep","tentativa","qa_rounds","segundos","criterios","corretude","juiz","entrada","saida","cache_read","cache_creation","tokens","custo","custo_cli","custo_entrada","custo_saida","custo_cache_read","custo_cache_creation","ferramentas","juiz_tokens","juiz_custo"]));
writeFileSync(join(OUT, "fases.csv"), csv(fases.map(({ phase_id, ...f }) => f), ["run_id","tarefa","politica","rep","fase","seq","qa_round","duration_ms","i","o","cr","cc","tokens","custo","custo_cli","ferramentas"]));
writeFileSync(join(OUT, "resumo.txt"), log.join("\n") + "\n");

const arquivos = {};
let atual = null;
const T = (s) => arquivos[atual].push(s);
const abre = (nome) => { atual = nome; arquivos[nome] = []; };
const NOTA_CUSTO = "Custo é estimativa de custo equivalente em API, recalculada dos tokens com a tabela de preços fixada antes da execução, e não representa desembolso.";
const fecha = (nota) => { T("\\bottomrule\n\\end{tabular}\n\\end{adjustbox}"); T(`\\par\\vspace{2pt}{\\footnotesize ${nota}}`); T("\\fonte{Elaborado pelo autor}\n\\end{table}"); };
const neg = (s) => s.replace("\u2212", "$-$");

abre("tab-comparacao-politicas");
T("\\begin{table}[htb]\n\\centering\n\\caption{Comparação entre políticas de transferência de contexto, seis execuções por política}\\label{tab:comparacao-politicas}\n\\footnotesize");
T("\\begin{adjustbox}{max width=\\textwidth}\n\\begin{tabular}{@{}lrrrrr@{}}\n\\toprule");
T("\\textbf{Métrica} & \\texttt{\\textbf{full\\_history}} & \\texttt{\\textbf{artifact\\_boundary}} & $\\boldsymbol{\\Delta}$ & $\\boldsymbol{p}$ & $\\boldsymbol{\\delta}$ \\\\\n\\midrule");
for (const r of resumo) {
  const c = (m, q) => `${fmt(m, r.d)} {\\scriptsize[${fmt(q[0], r.d)}; ${fmt(q[1], r.d)}]}`;
  T(`${r.nome} & ${c(r.ma, r.qa)} & ${c(r.mb, r.qb)} & ${Number.isFinite(r.dif) ? neg(sinal(r.dif)) + "\\%" : "--"} & ${fmt(r.p, 3)} & ${neg(sinal(r.cliff, 2)) || "0"} \\\\`);
}
fecha("Mediana com quartis [Q1; Q3]. $\\Delta$: diferença das medianas de \\texttt{artifact\\_boundary} em relação a \\texttt{full\\_history}. $p$: Mann-Whitney bilateral exato, indicativo dado o tamanho amostral. $\\delta$: delta de Cliff, em que $\\pm 1$ indica separação completa. Métricas de processo excluem a fase do juiz. " + NOTA_CUSTO);

abre("tab-composicao");
T("\\begin{table}[htb]\n\\centering\n\\caption{Composição dos tokens e do custo por categoria, agregada nas seis execuções de cada política}\\label{tab:composicao}\n\\footnotesize");
T("\\begin{adjustbox}{max width=\\textwidth}\n\\begin{tabular}{@{}lrrrrr@{}}\n\\toprule");
T(" & & \\multicolumn{2}{c}{\\texttt{\\textbf{full\\_history}}} & \\multicolumn{2}{c}{\\texttt{\\textbf{artifact\\_boundary}}} \\\\\n\\cmidrule(lr){3-4}\\cmidrule(l){5-6}");
T("\\textbf{Categoria} & \\textbf{US\\$/M} & \\textbf{\\% tokens} & \\textbf{\\% custo} & \\textbf{\\% tokens} & \\textbf{\\% custo} \\\\\n\\midrule");
const NOMES = { entrada: "Entrada", saida: "Saída", cache_read: "Leitura de cache", cache_creation: "Escrita de cache" };
const PRECO = { entrada: preco.input, saida: preco.output, cache_read: preco.cache_read, cache_creation: preco.cache_creation };
for (const k of ["cache_read", "cache_creation", "saida", "entrada"])
  T(`${NOMES[k]} & ${fmt(PRECO[k], 2)} & ${comp.map((c) => `${fmt(100 * c.tok[k] / c.tt, 2)} & ${fmt(100 * c.cus[k] / c.ct, 2)}`).join(" & ")} \\\\`);
T(`\\midrule\nTotal & & ${comp.map((c) => `${fmt(c.tt)} & ${fmt(c.ct, 2)}`).join(" & ")} \\\\`);
fecha("Linha de total: tokens e custo em US\\$ somados nas seis execuções. Preços do Claude Sonnet 5.5 por milhão de tokens, com escrita de cache no TTL de uma hora praticado pela CLI. " + NOTA_CUSTO);

abre("tab-custo-fase");
T("\\begin{table}[htb]\n\\centering\n\\caption{Custo e cache por fase, mediana das seis execuções de cada política}\\label{tab:custo-fase}\n\\footnotesize");
T("\\begin{adjustbox}{max width=\\textwidth}\n\\begin{tabular}{@{}lrrrrrr@{}}\n\\toprule");
T(" & \\multicolumn{2}{c}{\\textbf{Custo (US\\$)}} & \\multicolumn{2}{c}{\\textbf{Leitura de cache}} & \\multicolumn{2}{c}{\\textbf{Escrita de cache}} \\\\\n\\cmidrule(lr){2-3}\\cmidrule(lr){4-5}\\cmidrule(l){6-7}");
T("\\textbf{Fase} & \\textbf{FH} & \\textbf{AB} & \\textbf{FH} & \\textbf{AB} & \\textbf{FH} & \\textbf{AB} \\\\\n\\midrule");
for (const f of FASES) {
  const a = porFase.find((x) => x.politica === "full_history" && x.fase === f), b = porFase.find((x) => x.politica === "artifact_boundary" && x.fase === f);
  T(`\\textit{${f}} & ${fmt(a.custo, 3)} & ${fmt(b.custo, 3)} & ${fmt(a.cache_read)} & ${fmt(b.cache_read)} & ${fmt(a.cache_creation)} & ${fmt(b.cache_creation)} \\\\`);
}
fecha("FH: \\texttt{full\\_history}. AB: \\texttt{artifact\\_boundary}. Custo recalculado dos tokens consumidos na própria fase, porque em sessão retomada a CLI reporta custo cumulativo, que não pode ser somado por fase. " + NOTA_CUSTO);

abre("tab-execucoes");
T("\\begin{table}[htb]\n\\centering\n\\caption{Execuções válidas da matriz experimental}\\label{tab:execucoes}\n\\footnotesize");
T("\\begin{adjustbox}{max width=\\textwidth}\n\\begin{tabular}{@{}llcrrrrrr@{}}\n\\toprule");
T("\\textbf{Política} & \\textbf{Tarefa} & \\textbf{Rep.} & \\textbf{Tokens} & \\textbf{Leit. cache} & \\textbf{Escr. cache} & \\textbf{Saída} & \\textbf{US\\$} & \\textbf{s} \\\\\n\\midrule");
for (const e of execucoes) T(`${ROT_TEX[e.politica]} & ${e.tarefa} & ${e.rep}${e.tentativa > 1 ? "$^{*}$" : ""} & ${fmt(e.tokens)} & ${fmt(e.cache_read)} & ${fmt(e.cache_creation)} & ${fmt(e.saida)} & ${fmt(e.custo, 2)} & ${fmt(e.segundos)} \\\\`);
fecha("$^{*}$ Segunda tentativa; a primeira foi interrompida pelo limite de uso da assinatura e permanece registrada. Todas as execuções foram aprovadas pelo QA na primeira rodada e obtiveram 100\\% na suíte externa. Valores excluem a fase do juiz. " + NOTA_CUSTO);

for (const [nome, linhas] of Object.entries(arquivos)) writeFileSync(join(OUT, `${nome}.tex`), linhas.join("\n") + "\n");

out();
out(`Escrito em docs/resultados/: execucoes.csv, fases.csv, tab-*.tex, resumo.txt`);
