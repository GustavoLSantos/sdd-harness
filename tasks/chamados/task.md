# Tarefa: fila de chamados de suporte

**Slug**: `chamados` · **Classe**: aplicação web de baixa a média complexidade

## Objetivo

Construir uma aplicação web para registrar chamados de suporte técnico, calcular o prazo de
atendimento conforme a prioridade e manter uma fila ordenada por urgência.

## Stack obrigatória

Idêntica à da outra tarefa, para que a tecnologia não seja fonte de variação:

- Node.js 24, JavaScript ou TypeScript
- Servidor HTTP com Express
- Persistência em SQLite, via o módulo nativo `node:sqlite`, em arquivo `data/app.db`
- Interface web mínima servida pelo próprio Express, sem framework de frontend
- Nenhuma dependência além de `express`, que já está instalado no repositório em versão fixa
- Proibido instalar qualquer pacote: `npm install` de dependência nova não é permitido
- Servidor sobe com `npm start` na porta definida pela variável `PORT`, com 3000 como padrão

## Contrato HTTP obrigatório

As rotas abaixo são requisito, porque a suíte de avaliação externa se comunica com a aplicação
por elas. Modelagem interna, organização de módulos, tratamento de erro e interface ficam a
critério dos agentes.

Respostas em JSON. Erro de validação responde `400` com `{ "error": "<mensagem>" }`.

| Método e rota | Corpo | Resposta de sucesso |
| --- | --- | --- |
| `POST /api/chamados` | `{ titulo, descricao, prioridade, solicitante, abertoEm? }` | `201` com `{ id, titulo, prioridade, status, abertoEm, prazoEm }` |
| `GET /api/chamados` | | `200` com a fila ordenada |
| `GET /api/chamados/:id` | | `200` com o chamado |
| `POST /api/chamados/:id/atribuir` | `{ responsavel }` | `200` com `{ id, status: "em_andamento", responsavel }` |
| `POST /api/chamados/:id/resolver` | `{ resolucao }` | `200` com `{ id, status: "resolvido", resolucao, resolvidoEm, dentroDoPrazo }` |
| `GET /api/chamados/vencidos` | | `200` com chamados não resolvidos cujo prazo passou |
| `GET /api/metricas` | | `200` com `{ abertos, emAndamento, resolvidos, vencidos }` |

Datas em ISO 8601, UTC. `prioridade` aceita apenas `baixa`, `media`, `alta`.
`status` assume `aberto`, `em_andamento` ou `resolvido`.

**Brecha de verificação**: o corpo de `POST /api/chamados` aceita o campo opcional `abertoEm`,
em ISO 8601, inclusive no passado. Quando preenchido, ele é usado como data de abertura e
`prazoEm` é calculado a partir dele. Esse campo existe para que a verificação de prazo e de SLA
seja determinística, sem esperar as horas passarem. Quando não vem, a abertura é o instante da
requisição.

## Regras de negócio

1. O prazo de atendimento é calculado a partir da abertura, conforme a prioridade:
   `alta` em 4 horas, `media` em 24 horas, `baixa` em 72 horas.
2. Um chamado nasce com status `aberto`.
3. Só um chamado `aberto` pode ser atribuído. Atribuir um chamado já `resolvido` é recusado.
4. Só um chamado `aberto` ou `em_andamento` pode ser resolvido, e a resolução exige o campo
   `resolucao` não vazio.
5. `dentroDoPrazo` indica se a resolução ocorreu antes de `prazoEm`.
6. `GET /api/chamados` ordena por prioridade, de `alta` para `baixa`, e, dentro da mesma
   prioridade, do mais antigo para o mais recente.
7. Prioridade fora do conjunto permitido é recusada.

## Interface web

Uma página única, servida em `/`, que mostre a fila ordenada, permita abrir chamado, atribuir
responsável e resolver, e destaque os chamados vencidos. Avaliada por inspeção humana e pelo
juiz, não pela suíte automatizada.

## Fora de escopo

Autenticação, autorização, notificação, anexo, comentário em chamado, histórico de alteração,
paginação, deploy, Docker, testes escritos pelos próprios agentes como medida de aceite.

## Definição de pronto

Servidor sobe com `npm start`, o contrato HTTP responde como especificado, as sete regras de
negócio valem, a página inicial opera as três ações, e a aplicação parte de banco vazio sem
intervenção manual.
