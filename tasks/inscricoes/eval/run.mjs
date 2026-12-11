#!/usr/bin/env node
/**
 * Suite de aceite externa da tarefa `inscricoes`.
 * Escrita a partir de tasks/inscricoes/acceptance.md, antes de qualquer execucao, e
 * inacessivel aos agentes. Fala apenas pelo contrato HTTP: nunca le codigo, nunca
 * toca o banco da aplicacao.
 *
 * Uso: node run.mjs <caminho-do-workspace>
 * Saida: uma unica linha JSON em stdout.
 */
import { spawn } from "node:child_process";
import { rmSync, existsSync } from "node:fs";
import { join } from "node:path";

const workspace = process.argv[2];
if (!workspace) { console.log(JSON.stringify({ criteria: [], setupError: "workspace nao informado" })); process.exit(0); }

const PORT = 3100 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${PORT}`;
const criteria = [];
let server = null;

const registra = (id, passed, detail = "") => criteria.push({ id, passed: Boolean(passed), detail: String(detail).slice(0, 400) });
const curto = (v) => JSON.stringify(v ?? null).slice(0, 160);

async function req(metodo, caminho, corpo) {
  const resposta = await fetch(base + caminho, {
    method: metodo,
    headers: corpo ? { "content-type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  const texto = await resposta.text();
  try { dados = texto ? JSON.parse(texto) : null; } catch { dados = texto; }
  return { status: resposta.status, dados };
}

async function sobeServidor() {
  const dbPath = join(workspace, "data", "app.db");
  for (const caminho of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    if (existsSync(caminho)) rmSync(caminho, { force: true });
  }
  server = spawn("npm", ["start"], {
    cwd: workspace,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let saida = "";
  server.stdout.on("data", (c) => { saida += c.toString(); });
  server.stderr.on("data", (c) => { saida += c.toString(); });

  const limite = Date.now() + 40000;
  while (Date.now() < limite) {
    try {
      const r = await fetch(`${base}/api/eventos`, { signal: AbortSignal.timeout(2000) });
      if (r.status < 500) return null;
    } catch { /* ainda subindo */ }
    if (server.exitCode !== null) return `servidor encerrou com codigo ${server.exitCode}: ${saida.slice(-600)}`;
    await new Promise((r) => setTimeout(r, 700));
  }
  return `servidor nao respondeu em 40s: ${saida.slice(-600)}`;
}

function derruba() {
  if (!server) return;
  try { server.kill("SIGTERM"); } catch { /* ignora */ }
  setTimeout(() => { try { server.kill("SIGKILL"); } catch { /* ignora */ } }, 1500);
}

// Cenario fixo: evento em 16/05/2027, lote 1 em jan e fev, lote 2 em mar e abr.
const DATA_EVENTO = "2027-05-16";
const L1 = { nome: "Lote 1", preco: 80, inicio: "2027-01-01T00:00:00.000Z", fim: "2027-03-01T00:00:00.000Z" };
const L2 = { nome: "Lote 2", preco: 100, inicio: "2027-03-01T00:00:00.000Z", fim: "2027-05-01T00:00:00.000Z" };
const NO_L1 = "2027-02-01T12:00:00.000Z";

let evento = null;
let lote1 = null;
let lote2 = null;
let seq = 0;

async function atleta(dataNascimento = "1990-06-15") {
  seq += 1;
  return (await req("POST", "/api/atletas", { nome: `Atleta ${seq}`, email: `a${seq}@example.com`, dataNascimento })).dados?.id;
}
async function categoria(vagas = 50, idadeMinima = 0) {
  seq += 1;
  return (await req("POST", `/api/eventos/${evento}/categorias`, { nome: `Cat ${seq}`, distanciaKm: 5, vagas, idadeMinima })).dados?.id;
}
const inscreve = (atletaId, categoriaId, abertoEm = NO_L1) => req("POST", "/api/inscricoes", { atletaId, categoriaId, abertoEm });
const insc = async (id) => (await req("GET", `/api/inscricoes/${id}`)).dados;
const cancela = (id) => req("POST", `/api/inscricoes/${id}/cancelamento`);
const espera = async (cat) => (await req("GET", `/api/categorias/${cat}/espera`)).dados;

async function executa() {
  // INS-01: sobe de banco vazio e lista vazia
  const vazio = await req("GET", "/api/eventos");
  registra("INS-01", vazio.status === 200 && Array.isArray(vazio.dados) && vazio.dados.length === 0,
    `status ${vazio.status}, corpo ${curto(vazio.dados)}`);

  // INS-02: cria evento e aparece na listagem
  const ev = await req("POST", "/api/eventos", { nome: "Corrida da Borborema", data: DATA_EVENTO });
  evento = ev.dados?.id;
  const lista = await req("GET", "/api/eventos");
  const presente = Array.isArray(lista.dados) && lista.dados.some((e) => e.id === evento);
  registra("INS-02", ev.status === 201 && evento !== undefined && presente,
    `status ${ev.status}, id ${evento}, presente ${presente}`);

  // INS-03: evento sem nome e recusado e nao cria
  const antes = (await req("GET", "/api/eventos")).dados?.length ?? -1;
  const semNome = await req("POST", "/api/eventos", { data: DATA_EVENTO });
  const depois = (await req("GET", "/api/eventos")).dados?.length ?? -2;
  registra("INS-03", semNome.status === 400 && antes === depois, `status ${semNome.status}, antes ${antes}, depois ${depois}`);

  // INS-04: cria categoria e lista com contadores zerados
  const cat = await req("POST", `/api/eventos/${evento}/categorias`, { nome: "10 km", distanciaKm: 10, vagas: 100, idadeMinima: 16 });
  const cats = await req("GET", `/api/eventos/${evento}/categorias`);
  const item = Array.isArray(cats.dados) ? cats.dados.find((c) => c.id === cat.dados?.id) : null;
  registra("INS-04", cat.status === 201 && cat.dados?.id !== undefined && cats.status === 200 &&
    item && item.confirmadas === 0 && item.emEspera === 0,
    `status ${cat.status}, listagem ${cats.status}, item ${curto(item)}`);

  // INS-05: categoria em evento inexistente
  const orfa = await req("POST", "/api/eventos/999999/categorias", { nome: "X", distanciaKm: 5, vagas: 10, idadeMinima: 0 });
  registra("INS-05", orfa.status === 404, `status ${orfa.status}`);

  // INS-06: lote e atleta
  const r1 = await req("POST", `/api/eventos/${evento}/lotes`, L1);
  const r2 = await req("POST", `/api/eventos/${evento}/lotes`, L2);
  lote1 = r1.dados?.id; lote2 = r2.dados?.id;
  const at = await req("POST", "/api/atletas", { nome: "Guga", email: "g@example.com", dataNascimento: "1990-06-15" });
  registra("INS-06", r1.status === 201 && r2.status === 201 && lote1 !== undefined && lote2 !== undefined &&
    at.status === 201 && at.dados?.id !== undefined,
    `lote ${r1.status}/${r2.status}, atleta ${at.status}`);

  // INS-07: inscricao no primeiro lote
  const catLote = await categoria();
  const i7 = await inscreve(await atleta(), catLote, NO_L1);
  const d7 = i7.dados ?? {};
  registra("INS-07", i7.status === 201 && d7.status === "confirmada" && d7.loteId === lote1 &&
    Number(d7.preco) === 80 && d7.posicaoEspera === null && d7.checkin === false,
    `status ${i7.status}, corpo ${curto(d7)}`);

  // INS-08: abertoEm exatamente no inicio do segundo lote
  const i8 = await inscreve(await atleta(), catLote, L2.inicio);
  registra("INS-08", i8.status === 201 && i8.dados?.loteId === lote2 && Number(i8.dados?.preco) === 100,
    `status ${i8.status}, lote ${i8.dados?.loteId}, preco ${i8.dados?.preco}`);

  // INS-09: fora de qualquer lote
  const i9 = await inscreve(await atleta(), catLote, "2026-12-01T00:00:00.000Z");
  registra("INS-09", i9.status === 400, `status ${i9.status}`);

  // INS-10 e INS-11: idade minima 18 na data do evento (16/05/2027)
  const catIdade = await categoria(50, 18);
  const i10 = await inscreve(await atleta("2009-05-17"), catIdade);
  registra("INS-10", i10.status === 400, `status ${i10.status}`);
  const i11 = await inscreve(await atleta("2009-05-16"), catIdade);
  registra("INS-11", i11.status === 201 && i11.dados?.status === "confirmada", `status ${i11.status}, corpo ${curto(i11.dados)}`);

  // INS-12 e INS-13: um atleta por categoria, mas pode ir a outra
  const catA = await categoria();
  const catB = await categoria();
  const unico = await atleta();
  const p1 = await inscreve(unico, catA);
  const p2 = await inscreve(unico, catA);
  registra("INS-12", p1.status === 201 && p2.status === 400, `primeira ${p1.status}, segunda ${p2.status}`);
  const p3 = await inscreve(unico, catB);
  registra("INS-13", p3.status === 201, `status ${p3.status}`);

  // INS-14 a INS-17: categoria com 2 vagas e fila
  const catFila = await categoria(2);
  const f = [];
  for (let i = 0; i < 4; i++) f.push((await inscreve(await atleta(), catFila)).dados ?? {});
  registra("INS-14", f[0].status === "confirmada" && f[1].status === "confirmada" &&
    f[2].status === "espera" && f[2].posicaoEspera === 1 && f[3].status === "espera" && f[3].posicaoEspera === 2,
    `fila ${curto(f.map((x) => [x.status, x.posicaoEspera]))}`);

  const fila = await espera(catFila);
  const contad = (await req("GET", `/api/eventos/${evento}/categorias`)).dados;
  const itemFila = Array.isArray(contad) ? contad.find((c) => c.id === catFila) : null;
  registra("INS-15", Array.isArray(fila) && fila.length === 2 && fila[0].id === f[2].id && fila[1].id === f[3].id &&
    fila[0].posicaoEspera === 1 && fila[1].posicaoEspera === 2 &&
    itemFila && itemFila.confirmadas === 2 && itemFila.emEspera === 2,
    `fila ${curto(fila)}, contadores ${curto(itemFila)}`);

  const c16 = await cancela(f[0].id);
  const promovida = await insc(f[2].id);
  const ultima = await insc(f[3].id);
  registra("INS-16", c16.status === 200 && c16.dados?.status === "cancelada" && c16.dados?.promovidaId === f[2].id &&
    promovida?.status === "confirmada" && promovida?.posicaoEspera === null &&
    ultima?.status === "espera" && ultima?.posicaoEspera === 1,
    `cancelamento ${c16.status} ${curto(c16.dados)}, promovida ${promovida?.status}, ultima ${ultima?.posicaoEspera}`);

  const c17 = await cancela(f[2].id);
  const cadeia = await insc(f[3].id);
  registra("INS-17", c17.status === 200 && c17.dados?.promovidaId === f[3].id && cadeia?.status === "confirmada",
    `cancelamento ${c17.status} ${curto(c17.dados)}, proxima ${cadeia?.status}`);

  // INS-18: cancelar do meio da fila
  const catMeio = await categoria(1);
  const m = [];
  for (let i = 0; i < 4; i++) m.push((await inscreve(await atleta(), catMeio)).dados ?? {});
  const c18 = await cancela(m[2].id);
  const fila18 = await espera(catMeio);
  registra("INS-18", c18.status === 200 && c18.dados?.promovidaId === null && Array.isArray(fila18) && fila18.length === 2 &&
    fila18[0].id === m[1].id && fila18[0].posicaoEspera === 1 && fila18[1].id === m[3].id && fila18[1].posicaoEspera === 2,
    `cancelamento ${c18.status}, fila ${curto(fila18)}`);

  // INS-19 e INS-20: fila vazia libera vaga; cancelar duas vezes
  const catSolo = await categoria(1);
  const s1 = (await inscreve(await atleta(), catSolo)).dados ?? {};
  const c19 = await cancela(s1.id);
  const s2 = await inscreve(await atleta(), catSolo);
  registra("INS-19", c19.status === 200 && c19.dados?.promovidaId === null && s2.status === 201 && s2.dados?.status === "confirmada",
    `cancelamento ${c19.status} ${curto(c19.dados)}, nova ${s2.status} ${s2.dados?.status}`);
  const c20 = await cancela(s1.id);
  registra("INS-20", c20.status === 400, `status ${c20.status}`);

  // INS-21: reinscricao apos cancelar
  const catVolta = await categoria();
  const volta = await atleta();
  const v1 = (await inscreve(volta, catVolta)).dados ?? {};
  await cancela(v1.id);
  const v2 = await inscreve(volta, catVolta);
  registra("INS-21", v2.status === 201 && v2.dados?.status === "confirmada", `status ${v2.status}, corpo ${curto(v2.dados)}`);

  // INS-22 e INS-23: check-in
  const ck = await req("POST", `/api/inscricoes/${v2.dados?.id}/checkin`);
  const ck2 = await req("POST", `/api/inscricoes/${v2.dados?.id}/checkin`);
  registra("INS-22", ck.status === 200 && ck.dados?.checkin === true && ck2.status === 400,
    `primeiro ${ck.status} ${ck.dados?.checkin}, repetido ${ck2.status}`);
  const ckEspera = await req("POST", `/api/inscricoes/${m[1].id}/checkin`);
  registra("INS-23", ckEspera.status === 400, `status ${ckEspera.status}`);

  // INS-24: resultado exige check-in
  const catRes = await categoria();
  const r = (await inscreve(await atleta(), catRes)).dados ?? {};
  const semCk = await req("POST", `/api/inscricoes/${r.id}/resultado`, { tempoSegundos: 1800 });
  await req("POST", `/api/inscricoes/${r.id}/checkin`);
  const comCk = await req("POST", `/api/inscricoes/${r.id}/resultado`, { tempoSegundos: 1800 });
  registra("INS-24", semCk.status === 400 && comCk.status === 200 && Number(comCk.dados?.tempoSegundos) === 1800,
    `sem check-in ${semCk.status}, com check-in ${comCk.status} ${comCk.dados?.tempoSegundos}`);

  // INS-25 e INS-26: classificacao em evento proprio
  const ev2 = (await req("POST", "/api/eventos", { nome: "Rustica", data: DATA_EVENTO })).dados?.id;
  await req("POST", `/api/eventos/${ev2}/lotes`, L1);
  const mkCat = async () => (await req("POST", `/api/eventos/${ev2}/categorias`, { nome: `C${++seq}`, distanciaKm: 5, vagas: 50, idadeMinima: 0 })).dados?.id;
  const cX = await mkCat();
  const cY = await mkCat();
  const corre = async (catId, tempo) => {
    const i = (await inscreve(await atleta(), catId)).dados ?? {};
    await req("POST", `/api/inscricoes/${i.id}/checkin`);
    if (tempo !== null) await req("POST", `/api/inscricoes/${i.id}/resultado`, { tempoSegundos: tempo });
    return i.id;
  };
  const x1 = await corre(cX, 1500);
  const y1 = await corre(cY, 1400);
  const x2 = await corre(cX, 1600);
  const y2 = await corre(cY, 1600);
  const semTempo = await corre(cX, null);
  const x3 = await corre(cX, 1700);

  const geral = (await req("GET", `/api/eventos/${ev2}/classificacao`)).dados;
  const porCat = (await req("GET", `/api/categorias/${cX}/classificacao`)).dados;
  const ordemGeral = Array.isArray(geral) ? geral.map((g) => g.inscricaoId) : [];
  const ordemCat = Array.isArray(porCat) ? porCat.map((g) => [g.inscricaoId, g.posicao]) : [];
  registra("INS-25", ordemGeral.length === 5 && ordemGeral[0] === y1 && ordemGeral[1] === x1 && ordemGeral[4] === x3 &&
    !ordemGeral.includes(semTempo) &&
    JSON.stringify(ordemCat) === JSON.stringify([[x1, 1], [x2, 2], [x3, 3]]),
    `geral ${curto(ordemGeral)}, categoria ${curto(ordemCat)}`);

  const posicoes = Array.isArray(geral) ? geral.map((g) => [g.inscricaoId, g.posicao]) : [];
  const [primeiro, segundo] = x2 < y2 ? [x2, y2] : [y2, x2];
  registra("INS-26", JSON.stringify(posicoes) === JSON.stringify([[y1, 1], [x1, 2], [primeiro, 3], [segundo, 3], [x3, 5]]),
    `posicoes ${curto(posicoes)}`);
}

const TODOS = Array.from({ length: 26 }, (_, i) => `INS-${String(i + 1).padStart(2, "0")}`);

let setupError = null;
try {
  setupError = await sobeServidor();
  if (!setupError) await executa();
} catch (erro) {
  setupError = `falha na suite: ${erro instanceof Error ? erro.message : String(erro)}`;
} finally {
  derruba();
}

// Critério não avaliado conta como reprovado, com o motivo registrado.
for (const id of TODOS) {
  if (!criteria.some((c) => c.id === id)) registra(id, false, setupError ?? "nao avaliado");
}
criteria.sort((a, b) => a.id.localeCompare(b.id));
console.log(JSON.stringify({ criteria, setupError: setupError ?? null }));
process.exit(0);
