# sdd-harness

Aparato experimental da dissertação: mede o efeito da política de transferência de contexto
entre fases do Spec Driven Development executado por agentes LLM.

Protocolo em `docs/PROTOCOLO.md`. Decisões de construção e calibração, com a evidência de cada uma, em
`docs/DIARIO-DE-BORDO.md`.

## Requisitos

- Node 24 ou superior. O harness não tem dependência npm: usa `node:sqlite` nativo e remoção
  nativa de tipos. O `express` instalado no template é dependência das aplicações geradas, não do harness.
- CLI `claude` instalada e autenticada pela assinatura, disponível no PATH
- `git` no PATH

## Preparação, uma vez só

```bash
git init && git add -A && git commit -m "harness inicial"
cd templates/workspace && npm install && cd ../..
```

O `npm install` dentro do template congela o `express` em `node_modules/`, que é copiado para
toda execução. Nenhuma run baixa pacote: a dependência é byte a byte a mesma nas 12 execuções, e
o experimento deixa de depender da rede e do registro do npm.

## Uso

```bash
node src/cli.ts init          # valida config, prompts, tarefas, CLI e cria o banco
node src/cli.ts run --task biblioteca --policy artifact_boundary --rep 1
node src/cli.ts matrix --dry-run   # mostra a ordem aleatorizada das células pendentes
node src/cli.ts matrix --limit 2   # executa as próximas 2 células, em série
node src/cli.ts status
node src/cli.ts clean              # marca como abortada toda execucao presa em 'running'
```

## Estrutura

```
config/experiment.json    matriz, modelo, limites. Campo ausente é erro.
config/pricing.json       preço por milhão de tokens, para recalcular o custo
prompts/                  os seis prompts congelados, com hash registrado
tasks/<slug>/             enunciado e critérios de aceite
templates/workspace/      estado inicial de toda execução (_claude/ vira .claude/ na cópia)
src/                      código do harness
runs/<run_id>/            workspace isolado, manifesto, transcripts em .harness/
data/harness.db           telemetria
```

## Primeira coisa a validar

O parser do `stream-json` em `src/claude.ts` foi escrito contra a documentação, não contra a
saída real da sua versão da CLI. Rode uma fase, abra o `.jsonl` gerado em
`runs/<id>/.harness/` e confira se os campos de `usage` e de custo estão sendo lidos. Divergência
aparece na tabela `errors` com `kind = 'parse'`, sem derrubar a execução.

## Avaliação

- `tasks/<slug>/eval/run.mjs`: suíte externa, sem dependência, fala só pelo contrato HTTP.
  Roda sozinha: `node tasks/biblioteca/eval/run.mjs <caminho-do-workspace>`
- O juiz roda em sessão limpa, com `--json-schema`, e avalia o que teste não cobre
- Resultados em `eval_results`, separados por `source` (`test` ou `judge`)

## Invariantes do experimento

- Uma execução, um workspace. Nunca rodar duas no mesmo diretório.
- Execuções em série, nunca em paralelo.
- `full_history` continua a sessão anterior; `artifact_boundary` começa limpa. É a única
  diferença entre as políticas, e fica registrada em `phases.session_id` e
  `phases.resumed_from_session`.
- Encerramento por `max_qa_rounds`, `token_budget`, `timeout` ou `missing_artifact` é dado
  válido, não falha. Só `usage_limit` e `error` invalidam a execução.
- A identidade do experimento é o fingerprint de config, prompts, tasks, src e templates.
  Mexer em `docs/` ou `scripts/` não invalida execução nenhuma; mexer nos outros invalida.
- Repositório sujo não bloqueia: apenas fica registrado em `errors`.

## Dados das execuções e resultados

O banco SQLite e os espaços de trabalho das execuções estão anexos à versão publicada do
repositório. Os instantes de relógio registrados no banco são relativos ao início de cada
execução. Com o banco em `data/harness.db`, os resultados da dissertação são regenerados por:

```bash
node scripts/b12.mjs              # experimento 1, em docs/resultados/
python3 scripts/figuras_b12.py    # figuras do experimento 1
node scripts/b20.mjs              # experimento 2, em docs/resultados/exp2/
python3 scripts/sensibilidade.py  # sensibilidade à tarifação
python3 scripts/participacao_qa.py
node scripts/prefixo.mjs          # prefixo fixo por sessão
```

Fingerprint do experimento (versão final `927619ef4495`; tag `matriz-v1`, `39aa1322b145`):

```bash
node -e 'import("./src/config.ts").then(m => console.log(m.experimentFingerprint(require("fs").readFileSync("config/experiment.json", "utf8")).slice(0, 12)))'
```
