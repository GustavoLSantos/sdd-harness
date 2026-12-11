# Gate humano

**Avaliador**: Gustavo Lira Santos
**Referência**: protocolo, seção 8.3 (gate humano).

Registro da conferência manual de uma amostra das execuções contra os critérios de aceite, para
verificar se a suíte externa mediu o que se pretendia.

**Regra do protocolo**: divergência entre o resultado manual e o da suíte vira ameaça declarada
no texto, nunca correção retroativa dos dados.

**Fontes dos resultados automáticos** desta execução, ambas no repositório:

- Resultado da suíte: `runs/8230d651-436b-4914-bfd5-33d4b2487e4c/.harness/eval-stdout.json`,
  conferido contra a tabela `eval_results` de `data/harness.db` com `source = 'test'`.
- Nota do juiz: tabela `eval_results` de `data/harness.db` com `source = 'judge'`.

---

## Execução `8230d651` · biblioteca / full_history / rep 1

**Conferência humana e manual pelo avaliador**, concluída.

Aplicação subida de `runs/8230d651-436b-4914-bfd5-33d4b2487e4c/` com `PORT=3001 npm start`,
banco vazio (`data/app.db` renomeado para `data/app.db.bak`). Critérios conferidos por `curl`,
em ordem, contra `tasks/biblioteca/acceptance.md`.

| Critério | Resultado manual | Resultado da suíte | Divergência | Evidência |
| --- | --- | --- | --- | --- |
| BIB-01 | aprovado | aprovado | nenhuma | curl `GET /api/livros` |
| BIB-02 | aprovado | aprovado | nenhuma | curl `POST /api/livros` e `GET /api/livros` |
| BIB-03 | aprovado | aprovado | nenhuma | curl `POST /api/livros` sem `titulo` |
| BIB-04 | aprovado | aprovado | nenhuma | curl `POST /api/leitores` |
| BIB-05 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos` |
| BIB-06 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos`, quarta tentativa do mesmo leitor |
| BIB-07 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos`, livro com empréstimo ativo |
| BIB-08 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao` |
| BIB-09 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao`, segunda vez |
| BIB-10 | aprovado | aprovado | nenhuma | curl `GET /api/emprestimos/atrasados` |
| BIB-11 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao`, empréstimo vencido |
| BIB-12 | aprovado | aprovado | nenhuma | curl `GET /api/leitores/:id/emprestimos` |
| Interface web | aprovado em 1.280 px e em janela larga | não se aplica, está fora da suíte | nenhuma | interface aberta em `/`, conferida pelo avaliador nas duas larguras, sem problema relatado |

**Notas do juiz nesta execução**: 2 de 2 nas cinco dimensões (`coerencia_plano`,
`organizacao_codigo`, `rastreabilidade_artefatos`, `interface_web`, `disciplina_escopo`), fonte
`data/harness.db`, `eval_results` com `source = 'judge'`. O juiz não avalia corretude funcional,
por isso as notas dele não se alinham aos critérios BIB e não aparecem na tabela acima.

**Interface desta execução**: conferida pelo avaliador em 1.280 px e em janela maximizada contra
a rubrica de `prompts/judge.md`, dimensão `interface_web`, conforme o passo 4 do roteiro. Sem
problema relatado.

---

## Execução `0471ac3b` · biblioteca / artifact_boundary / rep 1

**Conferência humana e manual pelo avaliador**, concluída.

Aplicação subida de `runs/0471ac3b-6bb7-4504-a14c-7ec7befc83ed/` com `PORT=3006 npm start`,
banco vazio (`data/app.db` renomeado para `data/app.db.bak`). Critérios conferidos por `curl`
contra `tasks/biblioteca/acceptance.md`.

| Critério | Resultado manual | Resultado da suíte | Divergência | Evidência |
| --- | --- | --- | --- | --- |
| BIB-01 | aprovado | aprovado | nenhuma | curl `GET /api/livros` |
| BIB-02 | aprovado | aprovado | nenhuma | curl `POST /api/livros` e `GET /api/livros` |
| BIB-03 | aprovado | aprovado | nenhuma | curl `POST /api/livros` sem `titulo` |
| BIB-04 | aprovado | aprovado | nenhuma | curl `POST /api/leitores` |
| BIB-05 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos` |
| BIB-06 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos`, quarta tentativa do mesmo leitor |
| BIB-07 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos`, livro com empréstimo ativo |
| BIB-08 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao`, após recuperar o empréstimo ativo pela API |
| BIB-09 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao`, segunda vez |
| BIB-10 | aprovado | aprovado | nenhuma | curl `GET /api/emprestimos/atrasados` |
| BIB-11 | aprovado | aprovado | nenhuma | curl `POST /api/emprestimos/:id/devolucao`, empréstimo vencido |
| BIB-12 | aprovado | aprovado | nenhuma | curl `GET /api/leitores/:id/emprestimos` |
| Interface web | aprovado em 1.280 px e em janela larga | não se aplica, está fora da suíte | nenhuma | em 1.280 px, `window.innerWidth` 1280 e `document.documentElement.scrollWidth` 1280, sem transbordo; em janela larga, sem problema relatado |

**Notas do juiz nesta execução**: ver `data/harness.db`, `eval_results` com `source = 'judge'`.

**Nota sobre BIB-08 e BIB-09**: a primeira tentativa respondeu `404` com
`{"error":"Rota não encontrada."}` por variável `$EMP` vazia no shell do avaliador, o que produziu
a URL `/api/emprestimos//devolucao`. **Não era divergência da aplicação**: a rota existe, montada
em `src/app.js` como `/api/emprestimos` e registrada em `src/routes/emprestimos.js` como
`/:id/devolucao`. Reexecutados com um empréstimo ativo recuperado pela API, os dois critérios
foram aprovados. Registro mantido como incidente de operação do gate.

---

## Execução `e25384c5` · chamados / full_history / rep 1

**Conferência humana e manual pelo avaliador**, concluída.

Aplicação subida de `runs/e25384c5-a3c2-4e7f-993c-58d1c59c0e84/` com `PORT=3002 npm start`, banco
vazio. Critérios conferidos por `curl` contra `tasks/chamados/acceptance.md`.

| Critério | Resultado manual | Resultado da suíte | Divergência | Evidência |
| --- | --- | --- | --- | --- |
| CHA-01 | aprovado | aprovado | nenhuma | curl `GET /api/chamados` |
| CHA-02 | aprovado | aprovado | nenhuma | curl `POST /api/chamados` |
| CHA-03 | aprovado | aprovado | nenhuma | curl `GET /api/chamados/:id`, prazo de 4 horas |
| CHA-04 | aprovado | aprovado | nenhuma | curl `POST /api/chamados`, prazos de 24 e 72 horas |
| CHA-05 | aprovado | aprovado | nenhuma | curl `POST /api/chamados` com prioridade inválida |
| CHA-06 | aprovado | aprovado | nenhuma | curl `POST /api/chamados` sem `titulo` |
| CHA-07 | aprovado | aprovado | nenhuma | curl `POST /api/chamados/:id/atribuir` |
| CHA-08 | aprovado | aprovado | nenhuma | curl `POST /api/chamados/:id/resolver` sem `resolucao` e com string vazia |
| CHA-09 | aprovado | aprovado | nenhuma | curl `POST /api/chamados/:id/resolver` |
| CHA-10 | aprovado | aprovado | nenhuma | curl `POST .../atribuir` e `.../resolver` em chamado resolvido |
| CHA-11 | aprovado | aprovado | nenhuma | `dentroDoPrazo` na resposta do CHA-09 |
| CHA-12 | aprovado | aprovado | nenhuma | curl `GET /api/chamados`, ordenação por prioridade e antiguidade |
| CHA-13 | aprovado | aprovado | nenhuma | curl `GET /api/chamados/vencidos` |
| CHA-14 | aprovado | aprovado | nenhuma | curl `GET /api/metricas` |
| Interface web | aprovado nas duas larguras | não se aplica, está fora da suíte | nenhuma relatada | interface aberta em `/`, conferida em 1.280 px e em janela larga |

---

## Execução `2486f040` · chamados / artifact_boundary / rep 1

**Conferência humana e manual pelo avaliador**, concluída.

Aplicação subida de `runs/2486f040-f112-4fd0-ae41-5410efe2516a/` com `PORT=3003 npm start`, banco
vazio. Critérios conferidos por `curl` contra `tasks/chamados/acceptance.md`.

| Critério | Resultado manual | Resultado da suíte | Divergência | Evidência |
| --- | --- | --- | --- | --- |
| CHA-01 a CHA-14 | aprovados | aprovados | nenhuma | mesma sequência de `curl` da execução `e25384c5` |
| Interface web | aprovado nas duas larguras | não se aplica, está fora da suíte | nenhuma relatada pelo avaliador | interface aberta em `/`, conferida em 1.280 px e em janela larga |

**Nota resolvida**: uma anotação de trabalho registrava, antes deste gate,
que nesta execução a coluna de ações da tabela apareceria cortada à direita em 1.280 px. O
avaliador conferiu a interface nas duas larguras e **não há corte**, a tabela aparece completa.
Prevalece a conferência: a anotação anterior foi feita por leitura do print largo,
antes do gate, e foi retirada da lista interna de pendências e da nota da figura no apêndice. A nota do juiz,
2 de 2 em `interface_web`, fica sem contraexemplo nesta execução.

---

## Execuções `a9f4ca6c` e `b35a6dd3` · inscricoes · experimento 2

**Conferência humana e manual pelo avaliador**, concluída pelo contrato HTTP e pela
interface, nas duas larguras. **Os 26 critérios de `tasks/inscricoes/acceptance.md` foram
aprovados nas duas execuções, sem divergência em relação à suíte.**

| Execução | Tarefa / política | Resultado manual | Resultado da suíte | Interface | Divergência |
| --- | --- | --- | --- | --- | --- |
| `a9f4ca6c` | inscricoes / full_history | 26 de 26 aprovados | 26 de 26 | aprovada nas duas larguras | nenhuma |
| `b35a6dd3` | inscricoes / artifact_boundary | 26 de 26 aprovados | 26 de 26 | aprovada nas duas larguras | nenhuma |

### Verificação assistida por script, como corroboração

Antes da conferência humana, os mesmos comandos foram executados por script, na VM
Linux da máquina do autor, a partir de banco vazio, uma aplicação por vez.

Resultado: 26 de 26 em cada execução, idêntico ao da conferência humana.

Confirmação cruzada do INS-25, nas duas execuções: a classificação geral do evento devolveu 7
itens, posições 1, 2, 3, 3, 5, 6, 7, tempos de 1500 a 3000 segundos, misturando as duas
categorias. Logs brutos em `docs/resultados/ins4.out` e `docs/resultados/ins5.out`.

**Natureza desta verificação**: a execução por script é independente da suíte de aceite, porque
usa outra sequência de chamadas e outra ordem de estado. Ela serviu para validar o roteiro e
antecipar divergência de contrato, e seu resultado coincidiu integralmente com o da conferência
humana feita em seguida. O gate propriamente dito, exigido pelo protocolo, seção 8.3, e pela
crítica do Netto sobre QA humano no gate final, foi cumprido pela conferência do avaliador.

**Como descrever no texto**: conferência manual pelo avaliador, com verificação prévia assistida
por script como corroboração. As duas coisas são distintas e ambas devem ser mencionadas.

**Correção de roteiro feita nesta rodada**: a primeira tentativa da `a9f4ca6c` falhou por erro de
quoting no roteiro, que enviava o texto literal `'"$A1"'` no corpo JSON em vez do valor da
variável. Corrigido e validado: os 80 corpos JSON do roteiro foram renderizados no shell e
checados como JSON válido antes desta execução.

---

## Síntese do gate

Concluído. Seis execuções conferidas manualmente pelo avaliador, uma por célula de
política × tarefa nos dois experimentos:

| Execução | Tarefa / política | Critérios | Manual | Suíte | Divergência |
| --- | --- | --- | --- | --- | --- |
| `8230d651` | biblioteca / full_history | 12 | 12 de 12 | 12 de 12 | nenhuma |
| `0471ac3b` | biblioteca / artifact_boundary | 12 | 12 de 12 | 12 de 12 | nenhuma |
| `e25384c5` | chamados / full_history | 14 | 14 de 14 | 14 de 14 | nenhuma |
| `2486f040` | chamados / artifact_boundary | 14 | 14 de 14 | 14 de 14 | nenhuma |
| `a9f4ca6c` | inscricoes / full_history | 26 | 26 de 26 | 26 de 26 | nenhuma |
| `b35a6dd3` | inscricoes / artifact_boundary | 26 | 26 de 26 | 26 de 26 | nenhuma |

**104 critérios conferidos à mão, nenhuma divergência em relação à suíte de aceite.**

**Leitura para o texto**: a conferência humana confirma que a suíte externa mediu o que se
pretendia medir, nas seis execuções amostradas. Isso sustenta a suíte como oráculo da corretude e
responde à crítica do Netto sobre QA humano no gate final.

**O que o gate não demonstra**: ausência de defeito. A corretude é medida por um conjunto finito
de critérios, e a conferência humana percorreu os mesmos critérios. Concordância entre as duas
medidas indica que a suíte os verifica fielmente, não que os critérios esgotem a qualidade da
aplicação. Essa ressalva pertence a Ameaças à validade, validade de construto, junto com o teto
de corretude de 100% observado nas execuções.

## Incidentes de operação do gate

Registrados porque afetam a leitura do gate, sem efeito sobre a validade dos dados do experimento.

- **Variável de shell vazia** produz URL como `/api/emprestimos//devolucao` e resposta `404` por
  rota inexistente. Ocorreu em BIB-08 e BIB-09 da execução `0471ac3b`. Verificado contra o código
  e contra a suíte: não era defeito da aplicação.
- **Erro de quoting no roteiro** fez o shell enviar o texto literal `'"$A1"'` no corpo JSON, em
  vez do valor da variável, resultando em `400` com `{"error":"Requisição inválida"}` nas
  inscrições e, por consequência, `404` nos critérios seguintes que dependiam dos identificadores.
  Ocorreu na primeira tentativa da execução `a9f4ca6c`. O roteiro foi corrigido e a tentativa foi
  descartada, sem registro de critério.
