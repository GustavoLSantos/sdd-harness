# Critérios de aceite: `chamados`

Escritos antes da execução. Cada critério é binário e verificado por um teste da suíte externa,
que se comunica apenas pelo contrato HTTP. Nenhum critério depende de inspeção de código.

| ID | Critério | Como é verificado |
| --- | --- | --- |
| CHA-01 | O servidor sobe com `npm start`, a partir de banco vazio, e responde `GET /api/chamados` com `200` e lista vazia | Sobe o processo, aguarda porta, uma requisição |
| CHA-02 | `POST /api/chamados` cria chamado com `status = "aberto"` e `id` gerado | Cria e confere o corpo |
| CHA-03 | Prioridade `alta` resulta em `prazoEm` igual a `abertoEm` mais 4 horas | Cria com prioridade alta e confere a diferença |
| CHA-04 | Prioridade `media` resulta em 24 horas e `baixa` em 72 horas | Cria um de cada e confere |
| CHA-05 | Prioridade fora de `baixa`, `media`, `alta` responde `400` e não cria registro | Envia prioridade inválida, confere status e lista |
| CHA-06 | `POST /api/chamados` sem `titulo` responde `400` | Envia corpo incompleto |
| CHA-07 | `POST /api/chamados/:id/atribuir` muda o status para `em_andamento` e grava o responsável | Cria, atribui, consulta |
| CHA-08 | `POST /api/chamados/:id/resolver` sem `resolucao`, ou com string vazia, responde `400` | Duas tentativas inválidas |
| CHA-09 | Resolver chamado responde `status = "resolvido"` com `resolvidoEm` preenchido | Cria, resolve, confere |
| CHA-10 | Atribuir ou resolver um chamado já resolvido responde `400` | Resolve e tenta as duas operações de novo |
| CHA-11 | Resolução antes do prazo responde `dentroDoPrazo = true` | Cria prioridade baixa, resolve na hora |
| CHA-12 | `GET /api/chamados` devolve a fila ordenada por prioridade e, dentro da prioridade, pela data de abertura | Cria chamados em ordem embaralhada e confere a sequência |
| CHA-13 | `GET /api/chamados/vencidos` lista apenas chamados não resolvidos com prazo vencido | Cria um com `abertoEm` antigo e prioridade alta, mais um recente |
| CHA-14 | `GET /api/metricas` devolve as quatro contagens coerentes com o estado | Monta um estado conhecido e confere os números |

**Corretude da tarefa** = critérios aprovados dividido por 14.

## Avaliado pelo juiz, não pela suíte

- A página em `/` mostra a fila ordenada e opera abertura, atribuição e resolução
- Os chamados vencidos aparecem em destaque
- O código está organizado de forma coerente com o `plan.md` produzido na execução

## Nota de operação

CHA-11 e CHA-13 dependem da passagem do tempo em relação a `prazoEm`. A suíte cria esse estado
enviando `abertoEm` no passado, pela brecha de verificação declarada no enunciado, nunca
escrevendo no banco diretamente. O mecanismo é idêntico nas duas políticas.

## Nota de comparabilidade

As duas tarefas têm número diferente de critérios, 12 e 14. A corretude é sempre reportada como
proporção, nunca como contagem absoluta, e a tarefa entra na análise como fator de blocagem.
