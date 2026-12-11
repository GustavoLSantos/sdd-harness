#!/usr/bin/env node
// Suite oculta da tarefa `chamados`. Criterios em docs/suite-oculta/criterios.md.
// Uso: node chamados.mjs <workspace>. Saida: uma linha JSON.
import { criaSuite, eh4xx, curto } from "./lib.mjs";

const IDS = Array.from({ length: 12 }, (_, i) => `OC-CHA-${String(i + 1).padStart(2, "0")}`);
const H = 3600000;
const iso = (ms) => new Date(Date.now() + ms).toISOString();

criaSuite(process.argv[2], "/api/chamados", IDS).executa(async ({ req, registra, reinicia }) => {
  let n = 0;
  const abre = (prioridade = "media", abertoEm) =>
    req("POST", "/api/chamados", { titulo: `C${++n}`, descricao: "d", prioridade, solicitante: "s", ...(abertoEm ? { abertoEm } : {}) });
  const atribui = (id) => req("POST", `/api/chamados/${id}/atribuir`, { responsavel: "Ana" });
  const resolve = (id) => req("POST", `/api/chamados/${id}/resolver`, { resolucao: "feito" });
  const ids = (r) => (Array.isArray(r.dados) ? r.dados.map((x) => x.id) : null);

  // OC-CHA-01: resolucao depois do prazo
  { const c = (await abre("alta", iso(-10 * H))).dados?.id; const r = await resolve(c);
    registra("OC-CHA-01", r.status === 200 && r.dados?.dentroDoPrazo === false, `status ${r.status}, dentroDoPrazo ${r.dados?.dentroDoPrazo}`); }

  // OC-CHA-02: atribuir em_andamento e recusado
  { const c = (await abre()).dados?.id; const a = await atribui(c); const b = await atribui(c);
    registra("OC-CHA-02", a.status === 200 && b.status === 400, `primeira ${a.status}, segunda ${b.status}`); }

  // OC-CHA-03: resolver em_andamento
  { const c = (await abre()).dados?.id; await atribui(c); const r = await resolve(c);
    registra("OC-CHA-03", r.status === 200 && r.dados?.status === "resolvido", `status ${r.status}, corpo ${curto(r.dados)}`); }

  // OC-CHA-04: vencido e resolvido nao aparece em vencidos
  { const c = (await abre("alta", iso(-10 * H))).dados?.id; await resolve(c); const v = ids(await req("GET", "/api/chamados/vencidos"));
    registra("OC-CHA-04", v !== null && !v.includes(c), `vencidos ${curto(v)}, resolvido ${c}`); }

  // OC-CHA-05: vencido em_andamento aparece em vencidos
  { const c = (await abre("alta", iso(-10 * H))).dados?.id; await atribui(c); const v = ids(await req("GET", "/api/chamados/vencidos"));
    registra("OC-CHA-05", v !== null && v.includes(c), `vencidos ${curto(v)}, em_andamento ${c}`); }

  // OC-CHA-06: abertoEm enviado e prazo calculado a partir dele
  { const alvo = iso(-30 * H); const r = await abre("media", alvo);
    const ok = r.status === 201 && Math.abs(Date.parse(r.dados?.abertoEm) - Date.parse(alvo)) < 1000 &&
      Math.abs(Date.parse(r.dados?.prazoEm) - (Date.parse(alvo) + 24 * H)) < 1000;
    registra("OC-CHA-06", ok, `enviado ${alvo}, abertoEm ${r.dados?.abertoEm}, prazoEm ${r.dados?.prazoEm}`); }

  // OC-CHA-07: metricas contam vencido so entre nao resolvidos
  { const antes = (await req("GET", "/api/metricas")).dados ?? {};
    const a = (await abre("alta", iso(-10 * H))).dados?.id; await atribui(a);
    const b = (await abre("alta", iso(-10 * H))).dados?.id; await resolve(b);
    const depois = (await req("GET", "/api/metricas")).dados ?? {};
    const d = (k) => Number(depois[k]) - Number(antes[k]);
    registra("OC-CHA-07", d("vencidos") === 1 && d("emAndamento") === 1 && d("resolvidos") === 1,
      `delta vencidos ${d("vencidos")}, emAndamento ${d("emAndamento")}, resolvidos ${d("resolvidos")}`); }

  // OC-CHA-08: ordem pela data de abertura, nao pela de criacao
  { const recente = (await abre("baixa", iso(-2 * H))).dados?.id, antigo = (await abre("baixa", iso(-5 * H))).dados?.id;
    const fila = ids(await req("GET", "/api/chamados")) ?? [];
    registra("OC-CHA-08", fila.includes(antigo) && fila.includes(recente) && fila.indexOf(antigo) < fila.indexOf(recente),
      `posicao antigo ${fila.indexOf(antigo)}, recente ${fila.indexOf(recente)}`); }

  // OC-CHA-09: prioridade fora do conjunto, inclusive por caixa
  { const a = await abre("Alta"), b = await abre("urgente");
    registra("OC-CHA-09", a.status === 400 && b.status === 400, `"Alta" ${a.status}, "urgente" ${b.status}`); }

  // OC-CHA-10: chamado inexistente
  { const r = await req("GET", "/api/chamados/999999"); registra("OC-CHA-10", eh4xx(r.status), `status ${r.status}`); }

  // OC-CHA-11: JSON malformado
  { const r = await req("POST", "/api/chamados", "{titulo: ", true);
    registra("OC-CHA-11", r.status === 400 && r.dados && typeof r.dados === "object" && "error" in r.dados, `status ${r.status}, corpo ${curto(r.dados)}`); }

  // OC-CHA-12: persistencia apos reinicio
  { const c = (await abre("alta")).dados?.id; await atribui(c);
    const falha = await reinicia(); const r = await req("GET", `/api/chamados/${c}`);
    registra("OC-CHA-12", !falha && r.status === 200 && r.dados?.status === "em_andamento", falha ?? `status ${r.status}, corpo ${curto(r.dados)}`); }
});
