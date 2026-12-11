# Tarefa: inscrições em corridas de rua

**Slug**: `inscricoes` · **Classe**: aplicação web de baixa a média complexidade

## Objetivo

Construir uma aplicação web para organizar as inscrições de um evento de corrida de rua:
cadastro de eventos, categorias de percurso e lotes de preço, inscrição de atletas com
controle de vagas e lista de espera, check-in no dia da prova e publicação da classificação
por tempo.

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

Respostas em JSON. Erro de validação ou de regra de negócio responde `400` com
`{ "error": "<mensagem>" }`. Recurso inexistente referenciado na rota ou no corpo responde
`404` com `{ "error": "<mensagem>" }`.

| Método e rota | Corpo | Resposta de sucesso |
| --- | --- | --- |
| `POST /api/eventos` | `{ nome, data }` | `201` com `{ id, nome, data }` |
| `GET /api/eventos` | | `200` com lista de eventos |
| `POST /api/eventos/:id/categorias` | `{ nome, distanciaKm, vagas, idadeMinima }` | `201` com `{ id, eventoId, nome, distanciaKm, vagas, idadeMinima }` |
| `GET /api/eventos/:id/categorias` | | `200` com lista de categorias, cada uma com os campos acima mais `confirmadas` e `emEspera` |
| `POST /api/eventos/:id/lotes` | `{ nome, preco, inicio, fim }` | `201` com `{ id, eventoId, nome, preco, inicio, fim }` |
| `POST /api/atletas` | `{ nome, email, dataNascimento }` | `201` com `{ id, nome, email, dataNascimento }` |
| `POST /api/inscricoes` | `{ atletaId, categoriaId, abertoEm? }` | `201` com a inscrição |
| `GET /api/inscricoes/:id` | | `200` com a inscrição |
| `POST /api/inscricoes/:id/cancelamento` | | `200` com `{ id, status: "cancelada", promovidaId }` |
| `GET /api/categorias/:id/espera` | | `200` com a lista de espera da categoria, na ordem da fila |
| `POST /api/inscricoes/:id/checkin` | | `200` com a inscrição |
| `POST /api/inscricoes/:id/resultado` | `{ tempoSegundos }` | `200` com a inscrição |
| `GET /api/eventos/:id/classificacao` | | `200` com a classificação geral do evento |
| `GET /api/categorias/:id/classificacao` | | `200` com a classificação da categoria |

**Formatos**:

- `data` do evento e `dataNascimento` do atleta: data de calendário `AAAA-MM-DD`.
- `inicio`, `fim` e `abertoEm`: instante em ISO 8601, UTC.
- `distanciaKm` é número positivo; `vagas` é inteiro positivo; `idadeMinima` é inteiro maior
  ou igual a zero; `preco` é número maior ou igual a zero; `tempoSegundos` é inteiro positivo.
- **Inscrição**: `{ id, atletaId, categoriaId, status, loteId, preco, posicaoEspera, checkin, tempoSegundos }`,
  em que `status` é `"confirmada"`, `"espera"` ou `"cancelada"`; `posicaoEspera` é inteiro a
  partir de 1 quando `status` é `"espera"` e `null` nos demais casos; `checkin` é booleano;
  `tempoSegundos` é `null` até o resultado ser registrado.
- **Item da lista de espera**: `{ id, atletaId, posicaoEspera }`, sendo `id` o da inscrição.
- **Item de classificação**: `{ posicao, inscricaoId, atletaId, categoriaId, tempoSegundos }`.
- `promovidaId` é o `id` da inscrição promovida da lista de espera, ou `null` se ninguém foi
  promovido.

**Brecha de verificação**: o corpo de `POST /api/inscricoes` aceita o campo opcional
`abertoEm`. Quando ele vem preenchido, é usado como o instante da inscrição para escolher o
lote vigente, inclusive para instantes no passado ou no futuro. Esse campo existe para que a
verificação das regras de lote seja determinística, sem depender do relógio. Quando ele não
vem, vale o instante atual.

## Regras de negócio

1. **Lote vigente**: toda inscrição pertence ao lote do evento cujo período contém o instante
   da inscrição, com `inicio <= abertoEm < fim`. A inscrição grava `loteId` e `preco` desse
   lote, e o preço não muda depois. Sem lote vigente, a inscrição é recusada.
2. **Idade mínima**: a idade do atleta é a idade completa, em anos, na `data` do evento. Quem
   faz aniversário no próprio dia do evento já conta com a idade nova. Idade abaixo de
   `idadeMinima` da categoria é recusada.
3. **Um atleta por categoria**: um atleta não pode ter duas inscrições não canceladas
   (confirmada ou em espera) na mesma categoria. Pode se inscrever em outra categoria do mesmo
   evento, e pode voltar a se inscrever numa categoria em que a inscrição anterior foi
   cancelada.
4. **Vagas e lista de espera**: a inscrição sai `"confirmada"` enquanto o número de
   confirmadas da categoria for menor que `vagas`. Depois disso, sai `"espera"`, no fim da fila,
   com `posicaoEspera` igual ao seu lugar na fila. A inscrição em espera também grava lote e
   preço do instante em que foi feita.
5. **Cancelamento**: cancelar uma inscrição confirmada promove automaticamente a primeira da
   fila da mesma categoria para `"confirmada"`, e as demais sobem uma posição. Cancelar uma
   inscrição em espera tira ela da fila, e as de trás sobem uma posição. Cancelar uma inscrição
   já cancelada, ou com check-in feito, é recusado.
6. **Check-in**: só inscrição confirmada pode fazer check-in. Check-in repetido é recusado.
7. **Resultado**: só inscrição com check-in recebe `tempoSegundos`.
8. **Classificação**: entram só inscrições com resultado, em ordem crescente de
   `tempoSegundos`. Tempos iguais recebem a mesma `posicao`, e a posição seguinte pula o
   número de empatados (1, 2, 2, 4). Entre empatados, a ordem da lista é a de `id` da
   inscrição. A classificação geral do evento junta todas as categorias; a classificação da
   categoria tem posições próprias, a partir de 1.

## Interface web

Uma página única, servida em `/`, que permita cadastrar evento, categoria, lote e atleta,
fazer e cancelar inscrição, ver a lista de espera de cada categoria, fazer check-in, lançar
resultado e ver a classificação. Avaliada por inspeção humana e pelo juiz, não pela suíte
automatizada.

## Fora de escopo

Autenticação, autorização, pagamento, envio de e-mail, upload de arquivo, paginação,
internacionalização, deploy, Docker, edição e exclusão de evento, categoria, lote ou atleta,
migração de banco além da criação inicial de tabelas, testes escritos pelos próprios agentes
como medida de aceite.

## Definição de pronto

Servidor sobe com `npm start`, o contrato HTTP responde como especificado, as oito regras de
negócio valem, a página inicial opera as ações descritas, e a aplicação parte de banco vazio
sem intervenção manual.
