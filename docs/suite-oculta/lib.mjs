/**
 * Base comum das suites ocultas. Mesmo mecanismo das suites divulgadas: so contrato HTTP,
 * banco apagado antes da primeira subida, nunca escrita direta no banco. Acrescenta o
 * reinicio sem apagar o banco, usado nos criterios de persistencia (categoria P).
 */
import { spawn } from "node:child_process";
import { rmSync, existsSync } from "node:fs";
import { join } from "node:path";

export function criaSuite(workspace, rotaSaude, ids) {
  const PORT = 3500 + Math.floor(Math.random() * 400);
  const base = `http://127.0.0.1:${PORT}`;
  const criteria = [];
  let server = null;

  const registra = (id, passed, detail = "") =>
    criteria.push({ id, passed: Boolean(passed), detail: String(detail).slice(0, 400) });

  async function req(metodo, caminho, corpo, cru = false) {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: corpo !== undefined ? { "content-type": "application/json" } : undefined,
      body: corpo === undefined ? undefined : cru ? corpo : JSON.stringify(corpo),
    });
    let dados = null;
    const texto = await resposta.text();
    try { dados = texto ? JSON.parse(texto) : null; } catch { dados = texto; }
    return { status: resposta.status, dados };
  }

  async function sobe({ limpar }) {
    if (limpar) {
      const db = join(workspace, "data", "app.db");
      for (const c of [db, `${db}-wal`, `${db}-shm`]) if (existsSync(c)) rmSync(c, { force: true });
    }
    server = spawn("npm", ["start"], { cwd: workspace, env: { ...process.env, PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let saida = "";
    server.stdout.on("data", (c) => { saida += c.toString(); });
    server.stderr.on("data", (c) => { saida += c.toString(); });
    const limite = Date.now() + 40000;
    while (Date.now() < limite) {
      try {
        const r = await fetch(base + rotaSaude, { signal: AbortSignal.timeout(2000) });
        if (r.status < 500) return null;
      } catch { /* subindo */ }
      if (server.exitCode !== null) return `servidor encerrou com codigo ${server.exitCode}: ${saida.slice(-600)}`;
      await new Promise((r) => setTimeout(r, 700));
    }
    return `servidor nao respondeu em 40s: ${saida.slice(-600)}`;
  }

  async function derruba() {
    if (!server) return;
    const s = server;
    server = null;
    const fim = new Promise((r) => s.once("exit", r));
    try { process.kill(-s.pid, "SIGTERM"); } catch { /* ignora */ }
    const t = setTimeout(() => { try { process.kill(-s.pid, "SIGKILL"); } catch { /* ignora */ } }, 3000);
    await Promise.race([fim, new Promise((r) => setTimeout(r, 5000))]);
    clearTimeout(t);
    // npm start pode deixar o node filho vivo; espera a porta liberar
    for (let i = 0; i < 20; i++) {
      try { await fetch(base + rotaSaude, { signal: AbortSignal.timeout(500) }); } catch { return; }
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  async function reinicia() {
    await derruba();
    return sobe({ limpar: false });
  }

  async function executa(corpo) {
    let setupError = null;
    try {
      setupError = await sobe({ limpar: true });
      if (!setupError) await corpo({ req, registra, reinicia });
    } catch (erro) {
      setupError = `falha na suite: ${erro instanceof Error ? erro.message : String(erro)}`;
    } finally {
      await derruba();
    }
    for (const id of ids) if (!criteria.some((c) => c.id === id)) registra(id, false, setupError ?? "nao avaliado");
    criteria.sort((a, b) => a.id.localeCompare(b.id));
    console.log(JSON.stringify({ criteria, setupError: setupError ?? null }));
    process.exit(0);
  }

  return { executa };
}

export const eh4xx = (s) => s >= 400 && s < 500;
export const curto = (v) => JSON.stringify(v ?? null).slice(0, 160);
