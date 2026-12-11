# Tarefa: empréstimos de biblioteca

**Slug**: `biblioteca` · **Classe**: aplicação web de baixa a média complexidade

## Objetivo

Construir uma aplicação web para registrar o acervo de uma biblioteca pequena e controlar
empréstimos, aplicando a regra de limite de empréstimos simultâneos por leitor e sinalizando
devoluções em atraso.

## Stack obrigatória

Fixada para que a escolha de tecnologia não varie entre execuções:

- Node.js 24, JavaScript ou TypeScript
- Servidor HTTP com Express
- Persistência em SQLite, via o módulo nativo `node:sqlite`, em arquivo `data/app.db`
- Interface web mínima servida pelo próprio Express, sem framework de frontend
- Nenhuma dependência além de `express`, que já está instalado no repositório em versão fixa
- Proibido instalar qualquer pacote: `npm install` de dependência nova não é permitido
- Servidor sobe com `npm start` na porta definida pela variável `PORT`, com 3000 como padrão

## Contrato HTTP obrigatório

As rotas abaixo são requisito, não sugestão, porque a suíte de avaliação externa se comunica
com a aplicação por elas. Todo o resto (modelagem interna, organização de módulos, camadas,
tratamento de erro, interface) fica a critério dos agentes.

Respostas em JSON. Erro de validação responde `400` com `{ "error": "<mensagem>" }`.

| Método e rota | Corpo | Resposta de sucesso |
| --- | --- | --- |
| `POST /api/livros` | `{ titulo, autor, isbn }` | `201` com `{ id, titulo, autor, isbn }` |
| `GET /api/livros` | | `200` com lista de livros |
| `POST /api/leitores` | `{ nome, email }` | `201` com `{ id, nome, email }` |
| `POST /api/emprestimos` | `{ livroId, leitorId, diasPrazo, dataPrevista? }` | `201` com `{ id, livroId, leitorId, dataEmprestimo, dataPrevista, devolvido }` |
| `POST /api/emprestimos/:id/devolucao` | | `200` com `{ id, devolvido: true, dataDevolucao, emAtraso }` |
| `GET /api/leitores/:id/emprestimos` | | `200` com lista de empréstimos do leitor |
| `GET /api/emprestimos/atrasados` | | `200` com lista de empréstimos vencidos e não devolvidos |

Datas em ISO 8601, UTC. `diasPrazo` é inteiro positivo.

**Brecha de verificação**: o corpo de `POST /api/emprestimos` aceita o campo opcional
`dataPrevista`, em ISO 8601. Quando ele vem preenchido, prevalece sobre o cálculo por
`diasPrazo`, inclusive para datas no passado. Esse campo existe para que a verificação das
regras de prazo seja determinística, sem esperar o tempo passar. Quando ele não vem,
`dataPrevista` é calculada a partir de `diasPrazo`, como de hábito.

## Regras de negócio

1. Um leitor não pode ter mais de **3 empréstimos ativos** ao mesmo tempo. Empréstimo ativo é
   aquele com `devolvido = false`. A quarta tentativa é recusada.
2. Um livro com empréstimo ativo não pode ser emprestado de novo.
3. Um empréstimo está em atraso quando `dataPrevista` já passou e `devolvido = false`.
4. Na devolução, `emAtraso` indica se a devolução ocorreu depois de `dataPrevista`.
5. Devolver um empréstimo já devolvido é recusado.

## Interface web

Uma página única, servida em `/`, que liste o acervo, permita cadastrar livro e leitor,
registrar empréstimo e devolução, e mostre os empréstimos atrasados em destaque. Avaliada por
inspeção humana e pelo juiz, não pela suíte automatizada.

## Fora de escopo

Autenticação, autorização, multiusuário, upload de arquivo, paginação, internacionalização,
deploy, Docker, migração de banco além da criação inicial de tabelas, testes escritos pelos
próprios agentes como medida de aceite.

## Definição de pronto

Servidor sobe com `npm start`, o contrato HTTP responde como especificado, as cinco regras de
negócio valem, a página inicial opera as quatro ações, e a aplicação parte de banco vazio sem
intervenção manual.
