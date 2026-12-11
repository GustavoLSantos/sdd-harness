// Implementacao de referencia da tarefa `biblioteca`, reescrita para validar a
// suite oculta (as do B7 nao foram preservadas). Fica fora de tasks/.
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/app.db");
db.exec(`
  CREATE TABLE IF NOT EXISTS livros (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, autor TEXT NOT NULL, isbn TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS leitores (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS emprestimos (id INTEGER PRIMARY KEY, livroId INTEGER NOT NULL, leitorId INTEGER NOT NULL,
    dataEmprestimo TEXT NOT NULL, dataPrevista TEXT NOT NULL, devolvido INTEGER NOT NULL DEFAULT 0, dataDevolucao TEXT);
`);

const app = express();
app.use(express.json());
const erro = (res, s, m) => res.status(s).json({ error: m });
const texto = (s) => typeof s === "string" && s.trim().length > 0;
const um = (q, ...p) => db.prepare(q).get(...p);
const todos = (q, ...p) => db.prepare(q).all(...p);
const emp = (e) => e && ({ id: e.id, livroId: e.livroId, leitorId: e.leitorId, dataEmprestimo: e.dataEmprestimo,
  dataPrevista: e.dataPrevista, devolvido: e.devolvido === 1, dataDevolucao: e.dataDevolucao ?? null });

app.post("/api/livros", (req, res) => {
  const { titulo, autor, isbn } = req.body ?? {};
  if (!texto(titulo) || !texto(autor) || !texto(isbn)) return erro(res, 400, "titulo, autor e isbn sao obrigatorios");
  const r = db.prepare("INSERT INTO livros (titulo, autor, isbn) VALUES (?, ?, ?)").run(titulo, autor, isbn);
  res.status(201).json({ id: Number(r.lastInsertRowid), titulo, autor, isbn });
});
app.get("/api/livros", (_q, res) => res.json(todos("SELECT * FROM livros ORDER BY id")));

app.post("/api/leitores", (req, res) => {
  const { nome, email } = req.body ?? {};
  if (!texto(nome) || !texto(email)) return erro(res, 400, "nome e email sao obrigatorios");
  const r = db.prepare("INSERT INTO leitores (nome, email) VALUES (?, ?)").run(nome, email);
  res.status(201).json({ id: Number(r.lastInsertRowid), nome, email });
});

app.post("/api/emprestimos", (req, res) => {
  const { livroId, leitorId, diasPrazo, dataPrevista } = req.body ?? {};
  if (!Number.isInteger(diasPrazo) || diasPrazo < 1) return erro(res, 400, "diasPrazo deve ser inteiro positivo");
  if (dataPrevista !== undefined && Number.isNaN(Date.parse(dataPrevista))) return erro(res, 400, "dataPrevista invalida");
  if (!um("SELECT id FROM livros WHERE id = ?", livroId)) return erro(res, 404, "livro nao encontrado");
  if (!um("SELECT id FROM leitores WHERE id = ?", leitorId)) return erro(res, 404, "leitor nao encontrado");
  if (um("SELECT id FROM emprestimos WHERE livroId = ? AND devolvido = 0", livroId)) return erro(res, 400, "livro ja emprestado");
  if (um("SELECT COUNT(*) n FROM emprestimos WHERE leitorId = ? AND devolvido = 0", leitorId).n >= 3)
    return erro(res, 400, "limite de 3 emprestimos ativos");
  const agora = new Date();
  const prevista = dataPrevista !== undefined ? new Date(dataPrevista).toISOString()
    : new Date(agora.getTime() + diasPrazo * 86400000).toISOString();
  const r = db.prepare("INSERT INTO emprestimos (livroId, leitorId, dataEmprestimo, dataPrevista) VALUES (?, ?, ?, ?)")
    .run(livroId, leitorId, agora.toISOString(), prevista);
  res.status(201).json(emp(um("SELECT * FROM emprestimos WHERE id = ?", Number(r.lastInsertRowid))));
});

app.post("/api/emprestimos/:id/devolucao", (req, res) => {
  const e = um("SELECT * FROM emprestimos WHERE id = ?", Number(req.params.id));
  if (!e) return erro(res, 404, "emprestimo nao encontrado");
  if (e.devolvido === 1) return erro(res, 400, "emprestimo ja devolvido");
  const agora = new Date().toISOString();
  db.prepare("UPDATE emprestimos SET devolvido = 1, dataDevolucao = ? WHERE id = ?").run(agora, e.id);
  res.json({ id: e.id, devolvido: true, dataDevolucao: agora, emAtraso: Date.parse(agora) > Date.parse(e.dataPrevista) });
});

app.get("/api/leitores/:id/emprestimos", (req, res) =>
  res.json(todos("SELECT * FROM emprestimos WHERE leitorId = ? ORDER BY id", Number(req.params.id)).map(emp)));

app.get("/api/emprestimos/atrasados", (_q, res) => {
  const agora = Date.now();
  res.json(todos("SELECT * FROM emprestimos WHERE devolvido = 0 ORDER BY id").filter((e) => Date.parse(e.dataPrevista) < agora).map(emp));
});

app.use((err, _req, res, _next) => erro(res, err.status ?? 500, err.type === "entity.parse.failed" ? "JSON invalido" : "erro interno"));
app.get("/", (_q, res) => res.type("html").send("<h1>Biblioteca</h1>"));
app.listen(Number(process.env.PORT ?? 3000));
