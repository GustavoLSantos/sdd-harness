# Critérios de aceite: `biblioteca`

Escritos antes da execução. Cada critério é binário e verificado por um teste da suíte externa,
que se comunica apenas pelo contrato HTTP. Nenhum critério depende de inspeção de código.

| ID | Critério | Como é verificado |
| --- | --- | --- |
| BIB-01 | O servidor sobe com `npm start`, a partir de banco vazio, e responde `GET /api/livros` com `200` e lista vazia | Sobe o processo, aguarda porta, uma requisição |
| BIB-02 | `POST /api/livros` cria livro e devolve `201` com `id` gerado; o livro aparece em `GET /api/livros` | Cria um livro, lista e confere |
| BIB-03 | `POST /api/livros` sem `titulo` responde `400` e não cria registro | Envia corpo incompleto, confere status e lista |
| BIB-04 | `POST /api/leitores` cria leitor e devolve `201` com `id` gerado | Cria um leitor e confere o corpo |
| BIB-05 | `POST /api/emprestimos` cria empréstimo com `devolvido = false` e `dataPrevista` igual a `dataEmprestimo` mais `diasPrazo` | Cria empréstimo sem `dataPrevista` e confere o cálculo |
| BIB-06 | A quarta tentativa de empréstimo ativo para o mesmo leitor responde `400` | Cria 3 empréstimos de livros distintos, tenta o quarto |
| BIB-07 | Emprestar um livro que já tem empréstimo ativo responde `400` | Cria empréstimo, tenta repetir com o mesmo livro |
| BIB-08 | `POST /api/emprestimos/:id/devolucao` marca `devolvido = true`, grava `dataDevolucao` e responde `emAtraso = false` quando dentro do prazo | Cria com prazo futuro, devolve, confere |
| BIB-09 | Devolver um empréstimo já devolvido responde `400` | Devolve duas vezes |
| BIB-10 | `GET /api/emprestimos/atrasados` lista o empréstimo cujo prazo já passou e não foi devolvido, e não lista os demais | Cria um empréstimo com `dataPrevista` no passado, mais um dentro do prazo |
| BIB-11 | Devolução após o prazo responde `emAtraso = true` | Cria empréstimo com `dataPrevista` no passado, devolve, confere |
| BIB-12 | `GET /api/leitores/:id/emprestimos` devolve apenas os empréstimos daquele leitor | Dois leitores com empréstimos, confere o isolamento |

**Corretude da tarefa** = critérios aprovados dividido por 12.

## Avaliado pelo juiz, não pela suíte

- A página em `/` permite cadastrar livro e leitor, registrar empréstimo e devolução
- Os empréstimos atrasados aparecem em destaque na página
- O código está organizado de forma coerente com o `plan.md` produzido na execução

## Nota de operação

BIB-10 e BIB-11 exigem empréstimo com prazo já vencido. A suíte cria esse estado enviando
`dataPrevista` no passado, pela brecha de verificação declarada no enunciado, nunca escrevendo
no banco diretamente. O mecanismo é idêntico nas duas políticas.
