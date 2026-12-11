// Implementacao de referencia da tarefa `inscricoes`, usada so para validar a suite externa.
// Fica fora de tasks/ para nao entrar no fingerprint nem no alcance dos agentes.
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/app.db");
db.exec(`
  CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS categorias (id INTEGER PRIMARY KEY, eventoId INTEGER NOT NULL, nome TEXT NOT NULL,
    distanciaKm REAL NOT NULL, vagas INTEGER NOT NULL, idadeMinima INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS lotes (id INTEGER PRIMARY KEY, eventoId INTEGER NOT NULL, nome TEXT NOT NULL,
    preco REAL NOT NULL, inicio TEXT NOT NULL, fim TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS atletas (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL, dataNascimento TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS inscricoes (id INTEGER PRIMARY KEY, atletaId INTEGER NOT NULL, categoriaId INTEGER NOT NULL,
    status TEXT NOT NULL, loteId INTEGER NOT NULL, preco REAL NOT NULL, ordemFila INTEGER,
    checkin INTEGER NOT NULL DEFAULT 0, tempoSegundos INTEGER);
`);

const app = express();
app.use(express.json());

const erro = (res, status, msg) => res.status(status).json({ error: msg });
const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const instanteOk = (s) => typeof s === "string" && !Number.isNaN(Date.parse(s));
const texto = (s) => typeof s === "string" && s.trim().length > 0;
const um = (sql, ...p) => db.prepare(sql).get(...p);
const todos = (sql, ...p) => db.prepare(sql).all(...p);

function inscricao(id) {
  const i = um("SELECT * FROM inscricoes WHERE id = ?", id);
  if (!i) return null;
  let posicaoEspera = null;
  if (i.status === "espera") {
    posicaoEspera = um("SELECT COUNT(*) AS n FROM inscricoes WHERE categoriaId = ? AND status = 'espera' AND ordemFila <= ?",
      i.categoriaId, i.ordemFila).n;
  }
  return { id: i.id, atletaId: i.atletaId, categoriaId: i.categoriaId, status: i.status, loteId: i.loteId, preco: i.preco,
    posicaoEspera, checkin: i.checkin === 1, tempoSegundos: i.tempoSegundos ?? null };
}

function idade(nascimento, naData) {
  const [an, mn, dn] = nascimento.split("-").map(Number);
  const [ae, me, de] = naData.split("-").map(Number);
  let anos = ae - an;
  if (me < mn || (me === mn && de < dn)) anos -= 1;
  return anos;
}

app.post("/api/eventos", (req, res) => {
  const { nome, data } = req.body ?? {};
  if (!texto(nome) || !dataOk(data)) return erro(res, 400, "nome e data (AAAA-MM-DD) sao obrigatorios");
  const r = db.prepare("INSERT INTO eventos (nome, data) VALUES (?, ?)").run(nome, data);
  res.status(201).json({ id: Number(r.lastInsertRowid), nome, data });
});

app.get("/api/eventos", (_req, res) => res.json(todos("SELECT * FROM eventos ORDER BY id")));

app.post("/api/eventos/:id/categorias", (req, res) => {
  const ev = um("SELECT * FROM eventos WHERE id = ?", Number(req.params.id));
  if (!ev) return erro(res, 404, "evento nao encontrado");
  const { nome, distanciaKm, vagas, idadeMinima } = req.body ?? {};
  if (!texto(nome) || !(distanciaKm > 0) || !Number.isInteger(vagas) || vagas < 1 ||
    !Number.isInteger(idadeMinima) || idadeMinima < 0) return erro(res, 400, "categoria invalida");
  const r = db.prepare("INSERT INTO categorias (eventoId, nome, distanciaKm, vagas, idadeMinima) VALUES (?, ?, ?, ?, ?)")
    .run(ev.id, nome, distanciaKm, vagas, idadeMinima);
  res.status(201).json({ id: Number(r.lastInsertRowid), eventoId: ev.id, nome, distanciaKm, vagas, idadeMinima });
});

app.get("/api/eventos/:id/categorias", (req, res) => {
  const ev = um("SELECT * FROM eventos WHERE id = ?", Number(req.params.id));
  if (!ev) return erro(res, 404, "evento nao encontrado");
  res.json(todos(`SELECT c.*,
      (SELECT COUNT(*) FROM inscricoes i WHERE i.categoriaId = c.id AND i.status = 'confirmada') AS confirmadas,
      (SELECT COUNT(*) FROM inscricoes i WHERE i.categoriaId = c.id AND i.status = 'espera') AS emEspera
    FROM categorias c WHERE c.eventoId = ? ORDER BY c.id`, ev.id));
});

app.post("/api/eventos/:id/lotes", (req, res) => {
  const ev = um("SELECT * FROM eventos WHERE id = ?", Number(req.params.id));
  if (!ev) return erro(res, 404, "evento nao encontrado");
  const { nome, preco, inicio, fim } = req.body ?? {};
  if (!texto(nome) || typeof preco !== "number" || preco < 0 || !instanteOk(inicio) || !instanteOk(fim) ||
    Date.parse(inicio) >= Date.parse(fim)) return erro(res, 400, "lote invalido");
  const r = db.prepare("INSERT INTO lotes (eventoId, nome, preco, inicio, fim) VALUES (?, ?, ?, ?, ?)")
    .run(ev.id, nome, preco, inicio, fim);
  res.status(201).json({ id: Number(r.lastInsertRowid), eventoId: ev.id, nome, preco, inicio, fim });
});

app.post("/api/atletas", (req, res) => {
  const { nome, email, dataNascimento } = req.body ?? {};
  if (!texto(nome) || !texto(email) || !dataOk(dataNascimento)) return erro(res, 400, "atleta invalido");
  const r = db.prepare("INSERT INTO atletas (nome, email, dataNascimento) VALUES (?, ?, ?)").run(nome, email, dataNascimento);
  res.status(201).json({ id: Number(r.lastInsertRowid), nome, email, dataNascimento });
});

app.post("/api/inscricoes", (req, res) => {
  const { atletaId, categoriaId, abertoEm } = req.body ?? {};
  if (abertoEm !== undefined && !instanteOk(abertoEm)) return erro(res, 400, "abertoEm invalido");
  const atleta = um("SELECT * FROM atletas WHERE id = ?", atletaId);
  if (!atleta) return erro(res, 404, "atleta nao encontrado");
  const cat = um("SELECT * FROM categorias WHERE id = ?", categoriaId);
  if (!cat) return erro(res, 404, "categoria nao encontrada");
  const ev = um("SELECT * FROM eventos WHERE id = ?", cat.eventoId);
  const instante = Date.parse(abertoEm ?? new Date().toISOString());
  const lote = todos("SELECT * FROM lotes WHERE eventoId = ? ORDER BY id", ev.id)
    .find((l) => Date.parse(l.inicio) <= instante && instante < Date.parse(l.fim));
  if (!lote) return erro(res, 400, "inscricoes fechadas: nenhum lote vigente");
  if (idade(atleta.dataNascimento, ev.data) < cat.idadeMinima) return erro(res, 400, "idade abaixo da minima da categoria");
  if (um("SELECT id FROM inscricoes WHERE atletaId = ? AND categoriaId = ? AND status <> 'cancelada'", atleta.id, cat.id))
    return erro(res, 400, "atleta ja inscrito nesta categoria");
  const confirmadas = um("SELECT COUNT(*) AS n FROM inscricoes WHERE categoriaId = ? AND status = 'confirmada'", cat.id).n;
  const status = confirmadas < cat.vagas ? "confirmada" : "espera";
  const ordemFila = status === "espera"
    ? (um("SELECT COALESCE(MAX(ordemFila), 0) AS m FROM inscricoes WHERE categoriaId = ?", cat.id).m + 1) : null;
  const r = db.prepare("INSERT INTO inscricoes (atletaId, categoriaId, status, loteId, preco, ordemFila) VALUES (?, ?, ?, ?, ?, ?)")
    .run(atleta.id, cat.id, status, lote.id, lote.preco, ordemFila);
  res.status(201).json(inscricao(Number(r.lastInsertRowid)));
});

app.get("/api/inscricoes/:id", (req, res) => {
  const i = inscricao(Number(req.params.id));
  return i ? res.json(i) : erro(res, 404, "inscricao nao encontrada");
});

app.post("/api/inscricoes/:id/cancelamento", (req, res) => {
  const i = um("SELECT * FROM inscricoes WHERE id = ?", Number(req.params.id));
  if (!i) return erro(res, 404, "inscricao nao encontrada");
  if (i.status === "cancelada") return erro(res, 400, "inscricao ja cancelada");
  if (i.checkin === 1) return erro(res, 400, "inscricao com check-in nao pode ser cancelada");
  db.prepare("UPDATE inscricoes SET status = 'cancelada', ordemFila = NULL WHERE id = ?").run(i.id);
  let promovidaId = null;
  if (i.status === "confirmada") {
    const prox = um("SELECT id FROM inscricoes WHERE categoriaId = ? AND status = 'espera' ORDER BY ordemFila LIMIT 1", i.categoriaId);
    if (prox) {
      db.prepare("UPDATE inscricoes SET status = 'confirmada', ordemFila = NULL WHERE id = ?").run(prox.id);
      promovidaId = prox.id;
    }
  }
  res.json({ id: i.id, status: "cancelada", promovidaId });
});

app.get("/api/categorias/:id/espera", (req, res) => {
  const cat = um("SELECT * FROM categorias WHERE id = ?", Number(req.params.id));
  if (!cat) return erro(res, 404, "categoria nao encontrada");
  const fila = todos("SELECT id, atletaId FROM inscricoes WHERE categoriaId = ? AND status = 'espera' ORDER BY ordemFila", cat.id);
  res.json(fila.map((f, n) => ({ id: f.id, atletaId: f.atletaId, posicaoEspera: n + 1 })));
});

app.post("/api/inscricoes/:id/checkin", (req, res) => {
  const i = um("SELECT * FROM inscricoes WHERE id = ?", Number(req.params.id));
  if (!i) return erro(res, 404, "inscricao nao encontrada");
  if (i.status !== "confirmada") return erro(res, 400, "so inscricao confirmada faz check-in");
  if (i.checkin === 1) return erro(res, 400, "check-in ja realizado");
  db.prepare("UPDATE inscricoes SET checkin = 1 WHERE id = ?").run(i.id);
  res.json(inscricao(i.id));
});

app.post("/api/inscricoes/:id/resultado", (req, res) => {
  const i = um("SELECT * FROM inscricoes WHERE id = ?", Number(req.params.id));
  if (!i) return erro(res, 404, "inscricao nao encontrada");
  const { tempoSegundos } = req.body ?? {};
  if (!Number.isInteger(tempoSegundos) || tempoSegundos < 1) return erro(res, 400, "tempoSegundos invalido");
  if (i.checkin !== 1) return erro(res, 400, "resultado exige check-in");
  db.prepare("UPDATE inscricoes SET tempoSegundos = ? WHERE id = ?").run(tempoSegundos, i.id);
  res.json(inscricao(i.id));
});

function classifica(linhas) {
  let anterior = null;
  let posicao = 0;
  return linhas.map((l, n) => {
    if (l.tempoSegundos !== anterior) { posicao = n + 1; anterior = l.tempoSegundos; }
    return { posicao, inscricaoId: l.id, atletaId: l.atletaId, categoriaId: l.categoriaId, tempoSegundos: l.tempoSegundos };
  });
}

app.get("/api/eventos/:id/classificacao", (req, res) => {
  const ev = um("SELECT * FROM eventos WHERE id = ?", Number(req.params.id));
  if (!ev) return erro(res, 404, "evento nao encontrado");
  res.json(classifica(todos(`SELECT i.* FROM inscricoes i JOIN categorias c ON c.id = i.categoriaId
    WHERE c.eventoId = ? AND i.tempoSegundos IS NOT NULL ORDER BY i.tempoSegundos, i.id`, ev.id)));
});

app.get("/api/categorias/:id/classificacao", (req, res) => {
  const cat = um("SELECT * FROM categorias WHERE id = ?", Number(req.params.id));
  if (!cat) return erro(res, 404, "categoria nao encontrada");
  res.json(classifica(todos("SELECT * FROM inscricoes WHERE categoriaId = ? AND tempoSegundos IS NOT NULL ORDER BY tempoSegundos, id", cat.id)));
});

app.get("/", (_req, res) => res.type("html").send("<h1>Inscricoes</h1><p>Implementacao de referencia, sem interface.</p>"));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`ouvindo em ${port}`));
