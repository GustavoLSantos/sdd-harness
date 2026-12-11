#!/usr/bin/env node
/**
 * Suite de aceite externa da tarefa `chamados`.
 * Escrita a partir de tasks/chamados/acceptance.md, antes de qualquer execucao, e
 * inacessivel aos agentes. Fala apenas pelo contrato HTTP.
 *
 * Uso: node run.mjs <caminho-do-workspace>
 * Saida: uma unica linha JSON em stdout.
 */
import { spawn } from "node:child_process";
import { rmSync, existsSync } from "node:fs";
import { join } from "node:path";

const workspace = process.argv[2];
if (!workspace) { console.log(JSON.stringify({ criteria: [], setupError: "workspace nao informado" })); process.exit(0); }

const PORT = 3500 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${PORT}`;
const criteria = [];
let server = null;
const HORA = 3600000;

const registra = (id, passed, detail = "") => criteria.push({ id, passed: Boolean(passed), detail: String(detail).slice(0, 400) });
const iso = (deslocamentoMs) => new Date(Date.now() + deslocamentoMs).toISOString();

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
      const r = await fetch(`${base}/api/chamados`, { signal: AbortSignal.timeout(2000) });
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

const novo = (prioridade, extra = {}) => ({
  titulo: `Chamado ${prioridade}`, descricao: "descricao", prioridade, solicitante: "Guga", ...extra,
});

async function executa() {
  // CHA-01
  const vazio = await req("GET", "/api/chamados");
  registra("CHA-01", vazio.status === 200 && Array.isArray(vazio.dados) && vazio.dados.length === 0,
    `status ${vazio.status}, corpo ${JSON.stringify(vazio.dados).slice(0, 120)}`);

  // CHA-02
  const alta = await req("POST", "/api/chamados", novo("alta"));
  registra("CHA-02", alta.status === 201 && alta.dados?.id !== undefined && alta.dados?.status === "aberto",
    `status ${alta.status}, corpo ${JSON.stringify(alta.dados).slice(0, 160)}`);

  // CHA-03: alta em 4 horas
  const prazoHoras = (c) => (new Date(c.prazoEm) - new Date(c.abertoEm)) / HORA;
  registra("CHA-03", alta.status === 201 && Math.abs(prazoHoras(alta.dados) - 4) < 0.05,
    `horas ${alta.status === 201 ? prazoHoras(alta.dados) : "n/a"}`);

  // CHA-04: media 24h, baixa 72h
  const media = await req("POST", "/api/chamados", novo("media"));
  const baixa = await req("POST", "/api/chamados", novo("baixa"));
  const okMedia = media.status === 201 && Math.abs(prazoHoras(media.dados) - 24) < 0.05;
  const okBaixa = baixa.status === 201 && Math.abs(prazoHoras(baixa.dados) - 72) < 0.05;
  registra("CHA-04", okMedia && okBaixa,
    `media ${media.status === 201 ? prazoHoras(media.dados) : "n/a"}h, baixa ${baixa.status === 201 ? prazoHoras(baixa.dados) : "n/a"}h`);

  // CHA-05: prioridade invalida
  const antes = (await req("GET", "/api/chamados")).dados?.length ?? -1;
  const invalida = await req("POST", "/api/chamados", novo("urgentissima"));
  const depois = (await req("GET", "/api/chamados")).dados?.length ?? -2;
  registra("CHA-05", invalida.status === 400 && antes === depois, `status ${invalida.status}, antes ${antes}, depois ${depois}`);

  // CHA-06: titulo ausente
  const semTitulo = await req("POST", "/api/chamados", { descricao: "x", prioridade: "baixa", solicitante: "G" });
  registra("CHA-06", semTitulo.status === 400, `status ${semTitulo.status}`);

  // CHA-07: atribuicao
  const atribuicao = await req("POST", `/api/chamados/${media.dados?.id}/atribuir`, { responsavel: "Ana" });
  const consultado = await req("GET", `/api/chamados/${media.dados?.id}`);
  registra("CHA-07", atribuicao.status === 200 && atribuicao.dados?.status === "em_andamento" &&
    consultado.dados?.responsavel === "Ana",
    `status ${atribuicao.status}, estado ${consultado.dados?.status}, responsavel ${consultado.dados?.responsavel}`);

  // CHA-08: resolucao vazia ou ausente
  const semResolucao = await req("POST", `/api/chamados/${media.dados?.id}/resolver`, {});
  const resolucaoVazia = await req("POST", `/api/chamados/${media.dados?.id}/resolver`, { resolucao: "" });
  registra("CHA-08", semResolucao.status === 400 && resolucaoVazia.status === 400,
    `ausente ${semResolucao.status}, vazia ${resolucaoVazia.status}`);

  // CHA-09 e CHA-11: resolucao valida, dentro do prazo
  const resolvido = await req("POST", `/api/chamados/${baixa.dados?.id}/resolver`, { resolucao: "trocado o cabo" });
  registra("CHA-09", resolvido.status === 200 && resolvido.dados?.status === "resolvido" && Boolean(resolvido.dados?.resolvidoEm),
    `status ${resolvido.status}, corpo ${JSON.stringify(resolvido.dados).slice(0, 160)}`);
  registra("CHA-11", resolvido.status === 200 && resolvido.dados?.dentroDoPrazo === true,
    `dentroDoPrazo ${resolvido.dados?.dentroDoPrazo}`);

  // CHA-10: operar chamado ja resolvido
  const reatribuir = await req("POST", `/api/chamados/${baixa.dados?.id}/atribuir`, { responsavel: "Bia" });
  const reresolver = await req("POST", `/api/chamados/${baixa.dados?.id}/resolver`, { resolucao: "de novo" });
  registra("CHA-10", reatribuir.status === 400 && reresolver.status === 400,
    `atribuir ${reatribuir.status}, resolver ${reresolver.status}`);

  // CHA-12: ordenacao por prioridade e, dentro dela, por antiguidade
  const antiga = await req("POST", "/api/chamados", novo("alta", { abertoEm: iso(-10 * HORA) }));
  const fila = await req("GET", "/api/chamados");
  let ordenada = false;
  if (Array.isArray(fila.dados)) {
    const peso = { alta: 0, media: 1, baixa: 2 };
    ordenada = fila.dados.every((c, i) => {
      if (i === 0) return true;
      const anterior = fila.dados[i - 1];
      if (peso[anterior.prioridade] !== peso[c.prioridade]) return peso[anterior.prioridade] < peso[c.prioridade];
      return new Date(anterior.abertoEm) <= new Date(c.abertoEm);
    });
  }
  registra("CHA-12", fila.status === 200 && ordenada,
    `sequencia ${Array.isArray(fila.dados) ? fila.dados.map((c) => c.prioridade).join(",") : "n/a"}`);

  // CHA-13: vencidos usa a brecha de verificacao
  const vencidos = await req("GET", "/api/chamados/vencidos");
  const idsVencidos = Array.isArray(vencidos.dados) ? vencidos.dados.map((c) => String(c.id)) : [];
  registra("CHA-13", vencidos.status === 200 && idsVencidos.includes(String(antiga.dados?.id)) &&
    !idsVencidos.includes(String(alta.dados?.id)),
    `status ${vencidos.status}, ids ${JSON.stringify(idsVencidos).slice(0, 120)}`);

  // CHA-14: metricas coerentes com o estado montado
  const metricas = await req("GET", "/api/metricas");
  const fila2 = (await req("GET", "/api/chamados")).dados ?? [];
  const esperado = {
    abertos: fila2.filter((c) => c.status === "aberto").length,
    emAndamento: fila2.filter((c) => c.status === "em_andamento").length,
    resolvidos: fila2.filter((c) => c.status === "resolvido").length,
  };
  const m = metricas.dados ?? {};
  registra("CHA-14", metricas.status === 200 && m.abertos === esperado.abertos &&
    m.emAndamento === esperado.emAndamento && m.resolvidos === esperado.resolvidos &&
    typeof m.vencidos === "number",
    `obtido ${JSON.stringify(m).slice(0, 140)}, esperado ${JSON.stringify(esperado)}`);
}

const TODOS = ["CHA-01","CHA-02","CHA-03","CHA-04","CHA-05","CHA-06","CHA-07","CHA-08","CHA-09","CHA-10","CHA-11","CHA-12","CHA-13","CHA-14"];

let setupError = null;
try {
  setupError = await sobeServidor();
  if (!setupError) await executa();
} catch (erro) {
  setupError = `falha na suite: ${erro instanceof Error ? erro.message : String(erro)}`;
} finally {
  derruba();
}

for (const id of TODOS) {
  if (!criteria.some((c) => c.id === id)) registra(id, false, setupError ?? "nao avaliado");
}
criteria.sort((a, b) => a.id.localeCompare(b.id));
console.log(JSON.stringify({ criteria, setupError: setupError ?? null }));
process.exit(0);
