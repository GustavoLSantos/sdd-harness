#!/usr/bin/env node
// Suite oculta da tarefa `inscricoes`. Criterios em docs/suite-oculta/criterios.md.
// Uso: node inscricoes.mjs <workspace>. Saida: uma linha JSON.
import { criaSuite, curto } from "./lib.mjs";

const IDS = Array.from({ length: 14 }, (_, i) => `OC-INS-${String(i + 1).padStart(2, "0")}`);
const DATA = "2027-05-16";
const L1 = { nome: "Lote 1", preco: 80, inicio: "2027-01-01T00:00:00.000Z", fim: "2027-03-01T00:00:00.000Z" };
const L2 = { nome: "Lote 2", preco: 100, inicio: "2027-03-01T00:00:00.000Z", fim: "2027-05-01T00:00:00.000Z" };
const NO_L1 = "2027-02-01T12:00:00.000Z", NO_L2 = "2027-04-01T12:00:00.000Z";

criaSuite(process.argv[2], "/api/eventos", IDS).executa(async ({ req, registra, reinicia }) => {
  let n = 0;
  const evento = (await req("POST", "/api/eventos", { nome: "Oculta", data: DATA })).dados?.id;
  const lote1 = (await req("POST", `/api/eventos/${evento}/lotes`, L1)).dados?.id;
  const lote2 = (await req("POST", `/api/eventos/${evento}/lotes`, L2)).dados?.id;
  const atleta = async () => (await req("POST", "/api/atletas", { nome: `A${++n}`, email: `a${n}@x.com`, dataNascimento: "1990-06-15" })).dados?.id;
  const categoria = async (vagas = 50, ev = evento) =>
    (await req("POST", `/api/eventos/${ev}/categorias`, { nome: `C${++n}`, distanciaKm: 5, vagas, idadeMinima: 0 })).dados?.id;
  const inscreve = (atletaId, categoriaId, abertoEm = NO_L1) => req("POST", "/api/inscricoes", { atletaId, categoriaId, abertoEm });
  const nova = async (cat, abertoEm) => (await inscreve(await atleta(), cat, abertoEm)).dados ?? {};
  const get = async (id) => (await req("GET", `/api/inscricoes/${id}`)).dados ?? {};
  const cancela = (id) => req("POST", `/api/inscricoes/${id}/cancelamento`);
  const fila = async (cat) => (await req("GET", `/api/categorias/${cat}/espera`)).dados;
  const contadores = async (cat) => {
    const l = (await req("GET", `/api/eventos/${evento}/categorias`)).dados;
    return Array.isArray(l) ? l.find((c) => c.id === cat) ?? {} : {};
  };

  // OC-INS-01: cancelar com check-in e recusado
  { const i = await nova(await categoria()); await req("POST", `/api/inscricoes/${i.id}/checkin`); const c = await cancela(i.id);
    registra("OC-INS-01", c.status === 400 && (await get(i.id)).status === "confirmada", `cancelamento ${c.status}`); }

  // OC-INS-02: promovida mantem lote e preco de quando entrou na fila
  { const cat = await categoria(1); const a = await nova(cat, NO_L1); const b = await nova(cat, NO_L2);
    await cancela(a.id); const p = await get(b.id);
    registra("OC-INS-02", p.status === "confirmada" && p.loteId === lote2 && Number(p.preco) === 100,
      `status ${p.status}, lote ${p.loteId} (esperado ${lote2}), preco ${p.preco}`); }

  // OC-INS-03: duas vagas liberadas promovem os dois da fila, em ordem
  { const cat = await categoria(2); const v = [];
    for (let i = 0; i < 4; i++) v.push(await nova(cat));
    const c1 = await cancela(v[0].id), c2 = await cancela(v[1].id);
    const s = [await get(v[2].id), await get(v[3].id)], f = await fila(cat);
    registra("OC-INS-03", c1.dados?.promovidaId === v[2].id && c2.dados?.promovidaId === v[3].id &&
      s.every((x) => x.status === "confirmada") && Array.isArray(f) && f.length === 0,
      `promovidas ${c1.dados?.promovidaId},${c2.dados?.promovidaId}, status ${s.map((x) => x.status)}, fila ${curto(f)}`); }

  // OC-INS-04: reinscricao com categoria lotada vai para o fim da fila
  { const cat = await categoria(1); await nova(cat); const bId = await atleta();
    const b = (await inscreve(bId, cat)).dados ?? {}; const c = await nova(cat);
    await cancela(b.id); const b2 = (await inscreve(bId, cat)).dados ?? {}; const f = await fila(cat);
    registra("OC-INS-04", b2.status === "espera" && b2.posicaoEspera === 2 && Array.isArray(f) && f[0]?.id === c.id && f[1]?.id === b2.id,
      `reinscricao ${b2.status} pos ${b2.posicaoEspera}, fila ${curto(f)}`); }

  // OC-INS-05: lote de outro evento nao vale
  { const ev2 = (await req("POST", "/api/eventos", { nome: "Sem lote", data: DATA })).dados?.id;
    const r = await inscreve(await atleta(), await categoria(50, ev2), NO_L1);
    registra("OC-INS-05", r.status === 400, `status ${r.status}`); }

  // OC-INS-06: contadores acompanham os cancelamentos
  { const cat = await categoria(1); const a = await nova(cat); const b = await nova(cat);
    await cancela(b.id); const k1 = await contadores(cat); await cancela(a.id); const k2 = await contadores(cat);
    registra("OC-INS-06", k1.confirmadas === 1 && k1.emEspera === 0 && k2.confirmadas === 0 && k2.emEspera === 0,
      `apos cancelar espera ${curto(k1)}, apos cancelar confirmada ${curto(k2)}`); }

  // OC-INS-07: 1 ms antes do fim do lote 1 ainda e lote 1
  { const r = await nova(await categoria(), new Date(Date.parse(L1.fim) - 1).toISOString());
    registra("OC-INS-07", r.loteId === lote1 && Number(r.preco) === 80, `lote ${r.loteId}, preco ${r.preco}`); }

  // OC-INS-08: exatamente no fim do ultimo lote e recusado
  { const r = await inscreve(await atleta(), await categoria(), L2.fim); registra("OC-INS-08", r.status === 400, `status ${r.status}`); }

  // OC-INS-09: classificacao da categoria nao mistura categorias
  { const cx = await categoria(), cy = await categoria();
    for (const [cat, t] of [[cx, 1500], [cy, 1400], [cx, 1600]]) {
      const i = await nova(cat); await req("POST", `/api/inscricoes/${i.id}/checkin`);
      await req("POST", `/api/inscricoes/${i.id}/resultado`, { tempoSegundos: t });
    }
    const l = (await req("GET", `/api/categorias/${cx}/classificacao`)).dados;
    registra("OC-INS-09", Array.isArray(l) && l.length === 2 && l.every((x) => x.categoriaId === cx) && l[0].posicao === 1,
      `classificacao ${curto(l)}`); }

  // OC-INS-10: atleta ou categoria inexistente
  { const cat = await categoria(); const a = await inscreve(999999, cat), b = await inscreve(await atleta(), 999999);
    registra("OC-INS-10", a.status === 404 && b.status === 404, `atleta ${a.status}, categoria ${b.status}`); }

  // OC-INS-11: inscricao inexistente
  { const r = await req("GET", "/api/inscricoes/999999"); registra("OC-INS-11", r.status === 404, `status ${r.status}`); }

  // OC-INS-12: tempoSegundos invalido
  { const i = await nova(await categoria()); await req("POST", `/api/inscricoes/${i.id}/checkin`); const s = [];
    for (const t of [0, -5, 12.5]) s.push((await req("POST", `/api/inscricoes/${i.id}/resultado`, { tempoSegundos: t })).status);
    registra("OC-INS-12", s.every((x) => x === 400), `status ${curto(s)}`); }

  // OC-INS-13: formatos de categoria e lote
  { const a = await req("POST", `/api/eventos/${evento}/categorias`, { nome: "X", distanciaKm: 5, vagas: 0, idadeMinima: 0 });
    const b = await req("POST", `/api/eventos/${evento}/categorias`, { nome: "Y", distanciaKm: 5, vagas: 10, idadeMinima: -1 });
    const c = await req("POST", `/api/eventos/${evento}/lotes`, { nome: "Z", preco: -1, inicio: "2027-06-01T00:00:00.000Z", fim: "2027-07-01T00:00:00.000Z" });
    registra("OC-INS-13", a.status === 400 && b.status === 400 && c.status === 400, `vagas 0 ${a.status}, idade -1 ${b.status}, preco -1 ${c.status}`); }

  // OC-INS-14: fila sobrevive ao reinicio
  { const cat = await categoria(1); await nova(cat); const b = await nova(cat), c = await nova(cat);
    const falha = await reinicia(); const f = await fila(cat);
    registra("OC-INS-14", !falha && Array.isArray(f) && f.length === 2 && f[0].id === b.id && f[0].posicaoEspera === 1 && f[1].id === c.id && f[1].posicaoEspera === 2,
      falha ?? `fila ${curto(f)}`); }
});
