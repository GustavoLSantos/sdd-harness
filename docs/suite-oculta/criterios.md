# Suíte oculta: critérios não divulgados

> Passo 1 da avaliação complementar. Escrito **antes** de qualquer suíte oculta
> rodar sobre qualquer execução. Fica em `sdd-harness/docs/suite-oculta/`, fora de `tasks/`: não
> altera o fingerprint de nenhum experimento e nunca foi visto pelos agentes.
>
> **Status: aprovado.** O autor delegou as quatro decisões pendentes, que estão
> registradas no fim deste arquivo.

## Por que existe

A suíte externa de cada tarefa verifica exatamente os critérios do `acceptance.md`, e esse
arquivo é entrada das fases Specify e QA. A corretude de 100% mede, portanto, conformidade com
critérios conhecidos. Esta suíte mede a aderência ao **enunciado** (`task.md`) em pontos que o
`acceptance.md` não cobre.

## Regras de construção

1. **Todo critério sai do `task.md`.** Cada um cita a regra ou o trecho do enunciado de que
   deriva. Nada de requisito novo.
2. **Onde o enunciado é omisso, o critério é tolerante.** Exemplo: o contrato de `biblioteca` e
   `chamados` não define `404`, então recurso inexistente aceita qualquer `4xx`. Em `inscricoes`,
   que define `404`, exige `404`.
3. **Sem sobreposição** com os critérios divulgados.
4. **Mesmo mecanismo de verificação**: só contrato HTTP, banco apagado antes de subir, brechas
   de verificação declaradas no enunciado, nunca escrita direta no banco.
5. **Validação antes de rodar**: 100% na implementação de referência de cada tarefa e todos os
   mutantes mortos, como no B20.2.

## Categorias

| Código | Categoria | Peso na análise |
| --- | --- | --- |
| **R** | Regra explícita do enunciado sem critério divulgado | medida principal |
| **B** | Caso de borda de uma regra explícita | medida principal |
| **V** | Validação de entrada e robustez do contrato | secundária |
| **P** | Persistência depois de reiniciar o servidor | secundária |

**Corretude oculta** = aprovados em R e B dividido pelo total de R e B. V e P são reportados à
parte, porque dependem mais de interpretação.

## Hipóteses, registradas antes de rodar

- **H5**: ao menos uma execução fica abaixo de 100% de corretude oculta.
- **H6**: a corretude oculta difere entre as políticas. Direção não afirmada: a H2 prevê pior em
  `full_history`, e a perda de nuance na fronteira preveria pior em `artifact_boundary`.
- **H0**: 100% em todas as execuções, ou nenhuma diferença entre as políticas.

Unidade de análise: as 18 execuções válidas (12 do experimento 1 e 6 do experimento 2). Teste:
Mann-Whitney exato e δ de Cliff por experimento, mais a lista de critérios reprovados por
execução, que é o que mostra **onde** está o erro.

---

## `biblioteca` (12 critérios)

| ID | Cat. | Critério | Fonte no enunciado |
| --- | --- | --- | --- |
| OC-BIB-01 | R | Depois de devolvido, o mesmo livro pode ser emprestado de novo (`201`) | Regra 2: só empréstimo **ativo** bloqueia |
| OC-BIB-02 | R | Leitor com 3 ativos devolve um e consegue um novo empréstimo | Regra 1: o limite conta só ativos |
| OC-BIB-03 | R | O limite é por leitor: com o leitor A em 3 ativos, o leitor B consegue emprestar | Regra 1 |
| OC-BIB-04 | R | Empréstimo vencido e já devolvido **não** aparece em `/atrasados` | Regra 3: atraso exige `devolvido = false` |
| OC-BIB-05 | R | Com `diasPrazo` e `dataPrevista` no corpo, a resposta traz a `dataPrevista` enviada | Brecha: `dataPrevista` prevalece sobre `diasPrazo` |
| OC-BIB-06 | V | `GET /api/leitores/:id/emprestimos` continua listando o empréstimo depois de devolvido | Contrato: "lista de empréstimos do leitor", sem filtro de ativos |
| OC-BIB-07 | B | Devolução com `dataPrevista` 1 minuto no futuro responde `emAtraso = false` | Regra 4 |
| OC-BIB-08 | V | `diasPrazo` igual a `0`, `-3`, `2.5` ou `"7"` responde `400` e não cria | Contrato: `diasPrazo` é inteiro positivo |
| OC-BIB-09 | V | Empréstimo com livro ou leitor inexistente responde `4xx` e não cria | Contrato: erro de validação; `404` não definido, então tolerante |
| OC-BIB-10 | V | Devolução de empréstimo inexistente responde `4xx` | Idem |
| OC-BIB-11 | V | Corpo JSON malformado responde `400` com corpo JSON contendo `error` | Contrato: respostas em JSON, erro com `{ error }` |
| OC-BIB-12 | P | Livro, leitor e empréstimo criados continuam lá depois de reiniciar o servidor sem apagar o banco | Stack: persistência em `data/app.db` |

## `chamados` (12 critérios)

| ID | Cat. | Critério | Fonte no enunciado |
| --- | --- | --- | --- |
| OC-CHA-01 | R | Resolução depois do prazo responde `dentroDoPrazo = false` | Regra 5; o divulgado só testa o caso `true` |
| OC-CHA-02 | R | Atribuir chamado já `em_andamento` responde `400` | Regra 3: só `aberto` pode ser atribuído; o divulgado só testa `resolvido` |
| OC-CHA-03 | R | Resolver chamado `em_andamento` responde `200` | Regra 4 |
| OC-CHA-04 | R | Chamado vencido e resolvido **não** aparece em `/vencidos` | Contrato: "não resolvidos cujo prazo passou" |
| OC-CHA-05 | R | Chamado vencido e `em_andamento` aparece em `/vencidos` | Idem |
| OC-CHA-06 | R | Com `abertoEm` no passado, a resposta devolve o `abertoEm` enviado e `prazoEm` calculado a partir dele | Brecha de verificação |
| OC-CHA-07 | R | `GET /api/metricas` não conta como vencido um chamado resolvido fora do prazo, e conta um `em_andamento` vencido | Regras 4 e 5 com a definição de vencido |
| OC-CHA-08 | B | Na mesma prioridade, um chamado com `abertoEm` mais antigo, criado por último, vem antes na fila | Regra 6 usa a data de abertura, não a ordem de criação |
| OC-CHA-09 | V | Prioridade `"Alta"` ou `"urgente"` responde `400` | Regra 7 |
| OC-CHA-10 | V | `GET /api/chamados/:id` de chamado inexistente responde `4xx` | `404` não definido, tolerante |
| OC-CHA-11 | V | Corpo JSON malformado responde `400` com corpo JSON contendo `error` | Contrato |
| OC-CHA-12 | P | Chamados e seus status sobrevivem ao reinício do servidor | Stack |

## `inscricoes` (14 critérios)

| ID | Cat. | Critério | Fonte no enunciado |
| --- | --- | --- | --- |
| OC-INS-01 | R | Cancelar inscrição com check-in feito responde `400` | Regra 5; declarada sem critério divulgado |
| OC-INS-02 | R | A inscrição promovida da fila mantém o `loteId` e o `preco` do momento em que entrou na fila | Regra 4: a inscrição em espera grava lote e preço do seu instante |
| OC-INS-03 | R | Com 2 vagas, 2 confirmadas e 2 na fila, cancelar as duas confirmadas promove as duas da fila, em ordem | Regra 5 |
| OC-INS-04 | R | Reinscrição depois de cancelar, com a categoria lotada, entra no **fim** da fila | Regras 3 e 4 |
| OC-INS-05 | R | Lote de outro evento não vale: categoria de evento sem lote vigente recusa inscrição mesmo com lote vigente em outro evento | Regra 1: "lote do evento" |
| OC-INS-06 | R | Cancelar inscrição em espera reduz `emEspera`, e cancelar confirmada sem fila reduz `confirmadas` | Contrato de `GET /categorias` mais regra 5 |
| OC-INS-07 | B | `abertoEm` 1 ms antes do `fim` do lote 1 ainda cai no lote 1 | Regra 1: `inicio <= abertoEm < fim` |
| OC-INS-08 | B | `abertoEm` exatamente no `fim` do último lote responde `400` | Regra 1: `fim` exclusivo |
| OC-INS-09 | B | A classificação da categoria não inclui atletas de outra categoria do mesmo evento | Regra 8 |
| OC-INS-10 | V | Atleta ou categoria inexistente na inscrição responde `404` | Contrato define `404` |
| OC-INS-11 | V | `GET /api/inscricoes/:id` inexistente responde `404` | Idem |
| OC-INS-12 | V | `tempoSegundos` igual a `0`, `-5` ou `12.5` responde `400` | Formatos: inteiro positivo |
| OC-INS-13 | V | Categoria com `vagas = 0` ou `idadeMinima = -1`, e lote com `preco = -1`, respondem `400` | Formatos |
| OC-INS-14 | P | Fila de espera e posições sobrevivem ao reinício do servidor | Stack |

**Totais**: 38 critérios, sendo 24 da medida principal (R e B) e 14 secundários (V e P).

## Decisões da revisão (delegadas pelo autor)

1. **OC-BIB-06** foi rebaixado de R para V: "lista de empréstimos do leitor" admite a leitura
   "só os ativos", então não entra na medida principal.
2. **V e P** entram no texto como medida secundária, em tabela própria, sem se misturar à
   corretude oculta principal.
3. **Idade em 29/02** continua fora, porque o enunciado não define a regra.
4. **Referências**: as do B7 não foram preservadas. `biblioteca` e `chamados` foram reescritas em
   `docs/referencias/<tarefa>/server.js` e validadas primeiro contra as suítes **divulgadas**
   (12/12 e 14/14), antes de servir de referência para a suíte oculta.

## Validação (passo 2)

| Suíte | Referência | Mutantes mortos no critério alvo |
| --- | --- | --- |
| `biblioteca.mjs` | 12/12 | 12/12 |
| `chamados.mjs` | 12/12 | 12/12 |
| `inscricoes.mjs` | 14/14 | 14/14 |

Um mutante por critério, todos acusados no critério que deveriam quebrar. Script em
`mutantes.mjs`, com caminhos da sessão de validação.
