#!/usr/bin/env node
/**
 * Passo 4 da suite oculta: aplica as suites ocultas as execucoes validas dos experimentos 1 e 2.
 * Cada workspace e COPIADO para uma pasta temporaria (sem data/app.db) antes do teste, de modo
 * que nada em runs/ e alterado. Rodar no Mac, com o mesmo Node das execucoes.
 *
 * Uso: node docs/suite-oculta/rodar.mjs
 * Saida: docs/resultados/suite-oculta/resultados.json e resumo.md
 */
import { DatabaseSync } from "node:sqlite";
import { cpSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const root = join(aqui, "..", "..");
const db = new DatabaseSync(join(root, "data", "harness.db"), { readOnly: true });
const EXPERIMENTOS = { "a8fc33c9": "exp1", "a76425ad": "exp2" };

// Categoria de cada criterio, conforme criterios.md (R e B = medida principal)
const CATEGORIA = {
  "OC-BIB-01": "R", "OC-BIB-02": "R", "OC-BIB-03": "R", "OC-BIB-04": "R", "OC-BIB-05": "R", "OC-BIB-06": "V",
  "OC-BIB-07": "B", "OC-BIB-08": "V", "OC-BIB-09": "V", "OC-BIB-10": "V", "OC-BIB-11": "V", "OC-BIB-12": "P",
  "OC-CHA-01": "R", "OC-CHA-02": "R", "OC-CHA-03": "R", "OC-CHA-04": "R", "OC-CHA-05": "R", "OC-CHA-06": "R",
  "OC-CHA-07": "R", "OC-CHA-08": "B", "OC-CHA-09": "V", "OC-CHA-10": "V", "OC-CHA-11": "V", "OC-CHA-12": "P",
  "OC-INS-01": "R", "OC-INS-02": "R", "OC-INS-03": "R", "OC-INS-04": "R", "OC-INS-05": "R", "OC-INS-06": "R",
  "OC-INS-07": "B", "OC-INS-08": "B", "OC-INS-09": "B", "OC-INS-10": "V", "OC-INS-11": "V", "OC-INS-12": "V",
  "OC-INS-13": "V", "OC-INS-14": "P",
};

const runs = [];
for (const [prefixo, exp] of Object.entries(EXPERIMENTOS)) {
  for (const r of db.prepare(`SELECT id, task_slug tarefa, policy politica, repetition rep FROM runs
      WHERE experiment_id LIKE ? AND status = 'done'
        AND EXISTS (SELECT 1 FROM eval_results e WHERE e.run_id = runs.id AND e.source = 'test')
      ORDER BY task_slug, policy, repetition`).all(prefixo + "%")) runs.push({ ...r, exp });
}
console.log(`${runs.length} execucoes validas (esperado 18).`);

const resultados = [];
for (const r of runs) {
  const origem = join(root, "runs", r.id);
  const destino = mkdtempSync(join(tmpdir(), `oc-${r.id.slice(0, 8)}-`));
  cpSync(origem, destino, { recursive: true, filter: (f) => !f.includes(`${join("data", "app.db")}`) && !f.includes(".harness") });
  let saida;
  try {
    saida = JSON.parse(execFileSync("node", [join(aqui, `${r.tarefa}.mjs`), destino], { encoding: "utf8", timeout: 240000 }));
  } catch (e) {
    saida = { criteria: [], setupError: `runner: ${e.message}` };
  }
  rmSync(destino, { recursive: true, force: true });
  const crit = saida.criteria.map((c) => ({ ...c, categoria: CATEGORIA[c.id] }));
  const principal = crit.filter((c) => c.categoria === "R" || c.categoria === "B");
  const secundaria = crit.filter((c) => c.categoria === "V" || c.categoria === "P");
  const taxa = (l) => (l.length ? (100 * l.filter((c) => c.passed).length) / l.length : 0);
  const item = { ...r, setupError: saida.setupError, principal: taxa(principal), secundaria: taxa(secundaria),
    reprovados: crit.filter((c) => !c.passed).map((c) => ({ id: c.id, categoria: c.categoria, detail: c.detail })), criteria: crit };
  resultados.push(item);
  console.log(`${r.exp} ${r.tarefa.padEnd(10)} ${r.politica.padEnd(17)} rep${r.rep} principal ${item.principal.toFixed(1)}% secundaria ${item.secundaria.toFixed(1)}% ${item.reprovados.map((c) => c.id).join(",")}${saida.setupError ? " SETUP: " + saida.setupError.slice(0, 120) : ""}`);
}

// Estatistica: Mann-Whitney exato e delta de Cliff, por experimento, na medida principal
const mediana = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cliff = (a, b) => { let g = 0, l = 0; for (const x of a) for (const y of b) { if (x > y) g++; else if (x < y) l++; } return (g - l) / (a.length * b.length); };
const uDe = (a, b) => { let u = 0; for (const x of a) for (const y of b) u += x > y ? 1 : x === y ? 0.5 : 0; return u; };
function pExato(a, b) {
  const t = [...a, ...b], n = a.length, media = (a.length * b.length) / 2, obs = Math.abs(uDe(a, b) - media);
  let ext = 0, tot = 0;
  const rec = (ini, sel) => {
    if (sel.length === n) { const ga = sel.map((i) => t[i]), gb = t.filter((_, i) => !sel.includes(i)); tot++; if (Math.abs(uDe(ga, gb) - media) >= obs - 1e-9) ext++; return; }
    for (let i = ini; i < t.length; i++) rec(i + 1, [...sel, i]);
  };
  rec(0, []);
  return `${(ext / tot).toFixed(3)} (${ext}/${tot})`;
}

const md = ["# Suite oculta: resultados", "", `Gerado por \`node docs/suite-oculta/rodar.mjs\`.`,
  "Criterios e hipoteses registrados antes desta rodada em `criterios.md` e no diario de bordo.", ""];
for (const exp of ["exp1", "exp2"]) {
  const g = resultados.filter((r) => r.exp === exp);
  const fh = g.filter((r) => r.politica === "full_history"), ab = g.filter((r) => r.politica === "artifact_boundary");
  md.push(`## ${exp === "exp1" ? "Experimento 1" : "Experimento 2"} (n = ${fh.length} + ${ab.length})`, "",
    "| Medida | Mediana FH | Mediana AB | p exato | delta Cliff |", "| --- | --- | --- | --- | --- |");
  for (const k of ["principal", "secundaria"]) {
    const a = fh.map((r) => r[k]), b = ab.map((r) => r[k]);
    md.push(`| Corretude oculta ${k} (%) | ${mediana(a).toFixed(1)} | ${mediana(b).toFixed(1)} | ${pExato(b, a)} | ${cliff(b, a).toFixed(2)} |`);
  }
  md.push("");
}
md.push("## Por execucao", "", "| Exp. | Tarefa | Politica | Rep | Execucao | Principal | Secundaria | Reprovados |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of resultados) md.push(`| ${r.exp} | ${r.tarefa} | ${r.politica} | ${r.rep} | ${r.id.slice(0, 8)} | ${r.principal.toFixed(1)}% | ${r.secundaria.toFixed(1)}% | ${r.reprovados.map((c) => `${c.id} (${c.categoria})`).join(", ") || "nenhum"} |`);
md.push("", "## Criterios reprovados, com detalhe", "");
for (const r of resultados) for (const c of r.reprovados) md.push(`- \`${r.id.slice(0, 8)}\` ${r.tarefa}/${r.politica}/rep${r.rep}, **${c.id}** (${c.categoria}): ${c.detail}`);

const dir = join(root, "docs", "resultados", "suite-oculta");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "resultados.json"), JSON.stringify(resultados, null, 2));
writeFileSync(join(dir, "resumo.md"), md.join("\n") + "\n");
console.log(`\nSalvo em ${dir}`);
