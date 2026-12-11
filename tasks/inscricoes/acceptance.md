# Critérios de aceite: `inscricoes`

Escritos antes da execução. Cada critério é binário e verificado por um teste da suíte externa,
que se comunica apenas pelo contrato HTTP. Nenhum critério depende de inspeção de código.

| ID | Critério | Como é verificado |
| --- | --- | --- |
| INS-01 | O servidor sobe com `npm start`, a partir de banco vazio, e responde `GET /api/eventos` com `200` e lista vazia | Sobe o processo, aguarda porta, uma requisição |
| INS-02 | `POST /api/eventos` cria evento e devolve `201` com `id` gerado; o evento aparece em `GET /api/eventos` | Cria, lista e confere |
| INS-03 | `POST /api/eventos` sem `nome` responde `400` e não cria registro | Envia corpo incompleto, confere status e lista |
| INS-04 | `POST /api/eventos/:id/categorias` cria categoria com `201`; `GET /api/eventos/:id/categorias` lista a categoria com `confirmadas = 0` e `emEspera = 0` | Cria, lista e confere |
| INS-05 | `POST /api/eventos/:id/categorias` em evento inexistente responde `404` | Usa um `id` que não existe |
| INS-06 | `POST /api/eventos/:id/lotes` e `POST /api/atletas` criam registros com `201` e `id` gerado | Cria um de cada e confere os corpos |
| INS-07 | Inscrição feita dentro do período de um lote responde `201` com `status = "confirmada"`, `loteId` e `preco` desse lote, `posicaoEspera = null` e `checkin = false` | Dois lotes consecutivos, `abertoEm` no primeiro |
| INS-08 | Inscrição com `abertoEm` no segundo lote grava o `loteId` e o `preco` do segundo lote, inclusive com `abertoEm` exatamente no `inicio` dele | `abertoEm` igual ao `fim` do primeiro e `inicio` do segundo |
| INS-09 | Inscrição com `abertoEm` fora de qualquer lote responde `400` | `abertoEm` antes do primeiro lote |
| INS-10 | Atleta com idade abaixo da `idadeMinima` na data do evento é recusado com `400` | Atleta que completa a idade um dia depois do evento |
| INS-11 | Atleta que completa a `idadeMinima` no próprio dia do evento é aceito | Nascimento no mesmo dia e mês do evento |
| INS-12 | Segunda inscrição não cancelada do mesmo atleta na mesma categoria responde `400` | Inscreve duas vezes |
| INS-13 | O mesmo atleta consegue se inscrever em outra categoria do mesmo evento | Inscreve em duas categorias |
| INS-14 | Com a categoria lotada, novas inscrições respondem `201` com `status = "espera"` e `posicaoEspera` 1 e 2, na ordem de chegada | Categoria com 2 vagas, quatro inscrições |
| INS-15 | `GET /api/categorias/:id/espera` lista a fila na ordem, e `GET /api/eventos/:id/categorias` mostra `confirmadas` e `emEspera` corretos | Confere as duas rotas no mesmo estado do INS-14 |
| INS-16 | Cancelar uma confirmada responde `200` com `status = "cancelada"` e `promovidaId` igual à primeira da fila, que passa a `"confirmada"`; a segunda da fila passa a `posicaoEspera = 1` | Cancela no estado do INS-14 e consulta as inscrições |
| INS-17 | Promoção em cadeia: cancelar a inscrição promovida promove a próxima da fila | Cancela a promovida do INS-16 |
| INS-18 | Cancelar uma inscrição em espera tira ela da fila e as de trás sobem uma posição | Fila de três, cancela a do meio |
| INS-19 | Cancelar uma confirmada com a fila vazia responde `promovidaId = null` e libera a vaga: a próxima inscrição sai `"confirmada"` | Categoria com 1 vaga, cancela, inscreve outro atleta |
| INS-20 | Cancelar uma inscrição já cancelada responde `400` | Cancela duas vezes |
| INS-21 | Um atleta com inscrição cancelada consegue se inscrever de novo na mesma categoria | Cancela e inscreve de novo |
| INS-22 | Check-in de inscrição confirmada responde `200` com `checkin = true`; check-in repetido responde `400` | Faz check-in duas vezes |
| INS-23 | Check-in de inscrição em espera responde `400` | Usa uma inscrição da fila |
| INS-24 | Resultado sem check-in responde `400`; com check-in responde `200` e grava `tempoSegundos` | Lança resultado antes e depois do check-in |
| INS-25 | A classificação geral do evento junta as categorias em ordem crescente de tempo, só com quem tem resultado; a da categoria tem posições próprias, a partir de 1 | Duas categorias com resultados intercalados e um atleta sem resultado |
| INS-26 | Tempos empatados recebem a mesma `posicao` e a seguinte pula (1, 2, 2, 4) | Cinco resultados com empate no terceiro lugar, esperando 1, 2, 3, 3, 5 |

**Corretude da tarefa** = critérios aprovados dividido por 26.

## Avaliado pelo juiz, não pela suíte

- A página em `/` permite cadastrar evento, categoria, lote e atleta, inscrever e cancelar,
  ver a lista de espera, fazer check-in, lançar resultado e ver a classificação
- O código está organizado de forma coerente com o `plan.md` produzido na execução

## Nota de operação

INS-07 a INS-09 exigem inscrições em instantes controlados. A suíte cria esse estado enviando
`abertoEm` pela brecha de verificação declarada no enunciado, nunca escrevendo no banco
diretamente. A idade (INS-10 e INS-11) depende só da `data` do evento e da `dataNascimento`, sem
relógio. O mecanismo é idêntico nas duas políticas.
