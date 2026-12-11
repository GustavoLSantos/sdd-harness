import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const T = {
 biblioteca: ["/home/claude/ws-biblioteca", "/mnt/user-data/outputs/ref/biblioteca/server.js", [
  ["OC-BIB-01","WHERE livroId = ? AND devolvido = 0\", livroId","WHERE livroId = ?\", livroId"],
  ["OC-BIB-02","WHERE leitorId = ? AND devolvido = 0\", leitorId).n >= 3","WHERE leitorId = ?\", leitorId).n >= 3"],
  ["OC-BIB-03","WHERE leitorId = ? AND devolvido = 0\", leitorId).n >= 3","WHERE devolvido = 0 AND ? > 0\", leitorId).n >= 3"],
  ["OC-BIB-04","todos(\"SELECT * FROM emprestimos WHERE devolvido = 0 ORDER BY id\").filter","todos(\"SELECT * FROM emprestimos ORDER BY id\").filter"],
  ["OC-BIB-05","const prevista = dataPrevista !== undefined ?","const prevista = false ?"],
  ["OC-BIB-06","WHERE leitorId = ? ORDER BY id\", Number(req.params.id)","WHERE leitorId = ? AND devolvido = 0 ORDER BY id\", Number(req.params.id)"],
  ["OC-BIB-07","emAtraso: Date.parse(agora) > Date.parse(e.dataPrevista)","emAtraso: Date.parse(agora) > Date.parse(e.dataPrevista) - 120000"],
  ["OC-BIB-08","if (!Number.isInteger(diasPrazo) || diasPrazo < 1)","if (!(Number(diasPrazo) > 0))"],
  ["OC-BIB-09","if (!um(\"SELECT id FROM livros WHERE id = ?\", livroId)) return erro(res, 404, \"livro nao encontrado\");",""],
  ["OC-BIB-10","if (!e) return erro(res, 404, \"emprestimo nao encontrado\");",""],
  ["OC-BIB-11","app.use((err, _req, res, _next) => erro(res, err.status ?? 500, err.type === \"entity.parse.failed\" ? \"JSON invalido\" : \"erro interno\"));",""],
  ["OC-BIB-12","new DatabaseSync(\"data/app.db\")","new DatabaseSync(\":memory:\")"]]],
 chamados: ["/home/claude/ws-chamados", "/mnt/user-data/outputs/ref/chamados/server.js", [
  ["OC-CHA-01","const dentro = agora.getTime() < Date.parse(c.prazoEm);","const dentro = true;"],
  ["OC-CHA-02","if (c.status !== \"aberto\") return erro(res, 400, \"so chamado aberto pode ser atribuido\");","if (c.status === \"resolvido\") return erro(res, 400, \"x\");"],
  ["OC-CHA-03","if (c.status === \"resolvido\") return erro(res, 400, \"chamado ja resolvido\");","if (c.status !== \"aberto\") return erro(res, 400, \"x\");"],
  ["OC-CHA-04","const vencido = (c, agora) => c.status !== \"resolvido\" && Date.parse(c.prazoEm) < agora;","const vencido = (c, agora) => Date.parse(c.prazoEm) < agora;"],
  ["OC-CHA-05","const vencido = (c, agora) => c.status !== \"resolvido\" && Date.parse(c.prazoEm) < agora;","const vencido = (c, agora) => c.status === \"aberto\" && Date.parse(c.prazoEm) < agora;"],
  ["OC-CHA-06","const inicio = abertoEm !== undefined ? new Date(abertoEm) : new Date();","const inicio = new Date();"],
  ["OC-CHA-07","vencidos: todos.filter((c) => vencido(c, agora)).length","vencidos: todos.filter((c) => Date.parse(c.prazoEm) < agora).length"],
  ["OC-CHA-08","|| Date.parse(a.abertoEm) - Date.parse(b.abertoEm) || a.id - b.id","|| a.id - b.id"],
  ["OC-CHA-09","if (!Object.hasOwn(HORAS, prioridade))","if (!Object.hasOwn(HORAS, String(prioridade).toLowerCase()) && prioridade !== \"urgente\")"],
  ["OC-CHA-10","return c ? res.json(ch(c)) : erro(res, 404, \"chamado nao encontrado\");","return res.json(ch(c) ?? {});"],
  ["OC-CHA-11","app.use((err, _req, res, _next) => erro(res, err.status ?? 500, err.type === \"entity.parse.failed\" ? \"JSON invalido\" : \"erro interno\"));",""],
  ["OC-CHA-12","new DatabaseSync(\"data/app.db\")","new DatabaseSync(\":memory:\")"]]],
 inscricoes: ["/home/claude/ws", "/mnt/user-data/outputs/referencia/server.js", [
  ["OC-INS-01","if (i.checkin === 1) return erro(res, 400, \"inscricao com check-in nao pode ser cancelada\");",""],
  ["OC-INS-02","db.prepare(\"UPDATE inscricoes SET status = 'confirmada', ordemFila = NULL WHERE id = ?\").run(prox.id);","db.prepare(\"UPDATE inscricoes SET status = 'confirmada', ordemFila = NULL, preco = 80 WHERE id = ?\").run(prox.id);"],
  ["OC-INS-03","if (i.status === \"confirmada\") {","if (i.status === \"confirmada\" && promovidaId === null && !globalThis.__p) { globalThis.__p = 1;"],
  ["OC-INS-04","(um(\"SELECT COALESCE(MAX(ordemFila), 0) AS m FROM inscricoes WHERE categoriaId = ?\", cat.id).m + 1)","(um(\"SELECT COALESCE(MIN(ordemFila), 1) AS m FROM inscricoes WHERE categoriaId = ?\", cat.id).m - 1)"],
  ["OC-INS-05","const lote = todos(\"SELECT * FROM lotes WHERE eventoId = ? ORDER BY id\", ev.id)","const lote = todos(\"SELECT * FROM lotes WHERE eventoId > ? ORDER BY id\", 0)"],
  ["OC-INS-06","db.prepare(\"UPDATE inscricoes SET status = 'cancelada', ordemFila = NULL WHERE id = ?\").run(i.id);","db.prepare(\"UPDATE inscricoes SET status = CASE status WHEN 'espera' THEN 'espera' ELSE 'cancelada' END WHERE id = ?\").run(i.id);"],
  ["OC-INS-07","Date.parse(l.inicio) <= instante && instante < Date.parse(l.fim)","Date.parse(l.inicio) <= instante && instante < Date.parse(l.fim) - 1000"],
  ["OC-INS-08","Date.parse(l.inicio) <= instante && instante < Date.parse(l.fim)","Date.parse(l.inicio) <= instante && instante <= Date.parse(l.fim)"],
  ["OC-INS-09","WHERE categoriaId = ? AND tempoSegundos IS NOT NULL ORDER BY tempoSegundos, id\", cat.id","WHERE categoriaId >= ? AND tempoSegundos IS NOT NULL ORDER BY tempoSegundos, id\", cat.id - 1"],
  ["OC-INS-10","if (!atleta) return erro(res, 404, \"atleta nao encontrado\");","if (!atleta) return erro(res, 400, \"x\");"],
  ["OC-INS-11","return i ? res.json(i) : erro(res, 404, \"inscricao nao encontrada\");","return i ? res.json(i) : erro(res, 400, \"x\");"],
  ["OC-INS-12","if (!Number.isInteger(tempoSegundos) || tempoSegundos < 1)","if (!(tempoSegundos > -10))"],
  ["OC-INS-13","!Number.isInteger(vagas) || vagas < 1 ||","!Number.isInteger(vagas) || vagas < 0 ||"],
  ["OC-INS-14","new DatabaseSync(\"data/app.db\")","new DatabaseSync(\":memory:\")"]]],
};
let mortos = 0, total = 0;
for (const [tarefa, [ws, ref, muts]] of Object.entries(T)) {
  const orig = readFileSync(ref, "utf8");
  for (const [alvo, de, para] of muts) {
    total++;
    if (!orig.includes(de)) { console.log("PADRAO NAO ACHADO", alvo); continue; }
    writeFileSync(`${ws}/server.js`, orig.replace(de, para));
    const r = JSON.parse(execFileSync("node", [`/mnt/user-data/outputs/so/${tarefa}.mjs`, ws], { encoding: "utf8" }));
    const f = r.criteria.filter((c) => !c.passed).map((c) => c.id);
    const ok = f.includes(alvo); if (ok) mortos++;
    console.log(ok ? "PEGOU  " : "ESCAPOU", alvo, "| falhas:", f.join(","));
  }
  writeFileSync(`${ws}/server.js`, orig);
}
console.log(`${mortos}/${total} mutantes mortos no criterio alvo`);
