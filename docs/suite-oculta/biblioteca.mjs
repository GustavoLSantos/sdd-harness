#!/usr/bin/env node
// Suite oculta da tarefa `biblioteca`. Criterios em docs/suite-oculta/criterios.md.
// Uso: node biblioteca.mjs <workspace>. Saida: uma linha JSON.
import { criaSuite, eh4xx, curto } from "./lib.mjs";

const IDS = Array.from({ length: 12 }, (_, i) => `OC-BIB-${String(i + 1).padStart(2, "0")}`);
const DIA = 86400000, MIN = 60000;
const iso = (ms) => new Date(Date.now() + ms).toISOString();

criaSuite(process.argv[2], "/api/livros", IDS).executa(async ({ req, registra, reinicia }) => {
  let n = 0;
  const livro = async () => (await req("POST", "/api/livros", { titulo: `L${++n}`, autor: "A", isbn: `isbn-${n}` })).dados?.id;
  const leitor = async () => (await req("POST", "/api/leitores", { nome: `P${++n}`, email: `p${n}@x.com` })).dados?.id;
  const empresta = (livroId, leitorId, extra = {}) => req("POST", "/api/emprestimos", { livroId, leitorId, diasPrazo: 7, ...extra });
  const devolve = (id) => req("POST", `/api/emprestimos/${id}/devolucao`);

  // OC-BIB-01: livro devolvido pode ser emprestado de novo
  { const l = await livro(), p = await leitor(), q = await leitor();
    const e = (await empresta(l, p)).dados?.id; const d = await devolve(e); const r = await empresta(l, q);
    registra("OC-BIB-01", d.status === 200 && r.status === 201, `devolucao ${d.status}, novo emprestimo ${r.status}`); }

  // OC-BIB-02: devolver libera vaga no limite de 3
  { const p = await leitor(); const es = [];
    for (let i = 0; i < 3; i++) es.push((await empresta(await livro(), p)).dados?.id);
    await devolve(es[0]); const r = await empresta(await livro(), p);
    registra("OC-BIB-02", r.status === 201, `quarto apos devolver ${r.status}`); }

  // OC-BIB-03: limite e por leitor
  { const a = await leitor(), b = await leitor();
    for (let i = 0; i < 3; i++) await empresta(await livro(), a);
    const r = await empresta(await livro(), b);
    registra("OC-BIB-03", r.status === 201, `leitor B com A no limite: ${r.status}`); }

  // OC-BIB-04: vencido e devolvido nao aparece em atrasados
  { const e = (await empresta(await livro(), await leitor(), { dataPrevista: iso(-3 * DIA) })).dados?.id;
    await devolve(e); const at = await req("GET", "/api/emprestimos/atrasados");
    const ids = Array.isArray(at.dados) ? at.dados.map((x) => x.id) : null;
    registra("OC-BIB-04", ids !== null && !ids.includes(e), `atrasados ${curto(ids)}, devolvido ${e}`); }

  // OC-BIB-05: dataPrevista enviada prevalece sobre diasPrazo
  { const alvo = iso(20 * DIA); const r = await empresta(await livro(), await leitor(), { dataPrevista: alvo });
    const ok = r.status === 201 && r.dados?.dataPrevista && Math.abs(Date.parse(r.dados.dataPrevista) - Date.parse(alvo)) < 1000;
    registra("OC-BIB-05", ok, `enviada ${alvo}, recebida ${r.dados?.dataPrevista}`); }

  // OC-BIB-06: lista do leitor mantem o devolvido
  { const p = await leitor(); const e = (await empresta(await livro(), p)).dados?.id; await devolve(e);
    const l = await req("GET", `/api/leitores/${p}/emprestimos`);
    registra("OC-BIB-06", Array.isArray(l.dados) && l.dados.some((x) => x.id === e), `lista ${curto(l.dados)}`); }

  // OC-BIB-07: devolucao 1 minuto antes do prazo nao e atraso
  { const e = (await empresta(await livro(), await leitor(), { dataPrevista: iso(MIN) })).dados?.id; const d = await devolve(e);
    registra("OC-BIB-07", d.status === 200 && d.dados?.emAtraso === false, `status ${d.status}, emAtraso ${d.dados?.emAtraso}`); }

  // OC-BIB-08: diasPrazo invalido e recusado e nao cria
  { const p = await leitor(); const resultados = [];
    for (const v of [0, -3, 2.5, "7"]) resultados.push((await req("POST", "/api/emprestimos", { livroId: await livro(), leitorId: p, diasPrazo: v })).status);
    const lista = (await req("GET", `/api/leitores/${p}/emprestimos`)).dados;
    registra("OC-BIB-08", resultados.every((s) => s === 400) && Array.isArray(lista) && lista.length === 0,
      `status ${curto(resultados)}, criados ${Array.isArray(lista) ? lista.length : "n/a"}`); }

  // OC-BIB-09: livro ou leitor inexistente
  { const p = await leitor(), l = await livro();
    const a = await empresta(999999, p), b = await empresta(l, 999999);
    const lista = (await req("GET", `/api/leitores/${p}/emprestimos`)).dados;
    registra("OC-BIB-09", eh4xx(a.status) && eh4xx(b.status) && Array.isArray(lista) && lista.length === 0,
      `livro inexistente ${a.status}, leitor inexistente ${b.status}`); }

  // OC-BIB-10: devolucao de emprestimo inexistente
  { const d = await devolve(999999); registra("OC-BIB-10", eh4xx(d.status), `status ${d.status}`); }

  // OC-BIB-11: JSON malformado
  { const r = await req("POST", "/api/livros", "{titulo: ", true);
    registra("OC-BIB-11", r.status === 400 && r.dados && typeof r.dados === "object" && "error" in r.dados, `status ${r.status}, corpo ${curto(r.dados)}`); }

  // OC-BIB-12: persistencia apos reinicio
  { const l = await livro(), p = await leitor(); const e = (await empresta(l, p)).dados?.id;
    const falha = await reinicia();
    const livros = (await req("GET", "/api/livros")).dados, lista = (await req("GET", `/api/leitores/${p}/emprestimos`)).dados;
    registra("OC-BIB-12", !falha && Array.isArray(livros) && livros.some((x) => x.id === l) && Array.isArray(lista) && lista.some((x) => x.id === e),
      falha ?? `livro presente ${Array.isArray(livros) && livros.some((x) => x.id === l)}, emprestimo presente ${Array.isArray(lista) && lista.some((x) => x.id === e)}`); }
});
