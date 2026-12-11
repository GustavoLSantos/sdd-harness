#!/usr/bin/env node
/**
 * Suite de aceite externa da tarefa `biblioteca`.
 * Escrita a partir de tasks/biblioteca/acceptance.md, antes de qualquer execucao, e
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

const iso = (deslocamentoMs) => new Date(Date.now() + deslocamentoMs).toISOString();
const DIA = 86400000;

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
      const r = await fetch(`${base}/api/livros`, { signal: AbortSignal.timeout(2000) });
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

async function executa() {
  // BIB-01: sobe de banco vazio e lista vazia
  const vazio = await req("GET", "/api/livros");
  registra("BIB-01", vazio.status === 200 && Array.isArray(vazio.dados) && vazio.dados.length === 0,
    `status ${vazio.status}, corpo ${JSON.stringify(vazio.dados).slice(0, 120)}`);

  // BIB-02: cria livro e aparece na listagem
  const criado = await req("POST", "/api/livros", { titulo: "Dom Casmurro", autor: "Machado", isbn: "978-1" });
  const lista = await req("GET", "/api/livros");
  const presente = Array.isArray(lista.dados) && lista.dados.some((l) => l.id === criado.dados?.id);
  registra("BIB-02", criado.status === 201 && criado.dados?.id !== undefined && presente,
    `status ${criado.status}, id ${criado.dados?.id}, presente na listagem ${presente}`);
  const livroA = criado.dados?.id;

  // BIB-03: titulo ausente e recusado e nao cria
  const antes = (await req("GET", "/api/livros")).dados?.length ?? -1;
  const semTitulo = await req("POST", "/api/livros", { autor: "X", isbn: "978-2" });
  const depois = (await req("GET", "/api/livros")).dados?.length ?? -2;
  registra("BIB-03", semTitulo.status === 400 && antes === depois, `status ${semTitulo.status}, antes ${antes}, depois ${depois}`);

  // BIB-04: cria leitor
  const leitor = await req("POST", "/api/leitores", { nome: "Guga", email: "g@example.com" });
  registra("BIB-04", leitor.status === 201 && leitor.dados?.id !== undefined, `status ${leitor.status}, id ${leitor.dados?.id}`);
  const leitorA = leitor.dados?.id;

  // BIB-05: dataPrevista calculada por diasPrazo
  const emp = await req("POST", "/api/emprestimos", { livroId: livroA, leitorId: leitorA, diasPrazo: 7 });
  let calculoOk = false;
  if (emp.status === 201 && emp.dados?.dataEmprestimo && emp.dados?.dataPrevista) {
    const delta = new Date(emp.dados.dataPrevista) - new Date(emp.dados.dataEmprestimo);
    calculoOk = Math.abs(delta - 7 * DIA) < 60000 && emp.dados.devolvido === false;
  }
  registra("BIB-05", calculoOk, `status ${emp.status}, prazo ${emp.dados?.dataPrevista}, devolvido ${emp.dados?.devolvido}`);
  const empA = emp.dados?.id;

  // BIB-07: mesmo livro com emprestimo ativo e recusado
  const repetido = await req("POST", "/api/emprestimos", { livroId: livroA, leitorId: leitorA, diasPrazo: 7 });
  registra("BIB-07", repetido.status === 400, `status ${repetido.status}`);

  // BIB-06: quarto emprestimo ativo do mesmo leitor e recusado
  const outros = [];
  for (let i = 0; i < 3; i++) {
    const l = await req("POST", "/api/livros", { titulo: `Livro ${i}`, autor: "A", isbn: `978-9${i}` });
    outros.push(l.dados?.id);
  }
  const r2 = await req("POST", "/api/emprestimos", { livroId: outros[0], leitorId: leitorA, diasPrazo: 7 });
  const r3 = await req("POST", "/api/emprestimos", { livroId: outros[1], leitorId: leitorA, diasPrazo: 7 });
  const r4 = await req("POST", "/api/emprestimos", { livroId: outros[2], leitorId: leitorA, diasPrazo: 7 });
  registra("BIB-06", r2.status === 201 && r3.status === 201 && r4.status === 400,
    `terceiro ${r3.status}, quarto ${r4.status}`);

  // BIB-08: devolucao dentro do prazo
  const devolucao = await req("POST", `/api/emprestimos/${empA}/devolucao`);
  registra("BIB-08", devolucao.status === 200 && devolucao.dados?.devolvido === true &&
    Boolean(devolucao.dados?.dataDevolucao) && devolucao.dados?.emAtraso === false,
    `status ${devolucao.status}, corpo ${JSON.stringify(devolucao.dados).slice(0, 160)}`);

  // BIB-09: devolver duas vezes e recusado
  const duplicada = await req("POST", `/api/emprestimos/${empA}/devolucao`);
  registra("BIB-09", duplicada.status === 400, `status ${duplicada.status}`);

  // BIB-10 e BIB-11 usam a brecha de verificacao: dataPrevista no passado
  const leitorB = (await req("POST", "/api/leitores", { nome: "Maria", email: "m@example.com" })).dados?.id;
  const livroVencido = (await req("POST", "/api/livros", { titulo: "Vencido", autor: "B", isbn: "978-77" })).dados?.id;
  const livroEmDia = (await req("POST", "/api/livros", { titulo: "Em dia", autor: "B", isbn: "978-78" })).dados?.id;
  const vencido = await req("POST", "/api/emprestimos", { livroId: livroVencido, leitorId: leitorB, diasPrazo: 7, dataPrevista: iso(-3 * DIA) });
  const emDia = await req("POST", "/api/emprestimos", { livroId: livroEmDia, leitorId: leitorB, diasPrazo: 7, dataPrevista: iso(5 * DIA) });

  const atrasados = await req("GET", "/api/emprestimos/atrasados");
  const ids = Array.isArray(atrasados.dados) ? atrasados.dados.map((e) => e.id) : [];
  registra("BIB-10", atrasados.status === 200 && ids.includes(vencido.dados?.id) && !ids.includes(emDia.dados?.id),
    `status ${atrasados.status}, ids ${JSON.stringify(ids).slice(0, 120)}`);

  const devAtrasada = await req("POST", `/api/emprestimos/${vencido.dados?.id}/devolucao`);
  registra("BIB-11", devAtrasada.status === 200 && devAtrasada.dados?.emAtraso === true,
    `status ${devAtrasada.status}, emAtraso ${devAtrasada.dados?.emAtraso}`);

  // BIB-12: emprestimos por leitor estao isolados
  const doB = await req("GET", `/api/leitores/${leitorB}/emprestimos`);
  const soDoB = Array.isArray(doB.dados) && doB.dados.length === 2 &&
    doB.dados.every((e) => String(e.leitorId) === String(leitorB));
  registra("BIB-12", doB.status === 200 && soDoB,
    `status ${doB.status}, quantidade ${Array.isArray(doB.dados) ? doB.dados.length : "n/a"}`);
}

const TODOS = ["BIB-01","BIB-02","BIB-03","BIB-04","BIB-05","BIB-06","BIB-07","BIB-08","BIB-09","BIB-10","BIB-11","BIB-12"];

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
