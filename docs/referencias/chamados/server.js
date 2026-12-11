// Implementacao de referencia da tarefa `chamados`, reescrita para validar a
// suite oculta (as do B7 nao foram preservadas). Fica fora de tasks/.
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/app.db");
db.exec(`CREATE TABLE IF NOT EXISTS chamados (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, descricao TEXT, prioridade TEXT NOT NULL,
  solicitante TEXT, status TEXT NOT NULL, abertoEm TEXT NOT NULL, prazoEm TEXT NOT NULL, responsavel TEXT, resolucao TEXT,
  resolvidoEm TEXT, dentroDoPrazo INTEGER)`);

const HORAS = { alta: 4, media: 24, baixa: 72 };
const ORDEM = { alta: 0, media: 1, baixa: 2 };
const app = express();
app.use(express.json());
const erro = (res, s, m) => res.status(s).json({ error: m });
const texto = (s) => typeof s === "string" && s.trim().length > 0;
const um = (q, ...p) => db.prepare(q).get(...p);
const ch = (c) => c && ({ ...c, dentroDoPrazo: c.dentroDoPrazo === null ? null : c.dentroDoPrazo === 1 });
const vencido = (c, agora) => c.status !== "resolvido" && Date.parse(c.prazoEm) < agora;

app.post("/api/chamados", (req, res) => {
  const { titulo, descricao, prioridade, solicitante, abertoEm } = req.body ?? {};
  if (!texto(titulo)) return erro(res, 400, "titulo obrigatorio");
  if (!Object.hasOwn(HORAS, prioridade)) return erro(res, 400, "prioridade deve ser baixa, media ou alta");
  if (abertoEm !== undefined && Number.isNaN(Date.parse(abertoEm))) return erro(res, 400, "abertoEm invalido");
  const inicio = abertoEm !== undefined ? new Date(abertoEm) : new Date();
  const prazo = new Date(inicio.getTime() + HORAS[prioridade] * 3600000);
  const r = db.prepare("INSERT INTO chamados (titulo, descricao, prioridade, solicitante, status, abertoEm, prazoEm) VALUES (?, ?, ?, ?, 'aberto', ?, ?)")
    .run(titulo, descricao ?? null, prioridade, solicitante ?? null, inicio.toISOString(), prazo.toISOString());
  res.status(201).json(ch(um("SELECT * FROM chamados WHERE id = ?", Number(r.lastInsertRowid))));
});

app.get("/api/chamados", (_q, res) => {
  const lista = db.prepare("SELECT * FROM chamados").all();
  lista.sort((a, b) => ORDEM[a.prioridade] - ORDEM[b.prioridade] || Date.parse(a.abertoEm) - Date.parse(b.abertoEm) || a.id - b.id);
  res.json(lista.map(ch));
});

app.get("/api/chamados/vencidos", (_q, res) => {
  const agora = Date.now();
  res.json(db.prepare("SELECT * FROM chamados ORDER BY id").all().filter((c) => vencido(c, agora)).map(ch));
});

app.get("/api/metricas", (_q, res) => {
  const todos = db.prepare("SELECT * FROM chamados").all(), agora = Date.now();
  res.json({ abertos: todos.filter((c) => c.status === "aberto").length, emAndamento: todos.filter((c) => c.status === "em_andamento").length,
    resolvidos: todos.filter((c) => c.status === "resolvido").length, vencidos: todos.filter((c) => vencido(c, agora)).length });
});

app.get("/api/chamados/:id", (req, res) => {
  const c = um("SELECT * FROM chamados WHERE id = ?", Number(req.params.id));
  return c ? res.json(ch(c)) : erro(res, 404, "chamado nao encontrado");
});

app.post("/api/chamados/:id/atribuir", (req, res) => {
  const c = um("SELECT * FROM chamados WHERE id = ?", Number(req.params.id));
  if (!c) return erro(res, 404, "chamado nao encontrado");
  const { responsavel } = req.body ?? {};
  if (!texto(responsavel)) return erro(res, 400, "responsavel obrigatorio");
  if (c.status !== "aberto") return erro(res, 400, "so chamado aberto pode ser atribuido");
  db.prepare("UPDATE chamados SET status = 'em_andamento', responsavel = ? WHERE id = ?").run(responsavel, c.id);
  res.json({ id: c.id, status: "em_andamento", responsavel });
});

app.post("/api/chamados/:id/resolver", (req, res) => {
  const c = um("SELECT * FROM chamados WHERE id = ?", Number(req.params.id));
  if (!c) return erro(res, 404, "chamado nao encontrado");
  const { resolucao } = req.body ?? {};
  if (!texto(resolucao)) return erro(res, 400, "resolucao obrigatoria");
  if (c.status === "resolvido") return erro(res, 400, "chamado ja resolvido");
  const agora = new Date();
  const dentro = agora.getTime() < Date.parse(c.prazoEm);
  db.prepare("UPDATE chamados SET status = 'resolvido', resolucao = ?, resolvidoEm = ?, dentroDoPrazo = ? WHERE id = ?")
    .run(resolucao, agora.toISOString(), dentro ? 1 : 0, c.id);
  res.json({ id: c.id, status: "resolvido", resolucao, resolvidoEm: agora.toISOString(), dentroDoPrazo: dentro });
});

app.use((err, _req, res, _next) => erro(res, err.status ?? 500, err.type === "entity.parse.failed" ? "JSON invalido" : "erro interno"));
app.get("/", (_q, res) => res.type("html").send("<h1>Chamados</h1>"));
app.listen(Number(process.env.PORT ?? 3000));
