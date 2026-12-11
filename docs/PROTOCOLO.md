# PROTOCOLO EXPERIMENTAL

**Dissertação**: fronteiras de contexto em Spec Driven Development executado por agentes LLM
**Autor**: Gustavo Lira Santos · **Orientador**: Prof. Dr. Katyusco de Farias Santos
**Programa**: PPGTI, IFPB, mestrado profissional
**Versão**: 1.2, com duas erratas

> Este documento é a especificação do experimento. Um terceiro deve conseguir reproduzir o
> estudo lendo apenas este arquivo mais o repositório do harness. Toda alteração aqui exige
> nova versão e justificativa, porque mudança de protocolo no meio da execução invalida a
> comparação.

---

## 1. Questão de pesquisa

**Qual é o contexto mínimo que um agente LLM precisa receber, ao iniciar uma fase do Spec
Driven Development, para concluir corretamente a construção de uma aplicação web de baixa a
média complexidade?**

### 1.1 Objetivo geral

Avaliar o efeito da política de transferência de contexto entre fases do SDD sobre a corretude
e o custo da construção de software por um time de agentes LLM.

### 1.2 Objetivos específicos

1. Especificar duas políticas de transferência de contexto entre fases do SDD, operacionalmente
   distinguíveis e implementáveis em um harness controlado.
2. Construir um harness que execute o fluxo SDD de forma instrumentada, com a política de
   contexto como único parâmetro variável.
3. Medir corretude, custo, volume de tokens por categoria e esforço de correção em cada política.
4. Verificar se a redução do contexto herdado preserva a corretude e, em caso afirmativo,
   quantificar a economia associada.

## 2. Hipóteses

- **H1**: a política `artifact_boundary` preserva a corretude obtida por `full_history`, com
  consumo total de tokens e custo estimado menores.
- **H2**: o histórico conversacional herdado pode degradar a corretude, por carregar tentativas
  abandonadas, mensagens de erro já resolvidas e decisões provisórias.
- **H0 explícita**: não há diferença detectável entre as políticas nas métricas observadas. Com
  o tamanho de amostra adotado, este resultado é plenamente possível e será reportado como tal.

## 3. Definições operacionais

### 3.1 Fases do SDD

Quatro fases sequenciais, seguidas de ciclo de verificação:

| Fase | Artefato produzido |
| --- | --- |
| Specify | `spec.md` com requisitos e critérios de aceite |
| Plan | `plan.md` com decisões técnicas e arquitetura |
| Tasks | `tasks.md` com decomposição executável |
| Implement | código-fonte no repositório |
| QA | relatório de verificação e, se necessário, ciclo de correção |

Uma fase só inicia se a anterior produziu seu artefato. Artefato ausente encerra a execução
com motivo registrado.

### 3.2 Políticas de transferência de contexto

A política determina, e apenas ela, o que o agente recebe ao iniciar cada fase.

| Política | Sessão | Histórico conversacional | Artefatos | Repositório |
| --- | --- | --- | --- | --- |
| `full_history` | continuada da fase anterior | integral | sim | sim |
| `artifact_boundary` | nova em cada fase | nenhum | sim | sim |

Operacionalmente, `full_history` continua a sessão anterior pelo identificador de sessão;
`artifact_boundary` inicia sessão nova e referencia apenas os caminhos dos artefatos e do
repositório. O registro de `session_id` e de `resumed_from_session` por fase é a evidência
auditável de qual política vigorou.

Uma terceira política, `artifact_retrieval` (sessão nova com consulta ao histórico sob demanda),
foi especificada e está fora do escopo desta dissertação, declarada como trabalho futuro.

### 3.3 Classe de software

Aplicações web de baixa a média complexidade: regras de negócio declarativas, persistência
simples, ausência de requisitos não funcionais severos. Sem pretensão de generalização para
software de alta complexidade algorítmica, sistemas críticos ou bases legadas de grande porte.

### 3.4 Corretude

Proporção de critérios de aceite satisfeitos, verificada por suíte de testes externa, escrita
antes da execução e inacessível aos agentes.

## 4. Desenho experimental

### 4.1 Natureza

Experimento controlado, intrassujeito quanto à tarefa: cada tarefa é submetida a ambas as
políticas. Não é estudo de caso.

### 4.2 Fatores e níveis

- **Fator experimental**: política de contexto, 2 níveis
- **Fator de blocagem**: tarefa, 2 níveis
- **Repetições**: 3 por célula, para caracterizar a variabilidade estocástica

**Matriz**: 2 políticas × 2 tarefas × 3 repetições = **12 execuções**

### 4.3 Unidade experimental

A execução completa do fluxo SDD sobre uma tarefa, sob uma política, em workspace isolado.
Não é o épico, nem a fase: é a execução. Essa escolha responde à observação da banca de que
tomar o épico como unidade restringe indevidamente a comparação.

### 4.4 Constantes

Congelados e idênticos em todas as 12 execuções:

- Modelo: **Sonnet**, versão fixa, registrada no manifesto de cada execução
- **Fallback entre modelos: desabilitado**
- Harness: commit único, travado antes da primeira execução
- Fluxo SDD: sequência de fases e prompts próprios congelados em `prompts/`, com hash registrado. A ferramenta Spec Kit não é usada; a estrutura das fases segue o fluxo SDD da literatura
- Prompts das fases: textualmente idênticos, com hash registrado
- Conjunto de ferramentas liberadas ao agente
- Timeout por fase, teto de tokens e máximo de rodadas de QA
- Estado inicial do workspace, copiado de template versionado
- Suíte de avaliação

### 4.5 Ordem de execução

Execuções em série, nunca em paralelo, para não contaminar a medição de tempo nem competir pelo
mesmo limite de uso da assinatura. Ordem das células aleatorizada por semente registrada no
manifesto, de modo que efeitos de deriva temporal (atualização de modelo, variação de carga do
provedor) não se concentrem em uma política.

## 5. Variáveis

**Independente**: política de contexto.

**Dependentes**:

| Métrica | Unidade | Fonte |
| --- | --- | --- |
| Corretude | proporção de critérios aprovados | suíte externa |
| Tokens de entrada, saída, cache read e cache creation | contagem inteira, por chamada | evento de resultado da CLI |
| Proporção de cache read | percentual do total | derivada |
| Custo estimado | dólar | reportado pela CLI e recalculado dos tokens |
| Chamadas ao modelo | contagem | telemetria |
| Rodadas de QA | contagem | máquina de estados |
| Duração | milissegundos, por fase e total | telemetria |
| Chamadas de ferramenta | contagem por tipo | telemetria |
| Falhas de execução | contagem por categoria | tabela de erros |

**Controladas**: as constantes da seção 4.4.

**Intervenientes reconhecidas**: estocasticidade da geração, variação de carga do provedor,
limites de uso da assinatura, eventual atualização do modelo durante a janela de execução.

### 5.1 Hierarquia das medidas

A **contagem de tokens é a medida primária** de consumo. Ela é exata, auditável e independente
de tabela de preço, que muda com o tempo e por acordo comercial.

O **custo é medida secundária**, derivada, e sempre reportado em duas colunas: recalculado a
partir dos tokens e reportado pela CLI. A divergência entre as duas é informação, não erro, e a
reconciliação foi feita no piloto.

### 5.2 Observação sobre custo

A execução ocorre sob assinatura, não sob cobrança por token. O custo é, portanto, uma
**estimativa de custo equivalente em API**, calculada a partir dos tokens medidos e de uma
tabela de preço fixada em `config/pricing.json`. O valor reportado pela CLI é gravado em
paralelo, para fins de conferência. Essa ressalva é obrigatória no texto da dissertação.

## 6. Procedimento por execução

1. Copiar `templates/workspace/` para `runs/<run_id>/`.
2. Criar a branch `run/<tarefa>/<política>/<repetição>` no repositório alvo.
3. Gravar `manifest.json`: versão da CLI, modelo, commit do harness, hash dos prompts, política,
   tarefa, repetição, semente da ordem, sistema operacional, timestamps em UTC.
4. Executar as fases em sequência, aplicando a política na montagem de cada invocação.
5. Ao fim de cada fase: gravar telemetria, salvar o transcript bruto, commitar na branch.
6. Executar o ciclo de QA até aprovação ou até o máximo de rodadas.
7. Executar a avaliação externa e, em seguida, o juiz.
8. Encerrar com estado final e motivo de parada registrados.

Nenhuma etapa admite intervenção humana durante a execução. Qualquer intervenção invalida a
execução, que é descartada e registrada como tal.

## 7. Critérios de parada

Uma execução termina por um destes motivos, sempre registrado:

| Motivo | Condição |
| --- | --- |
| `qa_approved` | QA aprovou a implementação |
| `max_qa_rounds` | atingiu 3 rodadas de correção sem aprovação |
| `token_budget` | atingiu o teto de tokens da execução |
| `timeout` | uma fase excedeu 30 minutos |
| `missing_artifact` | uma fase não produziu seu artefato |
| `usage_limit` | limite da assinatura interrompeu a execução |
| `error` | falha técnica do harness ou da CLI |

Execuções encerradas por `usage_limit` ou `error` são repetidas desde o início, e a tentativa
abortada permanece registrada. Execuções encerradas por `max_qa_rounds`, `token_budget`,
`timeout` ou `missing_artifact` **são dado válido**, não falha: são resultado sobre a política.

## 8. Avaliação

### 8.1 Medida principal

Suíte de testes de aceite por tarefa, derivada dos critérios escritos antes da execução,
mantida fora do workspace e inacessível aos agentes. Um critério, um teste, resultado binário.

### 8.2 Medida complementar

Juiz LLM, executado em sessão limpa, sem acesso ao histórico da execução, sobre rubrica fixa, com
saída em esquema JSON. Avalia apenas o que teste não verifica (clareza do código, aderência ao
plano). Resultado gravado separadamente, com fonte distinta dos testes, e nunca somado à
corretude principal.

### 8.3 Gate humano

Amostra de execuções conferida manualmente contra os critérios, para verificar se os testes
mediram o que se pretendia. Divergência encontrada é reportada como ameaça à validade de
construto, e nunca corrigida retroativamente nos dados.

### 8.4 O que não é oráculo

O agente de QA interno faz parte do processo medido. Sua aprovação é dado sobre o
comportamento do time sintético, nunca medida de qualidade do produto.

## 9. Orçamento e limites operacionais

- Assinatura: plano Pro. Limite de uso compartilhado entre Claude e Claude Code.
- A capacidade real de execuções por semana é desconhecida até o piloto, e o piloto existe
  principalmente para medi-la.
- **Teto por execução**: 40 milhões de tokens e US$ 40 estimados. Calibrado a partir do piloto, em que uma execução de `artifact_boundary` na tarefa `biblioteca` consumiu 7,3
  milhões de tokens e US$ 4,77 estimados, aprovada pelo QA na primeira rodada. O teto é folgado
  de propósito: ele existe para interromper execução desgovernada, nunca para cortar execução
  normal, porque um corte por teto na política mais pesada enviesaria a comparação.
- **Regra de corte, em ordem**: reduzir o escopo das tarefas; reduzir de 2 para 1 tarefa;
  distribuir as execuções em mais semanas. **As 3 repetições por célula não são cortáveis**,
  porque sem elas não se distingue efeito de política de ruído de geração.
- Execução interrompida por limite de uso é retomada do início, nunca do meio, e a interrupção
  é registrada.

## 10. Análise de dados

Com 6 execuções por política, não se pretende inferência estatística robusta. A análise é
descritiva e exploratória, declarada como tal:

- Mediana e amplitude interquartil por política, para cada métrica
- Variação entre repetições da mesma célula, como medida do ruído de geração
- Comparação entre políticas apresentada como diferença bruta e tamanho de efeito
- Teste não paramétrico (Mann-Whitney) apresentado apenas como indicativo, com ressalva
  explícita de potência insuficiente
- Nenhuma afirmação de significância que o tamanho de amostra não sustente

Critério de leitura de H1: a política `artifact_boundary` será considerada compatível com H1 se
a mediana de corretude não for inferior à de `full_history` e a mediana de tokens totais for
inferior, com as distribuições por repetição apresentadas lado a lado.

## 11. Ameaças à validade

**Interna**

- Estocasticidade da geração, mitigada por 3 repetições e por reporte de dispersão
- Deriva temporal do modelo ou do provedor, mitigada por ordem aleatorizada e por janela de
  execução curta
- O autor acumula os papéis de projetista, operador e analista. Mitigação: critérios de aceite
  escritos antes da execução, avaliação automatizada, ausência de intervenção durante as runs

**Externa**

- Duas tarefas, uma classe de aplicação, um modelo. Os resultados não generalizam para software
  de alta complexidade, sistemas críticos ou bases legadas
- Os padrões da classe escolhida estão amplamente representados nos dados de treinamento, de
  modo que os resultados devem ser lidos como limite superior de desempenho

**Construto**

- Custo medido como estimativa equivalente em API, não como desembolso, e sem contabilizar tempo
  humano nem infraestrutura
- Corretude medida por suíte finita de critérios, que não equivale a ausência de defeitos
- Juiz LLM é medida imperfeita, por isso complementar e reportada em separado

**Conclusão**

- Seis execuções por política sustentam descrição, não inferência. O texto deve dizer isso de
  forma explícita, e nenhuma conclusão deve exceder esse limite

## 12. Proveniência e reprodutibilidade

Publicados com a dissertação: repositório do harness com o commit congelado, prompts das fases,
definição das tarefas e critérios de aceite, suítes de avaliação, `config/experiment.json`, `config/pricing.json`,
banco SQLite com a telemetria, manifestos e árvore de branches das execuções. Transcripts brutos
disponibilizados conforme política do programa quanto a volume de anexos.

## 13. Pendências desta versão

| Item | Resolve em |
| --- | --- |
| Definição das duas tarefas e seus critérios de aceite | B2 |
| Texto final dos prompts das fases | B3 |
| Teto de tokens por execução e capacidade semanal real | B10, piloto |
| Tabela de preço para o custo estimado | B5 |

## 14. Errata da versão 1.1

Correções de redação que alinham este documento ao que foi efetivamente executado. Nenhuma
altera o desenho, as constantes executadas ou o fingerprint do experimento, e nenhuma foi feita
para acomodar resultado.

| Seção | Versão 1.0 | Versão 1.1 | Justificativa |
| --- | --- | --- | --- |
| 4.4 | "Spec Kit: versão única" | fluxo SDD por prompts próprios congelados, sem a ferramenta Spec Kit | o harness nunca invocou o Spec Kit; a constante real são os prompts, cujo hash entra no fingerprint |
| 5.2 | `config/pricing.yaml` | `config/pricing.json` | o harness tem zero dependência npm e lê configuração em JSON nativo |
| 12 | `config/experiment.yaml` | `config/experiment.json` e `config/pricing.json` | idem |

A seção 8.3 (gate humano) permanece como escrita e está pendente de execução pelo autor.

## 15. Errata da versão 1.2

Registrada depois da execução e depois de conhecidos os resultados, o que é declarado aqui. Não
altera o desenho, as constantes executadas nem o fingerprint de nenhum experimento.

| Seção | Problema | Tratamento |
| --- | --- | --- |
| 10 | O critério de leitura de H1 considera só corretude e tokens totais, mas o enunciado de H1 (seção 2) também afirma custo estimado menor. Pelo critério literal, `artifact_boundary` é compatível com H1 (corretude igual, mediana de tokens 7,1% menor no experimento 1 e 29,9% menor no experimento 2). | O critério não é reescrito. A dissertação declara H1 rejeitada pela parte de custo do enunciado, expõe que o critério registrado é satisfeito em volume e explica a divergência (`capitulos/resultados-experimento.tex`, seção `sec:res-questao`). |

| 2 e 4.2 | O protocolo descreve só o experimento 1 (H1, H2, H0; matriz de 12). | Experimento 2, especificado antes de qualquer execução dele: tarefa `inscricoes` (14 rotas, 8 regras, 26 critérios), 2 políticas, 3 repetições, 6 execuções; config idêntica exceto tarefas e semente. **H3**: a diferença relativa de custo entre as políticas muda com o porte da tarefa, sem direção afirmada. **H4**: ao menos uma política fica abaixo de 100% de corretude na tarefa maior. Regra do piloto: até 6 milhões de tokens, 3 repetições; de 6 a 10 milhões, 2; acima, reduzir a tarefa e pilotar de novo; o piloto conta como execução se nada mudar depois dele. Fingerprint próprio, `927619ef4495`; o experimento 1 fica na tag `matriz-v1`. |
| 8 | A avaliação não previa critérios não divulgados aos agentes. | A suíte complementar (38 critérios, hipóteses H5 e H6) é especificada em `docs/suite-oculta/criterios.md`, aprovada antes de qualquer aplicação, e passa a fazer parte deste protocolo por referência. Fica fora de `tasks/` e não altera nenhum fingerprint. |
| 7 | A tabela não lista `model_mismatch` nem `interrupted`, que o harness registra. | Ambos são falha de instrumento ou de operação, não comportamento da política: execução descartada e repetida desde o início, com a tentativa registrada, como `usage_limit` e `error`. |
| 8.3 e 14 | A errata 1.1 registra o gate humano como pendente. | Gate concluído: seis execuções, uma por célula de política e tarefa nos dois experimentos, 104 critérios, nenhuma divergência. Registro em `docs/GATE-HUMANO.md`. |
