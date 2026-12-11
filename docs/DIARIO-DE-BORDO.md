# Diário de bordo do experimento

Registro de cada decisão de construção e calibração do harness, com a evidência que a
motivou. Serve de insumo direto para o capítulo de método e para a seção de ameaças à validade:
decisão sem justificativa registrada é decisão indefensável na banca.

Ordem cronológica, numerada. Toda entrada traz o que mudou, por quê, e o que isso implica no texto.

---

## 1. Harness próprio sobre a CLI do Claude Code

**Decisão**: construir o harness em vez de adaptar OpenHands ou reusar o OpenClaw.

**Por quê**: a variável independente é a fronteira de contexto entre fases. Em ferramenta de
terceiro essa fronteira é decisão interna e opaca; no harness próprio ela é parâmetro explícito
e auditável. Reprodutibilidade vem de código aberto e versão congelada por commit.

**No texto**: seção "Harness experimental" do capítulo de método, com o Claude Code posicionado
como runtime do agente, não como harness.

---

## 2. Execução pela assinatura, sem chave de API

**Decisão**: invocar `claude -p` autenticado pela assinatura Pro. Proibido `--bare`, que ignora
o login OAuth e exigiria chave.

**Implicação metodológica**: o custo medido é **estimativa de custo equivalente em API**,
recalculada a partir dos tokens, e não desembolso. Essa ressalva é obrigatória sempre que um
valor em dólar aparecer no texto.

---

## 3. Zero dependência npm no harness

**Decisão**: `node:sqlite` nativo e remoção nativa de tipos pelo Node. Nenhum pacote instalado.

**Por quê**: quem reproduzir o estudo precisa apenas de Node e git. Elimina build de módulo
nativo como fonte de falha.

---

## 4. Dependência das aplicações geradas congelada no template

**Decisão**: `express` fixado em 4.21.2 e pré-instalado em `templates/workspace/node_modules/`,
copiado para cada execução. Persistência pelo `node:sqlite` nativo. Instalar pacote é proibido
no enunciado e no `CLAUDE.md` do workspace.

**Por quê**: evita que 12 execuções baixem pacote da rede. A dependência passa a ser byte a byte
a mesma em todas, e o experimento deixa de depender do registro do npm e da variação de rede.

**Vulnerabilidades reportadas pelo `npm audit`**: 4, mantidas de propósito. Corrigir mudaria a
versão no meio do experimento. As aplicações são descartáveis, rodam em localhost, sem rede
externa e sem dado real.

---

## 5. Detecção de flags em vez de suposição

**Evidência**: a primeira execução real falhou em 204 ms com
`error: unknown option '--permission-prompts'`. A CLI instalada é a 2.1.199 e essa flag entrou
na 2.1.259.

**Decisão**: o harness lê `claude --help` e usa só as flags que a versão instalada aceita. Flag
ausente é ignorada, registrada em `errors` e gravada no argv de cada fase
(`runs/<id>/.harness/<n>-<fase>.args.json`).

**Risco remanescente**: sem `--permission-prompts none`, nada garante que uma solicitação de
permissão não fique pendente. Em modo `-p` sem host de permissão a solicitação é negada, de modo
que a execução não trava, mas o risco fica registrado.

**No texto**: ameaça à validade interna, e justificativa de por que a versão da CLI é constante
congelada do experimento.

---

## 6. A medida oficial passa a ser o evento final da CLI

**Evidência**: na primeira fase medida, o somatório do `usage` das mensagens intermediárias
acusou 23.360 tokens de entrada e apenas **32 de saída**, impossível para uma fase que produziu
um `spec.md` completo. O `usage` das mensagens intermediárias é parcial, capturado no meio da
geração.

**Decisão**: o agregado do evento `result` passa a ser a medida oficial da fase, gravado na
tabela `phase_usage` junto com o **evento inteiro em `raw_json`**. A tabela `calls` continua
existindo para análise por chamada, mas não alimenta os totais.

**Evento integral em `raw_json`**: se um campo mudar de nome em versão futura da CLI, o dado
continua no banco e se re-deriva por consulta, sem reexecutar nada.

**Gravidade**: sem essa correção, a proporção de cache read e o custo reportados na dissertação
estariam errados, e são justamente o achado central.

---

## 7. Interrupção não pode deixar execução presa

**Evidência**: um `Ctrl+C` durante a fase `plan` deixou a linha da execução em `running`
indefinidamente, e a matriz contaria aquela célula como em andamento para sempre.

**Decisão**: `SIGINT` e `SIGTERM` passam a matar a CLI, marcar a execução como `aborted` com
motivo `interrupted` e encerrar. Comando `clean` marca execuções presas de execuções anteriores.

---

## 8. Nova tentativa da mesma célula passa a ser permitida

**Evidência**: a tabela `runs` tinha restrição de unicidade por célula. O protocolo manda repetir
do início a execução abortada por limite de uso, e essa restrição impediria a repetição.

**Decisão**: unicidade removida, coluna `attempt` acrescentada. Cada tentativa é uma linha, e a
tentativa abortada permanece registrada. Migração de schema v2 para v3, com integridade de chave
estrangeira verificada.

**No texto**: a análise filtra por `stop_reason`, e tentativa abortada nunca é apagada.

---

## 9. Piloto: primeira execução completa

Tarefa `biblioteca`, política `artifact_boundary`, repetição 1, modelo Sonnet, CLI 2.1.199.
Aprovada pelo QA na primeira rodada.

| Fase | Duração | Entrada | Saída | Cache read | Cache creation | Custo est. |
| --- | --- | --- | --- | --- | --- | --- |
| specify | 42 s | 10.022 | 3.776 | 63.980 | 66.977 | US$ 0,509 |
| plan | 124 s | 10.026 | 11.886 | 189.212 | 43.761 | US$ 0,529 |
| tasks | 68 s | 10.026 | 6.528 | 206.008 | 42.479 | US$ 0,446 |
| implement | 216 s | 10.729 | 21.137 | 2.134.758 | 68.009 | US$ 1,400 |
| qa | 380 s | 11.363 | 28.872 | 4.176.772 | 178.758 | US$ 2,795 |

**Totais**: 7.295.079 tokens, US$ 4,77 estimados, 14 minutos de execução.

**Achados**:

1. **92,8% dos tokens são cache read**, contra 93,4% medidos no piloto da qualificação, que usou
   outro harness e outra configuração de modelo. A consistência entre os dois reforça que o fenômeno vem da arquitetura de execução.
2. **A saída é 0,99% do total.** Geração de texto é resíduo no consumo.
3. **Verificação e implementação concentram 74% do custo**: QA 49%, implement 25%. As três fases
   de especificação somadas custam menos que a metade do QA. Replica o achado da qualificação
   (corrigir custou 8,6 vezes mais que construir) e converge com Tokenomics (Salim2026), que
   atribui cerca de 59% dos tokens ao code review.
4. **O cache read cresce com a fase**: 64 mil em specify, 206 mil em tasks, 2,1 milhões em
   implement, 4,2 milhões em QA. O agente relê o repositório, e releitura é o custo dominante.
   É exatamente o mecanismo que a comparação entre políticas investiga.

**Ferramentas chamadas**: Bash 75, Read 32, Write 19, Edit 2, além de três chamadas de
ferramentas internas da CLI (TaskStop, ToolSearch, Skill).

---

## 10. Teto de tokens recalibrado

**Evidência**: o teto estava em 8 milhões de tokens por execução e o piloto consumiu 7,3 milhões
na política **mais enxuta**. A política `full_history` carrega o histórico entre fases e
consumiria mais, sendo cortada por teto.

**Decisão**: teto subido para 40 milhões de tokens e US$ 40 estimados.

**Por quê**: um corte por teto na política mais pesada enviesaria a comparação, porque a execução terminaria por um limite do instrumento. O teto
existe para interromper execução desgovernada, nunca para cortar execução normal.

---

## 11. Registro do ambiente carregado em cada fase

**Evidência**: a lista de ferramentas da execução incluiu `Skill` e `ToolSearch`, o que indica
que a CLI carregou também conteúdo do ambiente do autor, além do workspace. Sem `--bare`, uma
sessão `-p` carrega também configuração de nível de usuário: `CLAUDE.md`, skills, plugins e
servidores MCP.

**Decisão**: o harness passa a gravar o evento `system/init` verbatim por fase, na tabela
`phase_usage` com `source = 'init'`. Esse evento lista o modelo efetivo, as ferramentas, os
plugins e os servidores MCP ativos.

**Por quê**: sem esse registro não há como afirmar que o ambiente foi idêntico entre as 12
execuções, e o ambiente é constante do experimento. Com ele, a afirmação é verificável por
terceiro.

**Pendência**: verificar o conteúdo do `init` e, se ele listar skills ou plugins pessoais do
autor, decidir entre removê-los durante a janela da matriz ou declará-los como parte do ambiente
congelado. A segunda opção exige que nada seja instalado ou alterado até o fim das execuções.

---

## 12. Pendências abertas

- Conteúdo real do evento `system/init`: o que a CLI está carregando do ambiente do autor
- Decisão sobre atualizar a CLI para versão com `--permission-prompts` antes da matriz, e
  congelar nessa versão
- Piloto da política `full_history` na mesma célula, para dimensionar a diferença
- Capacidade semanal real da assinatura Pro, medida ao longo dos primeiros lotes

---

## 13. Tarifa de cache corrigida pela reconciliação

**Evidência**: no piloto, o custo recalculado pelos tokens deu US$ 4,771 e a CLI reportou
US$ 5,679. A diferença de US$ 0,908 é explicada exatamente pela tarifa de escrita de cache:
399.984 tokens de cache creation vezes a diferença entre US$ 3,75 (TTL de 5 minutos) e US$ 6,00
(TTL de 1 hora) por milhão dão US$ 0,90.

**Conclusão**: a CLI do Claude Code usa cache com TTL de 1 hora. A tabela em
`config/pricing.json` foi corrigida para essa tarifa e, com ela, o recalculado fecha em
US$ 5,671 contra US$ 5,679 reportados, uma diferença de 0,14%.

**Preços conferidos na página oficial durante a calibração**, para Sonnet 4.6: entrada US$ 3,00, saída
US$ 15,00, leitura de cache US$ 0,30, escrita de cache US$ 3,75 com TTL de 5 minutos e US$ 6,00
com TTL de 1 hora, por milhão de tokens. A página também informa que os modelos 4.6 e
posteriores incluem a janela de 1 milhão de tokens com preço padrão, sem faixa premium acima de
200 mil, o que descarta tarifação por faixa como explicação alternativa.

**Decisão metodológica**: a contagem de tokens passa a ser a medida primária de consumo, porque
é exata e independente de tabela de preço. O custo é medida secundária, derivada, sempre
reportada em duas colunas: recalculado e reportado pela CLI. A capacidade de reconciliar as duas
com 0,14% de diferença é, em si, evidência de que a instrumentação está correta.

**No texto**: a reconciliação entra na seção de instrumentação como validação do instrumento de
medição, e a hierarquia das medidas entra em "Variáveis e métricas".

---

## 14. Piloto da política `full_history` perdido por falta de `--permission-prompts`

Tarefa `biblioteca`, política `full_history`, repetição 1. Encerrada com `missing_artifact` na
fase `implement`, após 8 minutos e 1.690.513 tokens.

**Causa, com evidência direta no transcript**: o agente construiu a aplicação completa, 12
arquivos entre rotas, serviços, repositórios, validação e página web, e então tentou subir o
servidor para verificar o contrato HTTP. A última mensagem da fase foi um **pedido de
permissão**: "Can I proceed with running it in the background to test?". Ninguém responde numa
execução não assistida, a fase terminou sem produzir `implementation.md`, e o harness cortou a
execução.

**Dois defeitos distintos ficaram expostos**:

1. **Falta de `--permission-prompts none`** na CLI 2.1.199. Com a flag, o que exigiria aprovação
   é negado e o agente é informado de que ninguém pode aprovar, de modo que ele não insiste e
   segue o trabalho. Sem ela, o agente para e espera. Isso torna a atualização da CLI
   pré-requisito da matriz, não melhoria opcional.
2. **O padrão `Bash(node *)` do whitelist não cobre comando com variável de ambiente à frente**,
   como `PORT=3999 node src/server.js`, porque o casamento é por prefixo. O whitelist estava,
   portanto, produzindo falha diferencial: uma política poderia falhar mais que a outra por
   motivo de permissão.

**Decisões**:

- `allowedTools` passa a ser `Bash,Read,Write,Edit,Glob,Grep`, sem padrões por comando. O
  workspace de cada execução é isolado, descartável e versionado, e nenhuma execução precisa de
  rede externa. Permissão uniforme e ampla é metodologicamente **preferível** a whitelist
  estreito, porque elimina o instrumento como fonte de falha assimétrica entre políticas.
- Atualizar a CLI para versão com `--permission-prompts` antes da matriz, e congelar nessa
  versão.
- A execução perdida permanece registrada, com motivo `missing_artifact`. Ela não entra na
  análise, e a razão está documentada aqui.

**O que a execução ainda assim mostrou**: a política funcionou. O `session_id` foi o mesmo nas
quatro fases e o `resumed_from_session` apareceu preenchido da segunda em diante, o que é a
evidência auditável de que `full_history` continuou a sessão. A composição de tokens também
mudou de forma coerente: a entrada caiu de 10.022 na primeira fase para 475 na terceira, porque
o contexto já estava na sessão em vez de ser reenviado.

---

## 15. Modelo passa a ser travado por ID

**Evidência**: o `expectedModel` não existia e a configuração usava o alias `sonnet`. O evento
`system/init` desta execução reportou o modelo efetivo como `claude-sonnet-5`.

**Risco**: alias resolve para versões diferentes ao longo do tempo. Uma parte da matriz poderia
rodar num modelo e outra parte em outro, em silêncio, invalidando a comparação sem deixar
rastro.

**Decisão**: o campo `expectedModel` entra na configuração e o harness compara o modelo efetivo
do `init` com ele em cada fase. Divergência encerra a execução com `stop_reason =
'model_mismatch'` e registra o modelo observado. Testado nas duas direções.

**Pendência de conferência**: a página oficial de pricing lista o Sonnet 5 com entrada US$ 2,00
e saída US$ 10,00, mas a reconciliação empírica das duas execuções fecha com US$ 3,00 e
US$ 15,00, que são as tarifas do Sonnet 4.6. As duas execuções reconciliaram com diferença
abaixo de 0,2%, então a tabela atual é a que reproduz o custo reportado pela CLI. Antes de
fechar o texto, confirmar qual ID exato está sendo servido e qual tarifa se aplica a ele, porque
custo é medida secundária, mas precisa estar correta.

---

## 16. Ambiente carregado pela CLI, primeiro registro

O evento `system/init` da execução reportou: `permissionMode = acceptEdits`, `plugins = []`,
`mcp_servers = []`, 35 slash commands e 28 ferramentas disponíveis, entre elas várias de
plataforma que não pertencem ao experimento (CronCreate, Monitor, PushNotification,
RemoteTrigger, ScheduleWakeup, SendMessage, Skill, ToolSearch, TaskCreate e correlatas). O
evento também traz os campos `agents`, `skills` e `memory_paths`, ainda não inspecionados.

**Leitura**: nenhum plugin e nenhum servidor MCP foram carregados, o que elimina a pior fonte de
contaminação. Restam skills, agents e memória de nível de usuário.

**Pendência**: inspecionar `agents`, `skills` e `memory_paths` do `init` e decidir entre
neutralizá-los durante a janela da matriz ou declará-los como parte do ambiente congelado. A
segunda opção obriga a não instalar nem alterar nada até o fim das execuções.

---

## 17. Congelamento do setup experimental

A partir desta data, as constantes do experimento estão fixadas. Nenhuma delas muda até a última
das 12 execuções, e qualquer alteração obriga a reiniciar a matriz.

| Constante | Valor congelado |
| --- | --- |
| CLI do Claude Code | 2.1.337 |
| Modelo esperado (ID do `init`) | `claude-sonnet-5` |
| Node | 25.9.0 |
| Ferramentas liberadas | `Bash,Read,Write,Edit,Glob,Grep` |
| Modo de permissão | `acceptEdits`, com `--permission-prompts none` |
| Teto por execução | 40 milhões de tokens, US$ 40 estimados |
| Timeout por fase | 30 minutos |
| Máximo de rodadas de QA | 3 |
| Dependência das aplicações | `express` 4.21.2, pré-instalada no template |
| Tarefas | `biblioteca` (12 critérios), `chamados` (14 critérios) |
| Matriz | 2 políticas × 2 tarefas × 3 repetições = 12 execuções |

**Flags aceitas pela CLI nesta versão**: `--allowedTools`, `--permission-mode`,
`--permission-prompts`, `--json-schema`, `--resume`. Nenhuma ausente, ao contrário da 2.1.199.

**Status das execuções anteriores**: as quatro execuções feitas na CLI 2.1.199, com
`allowedTools` por padrão de comando e teto de 8 milhões, são **dados de piloto**. Elas não
entram na matriz nem na análise comparativa, e permanecem registradas no banco. O harness as
separa automaticamente, porque a identidade do experimento é a combinação de hash da
configuração, hash dos prompts e commit do harness, e as três mudaram.

**O que o piloto entregou, e justifica o seu custo**: a correção da medida de tokens, a
reconciliação de custo com 0,14% de diferença, a calibração do teto, a descoberta de que o alias
de modelo precisa ser travado por ID, a descoberta de que whitelist de comando produz falha
diferencial, e a constatação de que a CLI precisava de atualização para execução não assistida.
Seis defeitos de instrumento encontrados antes de valer.

---

## 18. O alias de modelo trocou de versão no mesmo dia

**Evidência**: as duas primeiras células da matriz encerraram com `model_mismatch`. O
`expectedModel` havia sido fixado em `claude-sonnet-5`, observado antes da atualização da CLI.
Depois de atualizar para a 2.1.337, o alias `sonnet` passou a resolver para
**`claude-sonnet-5-5`**.

**Leitura**: a troca aconteceu em menos de uma hora, sem aviso, por efeito de uma atualização de
ferramenta. Se o experimento estivesse rodando com alias e sem verificação, metade da matriz
teria rodado num modelo e metade noutro, e o dado seria indefensável sem que nada no banco
registrasse a mudança.

**Decisões**:

- A configuração passa a usar o **ID exato** do modelo na invocação, `claude-sonnet-5-5`, e não
  mais o alias `sonnet`.
- O `expectedModel` é atualizado para o mesmo ID, e a verificação por fase permanece.
- As duas execuções encerradas por `model_mismatch` ficam registradas. Elas custaram 238 mil
  tokens somados e US$ 0,67, e o que compraram foi a prova de que a verificação funciona.

**No texto**: este episódio é o argumento concreto para a seção de ameaças à validade. A
estabilidade do modelo precisa ser verificada a cada
invocação.

---

## 19. Contaminação do ambiente pelas skills e agentes do autor

**Evidência**: o evento `system/init` registrou **49 skills** carregadas do ambiente pessoal do
autor, entre elas skills pessoais de produção de conteúdo, sem relação com a pesquisa, skills
de plugins (`design:*`, `cowork-plugin-management:*`) e, de forma mais grave, uma skill pessoal
de **desenvolvimento orientado por especificação**. Também havia **6 subagentes** disponíveis (`Explore`, `Plan`,
`general-purpose`, entre outros). Plugins e servidores MCP vieram vazios.

**Por que a skill de especificação é o caso grave**: ela contamina o próprio **tratamento**, além do
ambiente. Uma skill de desenvolvimento orientado por especificação disponível a um agente num
experimento que mede desenvolvimento orientado por especificação pode alterar justamente o
comportamento sob estudo. A disponibilidade de subagentes é problema correlato: o agente pode
delegar e mudar a contabilidade de tokens de forma não uniforme entre execuções.

**Decisão**: a configuração ganha o campo `claudeConfigDir`. Quando preenchido, o harness
executa a CLI com `CLAUDE_CONFIG_DIR` apontando para um diretório de configuração dedicado, o
que isola skills, agentes, plugins e memória do ambiente pessoal. O valor usado é gravado no
argv de cada fase e no manifesto da execução.

**Pendência de verificação, a cargo do autor**: confirmar no terminal se a CLI mantém a
autenticação da assinatura com `CLAUDE_CONFIG_DIR` apontando para diretório limpo. Se mantiver,
o isolamento é adotado e a matriz roda em ambiente mínimo e declarado. Se não mantiver, a
alternativa é desativar temporariamente as skills e os plugins pessoais durante a janela da
matriz, registrando no diário o conjunto exato que ficou ativo.

**Em qualquer dos dois caminhos**, o conteúdo do `init` continua gravado por fase, de modo que o
ambiente efetivo de cada execução é verificável por terceiro.

---

## 20. Ambiente isolado adotado para a matriz

**Teste**: a CLI executada com `CLAUDE_CONFIG_DIR` apontando para um diretório dedicado
(`/Users/guga/.claude-sdd-exp`) carrega apenas o que vem de fábrica. Comparação registrada pelo
evento `system/init`:

| Item | Ambiente pessoal do autor | Ambiente isolado |
| --- | --- | --- |
| Skills | 49, incluindo uma de desenvolvimento orientado por especificação e skills pessoais de produção de conteúdo | 18, todas de plugins embutidos na CLI |
| Plugins | sem registro de carregamento | 5 embutidos (`cc-plugin-*`) |
| Agentes | 6 embutidos | 6 embutidos |
| Memória automática | sob `~/.claude` | sob o diretório isolado |

Um diretório recém-criado começa sem credencial e responde "Not logged in". Depois de
autenticar uma vez dentro dele, pela mesma assinatura, a execução não assistida funciona
normalmente: o teste `claude -p "responda apenas: OK"` retornou `OK`.

**Decisão**: a matriz roda com `claudeConfigDir` preenchido. O ambiente efetivo do experimento
passa a ser **exatamente o que a CLI 2.1.337 traz de fábrica**, sem nenhuma skill, plugin,
agente ou memória do autor. As 18 skills e os 5 plugins remanescentes são parte da ferramenta
congelada e ficam declarados.

**Efeito colateral tratado**: a CLI emite no stderr um aviso do `mcp-sdk` sobre a credencial
OAuth armazenada sem o campo `issuer`. É inofensivo e seria registrado como erro de parse em
toda fase, então o harness passa a ignorar avisos conhecidos dessa natureza, mantendo o registro
de qualquer outra saída de erro.

**No texto**: a tabela acima entra na descrição do ambiente experimental. Ela mostra que o
isolamento foi verificado.

---

## 21. Identidade do experimento deixa de depender do commit

**Problema observado na prática**: a identidade de um experimento era a combinação de hash da
configuração, hash dos prompts e **commit do harness**. Como este diário vive no mesmo
repositório, cada anotação gerava um commit novo, o harness entendia aquilo como experimento
diferente e a matriz voltava a mostrar doze células pendentes. Execuções já concluídas deixavam
de contar.

**Decisão**: a identidade passa a ser um *fingerprint* do que de fato afeta uma execução:
configuração, prompts, enunciados e suítes das tarefas, código do harness e template do
workspace. Ficam de fora `docs/`, `scripts/`, `runs/` e `data/`. O commit continua gravado, como
proveniência, mas não define identidade.

**Consequência**: escrever no diário, ajustar um script de leitura ou corrigir o relatório não
invalida mais nenhuma execução. Mudar prompt, enunciado, suíte, código ou configuração continua
invalidando, e deve.

**Também mudou**: repositório sujo não bloqueia mais a execução, apenas registra o fato em
`errors`. O bloqueio existia para proteger a proveniência do commit, que deixou de ser a
referência.

---

## 22. Avaliação externa e juiz implementados e validados

**Suítes externas** em `tasks/<slug>/eval/run.mjs`, uma por tarefa, sem dependência alguma.
Cada uma sobe a aplicação a partir de banco vazio numa porta própria, conversa **apenas pelo
contrato HTTP**, nunca lê código e nunca toca o banco da aplicação. Critério não avaliado conta
como reprovado, com o motivo registrado, de modo que falha de infraestrutura nunca vira
aprovação silenciosa.

**Validação das suítes**: foram escritas implementações de referência das duas tarefas e as
suítes rodaram contra elas. Resultado: 12 de 12 em `biblioteca` e 14 de 14 em `chamados`. Isso
demonstra que os critérios são satisfazíveis e que a suíte reconhece uma implementação correta,
o que é condição necessária para usá-la como oráculo.

**Brechas de verificação**: quatro critérios dependem de tempo decorrido. O contrato das duas
tarefas passou a declarar um campo opcional para isso, `dataPrevista` em `biblioteca` e
`abertoEm` em `chamados`, aceitando datas no passado. A suíte usa esse campo e nunca escreve no
banco. A brecha está declarada no enunciado, é idêntica para as duas políticas e o agente a
implementa como requisito.

**Juiz**: executado em sessão limpa, sem histórico da execução, com `--json-schema` e apenas
`Read,Glob,Grep` liberados. Avalia cinco dimensões que teste não cobre, em escala de 0 a 2 com
justificativa obrigatória, e **não avalia corretude funcional**. O resultado é gravado em
`eval_results` com `source = 'judge'`, separado dos testes, e nunca somado à corretude.

**Momento da avaliação**: roda sempre que existe implementação a avaliar, inclusive quando o QA
reprovou nas três rodadas ou quando a execução bateu teto. Execução reprovada também é dado.

**Validação do fluxo completo**: uma execução simulada percorreu as cinco fases, mais o juiz,
gravou 12 resultados de teste e 5 do juiz, e reportou corretude de 100%.

---

## 23. Bug de configuração encontrado na validação

`claudeConfigDir` e `targetRepo` aceitam `null` como decisão explícita, mas a validação exigia
valor não nulo e derrubava o `init`. A validação passou a distinguir dois conjuntos: campos que
precisam ter valor, e campos que precisam estar **declarados**, ainda que como `null`. Omitir o
campo continua sendo erro, porque silêncio na configuração de um experimento não deve ser
tratado como escolha.

---

## 24. Primeira célula válida da matriz

Experimento com fingerprint `39aa1322b145`, CLI 2.1.337, modelo `claude-sonnet-5-5`, ambiente
isolado em `/Users/guga/.claude-sdd-exp`.

Célula `chamados / artifact_boundary / rep 2`, primeira da ordem aleatorizada: aprovada pelo QA
na primeira rodada, 2.648.026 tokens, US$ 1,84 estimados, **corretude de 100% nos 14 critérios**
medida pela suíte externa.

É a primeira execução do estudo em que todas as peças operaram juntas: isolamento de ambiente,
modelo travado por ID, política de contexto registrada por sessão, telemetria pelo evento final,
avaliação externa e juiz. A partir daqui, cada célula produz dado comparável sem intervenção.

---

## 25. Matriz executada: 11 de 12 células concluídas

Todas as 11 execuções concluídas foram aprovadas pelo QA na primeira rodada e atingiram
**corretude de 100%** na suíte externa. Nenhum critério reprovado em nenhuma execução.

| Tarefa | Política | Rep | Tokens | Custo est. |
| --- | --- | --- | --- | --- |
| chamados | artifact_boundary | 2 | 2.648.026 | US$ 1,84 |
| chamados | full_history | 3 | 4.878.812 | US$ 1,61 |
| biblioteca | artifact_boundary | 2 | 2.094.152 | US$ 1,67 |
| biblioteca | full_history | 1 | 1.984.608 | US$ 1,21 |
| chamados | full_history | 2 | 2.117.534 | US$ 1,22 |
| biblioteca | artifact_boundary | 3 | 1.929.587 | US$ 1,70 |
| chamados | artifact_boundary | 1 | 1.830.079 | US$ 1,74 |
| chamados | artifact_boundary | 3 | 1.406.996 | US$ 1,69 |
| chamados | full_history | 1 | 2.005.344 | US$ 1,18 |
| biblioteca | full_history | 2 | 2.042.120 | US$ 1,16 |
| biblioteca | full_history | 3 | 2.005.015 | US$ 1,19 |

**Padrão que já se desenha**: o custo estimado de `artifact_boundary` fica entre US$ 1,67 e
US$ 1,84 em todas as cinco execuções, enquanto `full_history` fica entre US$ 1,16 e US$ 1,61 nas
seis. A separação é limpa, sem sobreposição a não ser pelo caso extremo de `chamados/full_history/3`.
A análise formal fica para o fechamento da matriz.

**Teto de corretude**: 100% em todas as execuções significa que a corretude não discrimina as
políticas nesta classe de tarefa. Isso é resultado, e precisa ser reportado como tal: para
aplicações web de baixa a média complexidade, ambas as políticas produzem implementação
funcionalmente correta, e a diferença está no consumo. Também é ameaça à validade de construto,
porque um oráculo sem variação não consegue detectar perda de qualidade. Deve constar no texto.

---

## 26. Décima segunda célula interrompida pelo limite de 5 horas da assinatura

A célula `biblioteca / artifact_boundary / rep 1` encerrou com `missing_artifact` na fase de QA.
O evento final da fase registra a causa real: *"You've hit your 5-hour limit · […] · out of usage credits"*.

**Diagnóstico**: o detector de limite em `src/claude.ts` procura "usage limit" e não reconhece a
mensagem "5-hour limit". A fase terminou sem relatório e a execução recebeu o rótulo errado. A
classificação correta é `usage_limit`, que pelo protocolo é a única parada que manda repetir do
zero.

**Decisão deliberada de não corrigir o `src/`**: alterar o código mudaria o fingerprint do
experimento e invalidaria as 11 execuções válidas. A correção foi feita em
`scripts/relabel-usage-limit.mjs`, que reclassifica apenas execuções com evidência da mensagem no
transcript, registra a reclassificação em `errors` e vive fora da identidade do experimento. O
script roda em modo seco por padrão.

**Encaminhamento**: a célula é repetida como tentativa 2 depois da renovação do limite. A
tentativa interrompida permanece no banco.

**No texto**: entra em ameaças à validade como limitação operacional do estudo. O limite da
assinatura impõe execução em lotes, e um lote interrompido no meio de uma fase produz execução
descartada. É custo de pesquisar sob assinatura.

---

## 27. Instrumento de análise

`scripts/analyze.mjs` consolida as execuções concluídas e avaliadas. Mediana e amplitude
interquartil por política, composição dos tokens, custo médio por fase, critérios reprovados e
Mann-Whitney como indicação, com a ressalva de potência impressa no próprio relatório. Exporta
CSV por execução e tabela em LaTeX pronta para a dissertação.

Vive em `scripts/`, portanto fora da identidade do experimento: a análise pode evoluir quantas
vezes for necessário sem invalidar execução nenhuma.

---

## 28. Matriz concluída: 12 de 12, e a H1 cai

A célula `biblioteca / artifact_boundary / rep 1` foi repetida como tentativa 2 depois da
renovação do limite e foi aprovada pelo QA, com corretude de 100%, fechando a matriz.

**Resultado consolidado**, 6 execuções por política, mediana com amplitude interquartil:

| Métrica | Full History | Artifact Boundary | Diferença | p indicativo |
| --- | --- | --- | --- | --- |
| Tokens totais | 2.023.732 | 1.879.833 | −7,1% | 0,150 |
| Cache read | 2.021.017 | 1.730.397 | −14,4% | 0,037 |
| Tokens de saída | 52.940 | 59.377 | +12,2% | 0,016 |
| Custo estimado US$ | 1,20 | 1,70 | +41,7% | 0,004 |
| Duração (s) | 321 | 370 | +15,3% | 0,006 |
| Rodadas de QA | 1,00 | 1,00 | 0 | 1,000 |
| Corretude | 100% | 100% | 0 | 1,000 |
| Juiz (0 a 2) | 2,00 | 2,00 | 0 | 1,000 |

**H1 rejeitada.** A fronteira de artefatos não reduz o custo: ela o aumenta em 42%.

**O mecanismo está na composição dos tokens.** `artifact_boundary` processa 7% menos
tokens e relê 14% menos contexto, e ainda assim paga mais, porque desloca consumo de categoria
barata para categoria cara. Cache read custa US$ 0,10 por milhão e cache creation custa US$ 4,00,
quarenta vezes mais. Sessão nova a cada fase precisa **criar** cache em vez de **ler** cache, e
gera mais saída (+12,2%) porque reconstrói raciocínio que a sessão contínua já tinha.

**A separação no custo é perfeita**: U igual a zero. As seis execuções de `artifact_boundary`
custaram mais que todas as seis de `full_history`. Com n de 6 contra 6, o p exato de uma
separação completa fica em torno de 0,002. Amostra pequena, mas sinal inequívoco nessa métrica.

**H2 sem suporte.** Corretude de 100% nas 12 execuções, nota máxima do juiz nas cinco dimensões,
uma única rodada de QA em todas. Nenhum indício de que o histórico herdado degrade a qualidade.

**Duas leituras que precisam andar separadas no texto**: quem otimiza volume de contexto escolhe
a fronteira de artefatos; quem otimiza custo escolhe a sessão contínua. Reportar as duas métricas
juntas sob a palavra "eficiência" esconderia a inversão.

**Ameaças à validade que esses resultados criam**:

- Teto de corretude em 100% nas duas políticas: o oráculo não discrimina qualidade nesta classe
  de tarefa, então a conclusão sobre corretude é de equivalência observada, não de equivalência
  demonstrada.
- Nenhuma execução exigiu segunda rodada de QA, ao contrário do piloto da qualificação, que
  exigiu duas. O ciclo de correção, que era o centro do custo no piloto, não foi exercitado aqui.
- A conclusão de custo depende da tabela de preço e da política de cache do fornecedor. Os tokens
  são medida exata; a inversão de custo é verdadeira sob a tarifação fixada em `config/pricing.json`.

**Custo total da pesquisa**: 21 execuções registradas, 42,7 milhões de tokens, US$ 31,35
estimados. Doze válidas, duas encerradas por artefato ausente, duas por divergência de modelo,
uma interrompida à mão e uma pelo limite de 5 horas.

---

## 29. B12: três defeitos no `analyze.mjs` e análise corrigida

Ao consolidar a análise apareceram três inconsistências: custo reportado pela CLI na
`full_history` quase 3 vezes o recalculado, n de 8 por fase com 6 execuções por política, e uma
execução (`f1df1a08`) com cache read maior que o total de tokens. Os três são defeitos do script
de leitura. Nenhum dado do experimento foi alterado e nenhuma execução foi invalidada.

**Defeito 1, custo cumulativo em sessão retomada.** No evento `result` da CLI, `usage` é da
invocação, mas `total_cost_usd` e `modelUsage` são cumulativos na sessão. Evidência em
`8230d651`: o custo reportado cresce 0,208, 0,411, 0,540, 0,968, 1,207 de specify a QA, e
`modelUsage.outputTokens` do plan (15.845) é a soma do specify (6.935) com o `usage` do próprio
plan (8.910). Somar o custo reportado por fase conta a mesma despesa várias vezes. Por isso
`runs.cost_usd_reported` está errado para `full_history`, e a tabela de custo por fase do
`analyze.mjs` também. `runs.cost_usd_calculated` e `runs.total_tokens` estão corretos, porque
vêm do `usage` da invocação.

**Defeito 2, juiz somado ao processo.** As subconsultas de cache read e saída incluíam a fase
`judge`, e tokens totais não. O juiz é instrumento de avaliação e fica fora.

**Defeito 3, filtro de experimento.** Composição e custo por fase não filtravam o experimento
oficial e misturavam pilotos e o experimento `4d594056`.

**Correção**: `scripts/b12.mjs`, que restringe ao experimento `a8fc33c9`, exclui o juiz,
recalcula custo por fase dos tokens da fase e calcula Mann-Whitney com p exato por enumeração,
delta de Cliff e Hodges-Lehmann. Figuras em `scripts/figuras_b12.py`. Saída em
`docs/resultados/`.

**Validação do instrumento**: lido o custo da CLI corretamente (último valor cumulativo em
`full_history`, soma em `artifact_boundary`), recalculado e reportado fecham com 0,000% de
diferença nas 12 execuções, e tokens somados por fase fecham exatamente com `runs.total_tokens`.
Isso substitui, para o Sonnet 5.5, a reconciliação de 0,14% feita no piloto com o Sonnet 4.6.

**O que muda nos resultados**:

| Métrica (mediana) | Antes | Corrigido |
| --- | --- | --- |
| Cache read FH / AB | 2.021.017 / 1.730.397 (−14,4%) | 1.847.657 / 1.571.550 (−14,9%) |
| Saída FH / AB | 52.940 / 59.377 (+12,2%) | 48.685 / 55.094 (+13,2%) |
| Cache creation FH / AB | não reportado | 131.912 / 253.363 (+92,1%, δ = +1, p = 0,002) |
| Composição FH, cache read / creation | 89,71% / 8,09% | 92,67% / 5,36% |
| Composição AB, cache read / creation | 86,58% / 11,10% | 83,73% / 13,35% |
| Custo por fase | FH mais caro em todas as fases após specify | AB mais caro em todas as fases após specify |

Tokens totais, custo, duração, corretude, juiz e rodadas de QA não mudam. Com p exato, custo
fica em 0,002, tokens totais em 0,180, cache read em 0,041, saída em 0,015, duração em 0,004.

**Achado que estava escondido**: cache creation é a única métrica de consumo, junto com custo,
com separação completa (δ de Cliff = +1). É o mecanismo medido diretamente.
Na composição do custo, cache creation responde por 43% do custo de `full_history` e 59% do de
`artifact_boundary`, enquanto cache read, 84% a 93% dos tokens, responde por só 9% a 18% do custo.

**Leitura honesta da H1**: a diferença de tokens totais não é detectável (p = 0,18, δ = −0,50).
O texto não deve dizer que a fronteira "processa 7% menos tokens" como se fosse resultado; diz
que não houve diferença detectável em volume e houve diferença clara, no sentido oposto ao
previsto, em custo.

**Variância**: `f1df1a08` (chamados, full_history, rep 3) consumiu 4,88 milhões de tokens, mais
que o dobro das outras cinco; implement e QA rodaram 30 e 22 turnos. Fica no conjunto, a mediana
é robusta a ele, e entra no texto como exemplo de dispersão.

---

## 30. B17: capítulo de resultados e análise de sensibilidade à tarifação

Capítulo em `capitulos/resultados-experimento.tex`, com tabelas e figuras incluídas direto de
`sdd-harness/docs/resultados/`. Compilado com abntex2 sem erro nem overfull; faltam só os rótulos
`cap:metodo` e `sec:custo-estimado`, que nascem no B16.

**Análise de sensibilidade** (diferença média por categoria entre políticas, mesmas 12 execuções,
sem nova coleta): com escrita de cache gratuita as políticas empatam (US$ 0,02 a favor de
`artifact_boundary`); sem cache, `artifact_boundary` seria US$ 1,20 mais barata por execução;
variando só a leitura de cache, a ordem se inverte em torno de US$ 0,71/M, 7 vezes o atual (com
medianas, cerca de 20 vezes). Conclusão: a inversão da H1 é propriedade da interação entre política
e cache de prompt, e o raciocínio da H1 vale num regime sem cache.

**Achado na verificação das fontes**: no `references.bib`, `Zhang2025` é arXiv 2602.09447
(fev/2026) e `Taghavi2025` é arXiv 2604.05278 (abr/2026); os anos estão como 2025.

---

## 31. B16: capítulo de método e dois sentidos de "harness"

Capítulo em `capitulos/metodo-experimento.tex`. Compila junto com o de resultados sem erro,
sem overfull e sem referência indefinida.

**Decisão terminológica**: a fundamentação define harness como a camada que converte o modelo em
agente, e a literatura recente usa o mesmo sentido (Guo2026, arXiv 2606.20683: infraestrutura de
execução que envolve o modelo e realiza o laço fechado do agente). Por essa definição, o Claude
Code é o harness do agente. A entrada 1 deste diário dizia "Claude Code como runtime, não como
harness", o que contradiz a definição adotada. O texto passa a distinguir **harness do agente**
(Claude Code) de **harness experimental** (`sdd-harness`, no sentido de harness de avaliação, como
o SWE-bench, Jimenez2024).

**Referências acrescentadas ao `references.bib`**: `Guo2026` e `Jimenez2024`.

**Inconsistências do protocolo registradas, sem alterar o protocolo**:
- A seção 4.4 lista "Spec Kit: versão única" como constante, mas o harness não usa o Spec Kit;
  as fases seguem o fluxo SDD com prompts próprios. O texto diz isso explicitamente.
- A seção 8.3 prevê gate humano sobre amostra de execuções. Não há registro de que tenha sido
  feito; pendente de decisão do autor.
- As seções 5.2 e 12 citam `config/pricing.yaml` e `config/experiment.yaml`; os arquivos reais são
  `.json`.

---

## 32. Protocolo 1.1: errata de redação

Spec Kit retirado das constantes (nunca foi usado; a constante real são os prompts congelados) e
extensões `.yaml` corrigidas para `.json`. Errata tabelada na seção 14 do protocolo. Nada muda no
desenho nem no fingerprint. O gate humano da seção 8.3 segue pendente, a cargo do autor.

---

## 33. Texto da dissertação montado (B13, B14, B15, B17, B18 parcial)

Arquivos novos, sem alterar os da qualificação: `introducao-dissertacao.tex`,
`fundamentacao-dissertacao.tex`, `trabalhos-relacionados.tex`, `conclusoes-dissertacao.tex`,
`apendices-dissertacao.tex` e `main-dissertacao.tex`. Pré-textuais e pós-textual da dissertação
editados, com os originais guardados em `Claude outputs/`. Treze referências novas no `.bib`,
todas conferidas na fonte.

**Rastreabilidade verificada**: 11 execuções registram `03e88c5-dirty` e uma registra `16346f6`.
`git diff` entre os dois e contra o HEAD, restrito a config, prompts, tasks, src e templates, é
vazio; a diferença está só em `docs/` e `scripts/`. O "dirty" era o diário.

**Achado para o gate humano**: na aplicação `chamados` da execução `2486f040`, a coluna de ações
da tabela fica cortada em janela de 1.280 px. O juiz deu nota máxima em `interface_web`. Primeiro
caso concreto de divergência entre juiz e inspeção, registrado no apêndice de prints.

**Pendências do autor**: gate humano (protocolo 8.3), URL pública do repositório com o commit
congelado, agradecimentos, dedicatória, folha de aprovação e ficha catalográfica.

---

## 34. Pendências registradas e B20 planejado

a lista interna de pendências passa a ser a lista viva do que falta, com o gate humano no topo como
bloqueante e o roteiro de execução. O plano do B20, depois incorporado ao protocolo na errata 1.2, especifica a extensão com uma tarefa
maior (`inscricoes`) como experimento 2, sem tocar em `src`, `prompts` ou `templates`.

**Dado usado no orçamento**: o limite de 5 horas foi atingido depois de cerca de 16,8 milhões de
tokens numa janela (sete execuções seguidas, com juiz). A regra de decisão após o
piloto foi fixada antes de qualquer dado do B20.

**Tag `matriz-v1`**: marca o commit que encerra o experimento 1, para que o B20 nunca se misture a
ele.

## 35. B20.2 concluído, tarefa `inscricoes`

**Entregue**: `tasks/inscricoes/task.md` (14 rotas, 8 regras), `acceptance.md` (26 critérios,
INS-01 a INS-26) e `eval/run.mjs`, no mesmo padrão das suítes do B7. Implementação de referência
em `docs/referencias/inscricoes/server.js`, **fora de `tasks/`** de propósito: `tasks/` entra no
fingerprint e o agente recebe o caminho absoluto de `TASK_DIR`.

**Validação da suíte**:
- Referência: 26/26 aprovados na nuvem (Node 22.23, express 4.21.2) e 26/26 na VM, sobre cópia
  de `templates/workspace` com `start` apontando para a referência.
- Mutação: 20 mutantes, ao menos um por regra (lote com fim inclusivo, idade só pelo ano,
  aniversário no dia, unicidade por evento, vagas com erro de um, promoção do último da fila,
  posição de espera sem recálculo, empate denso, empate ignorado, 404 trocado por 400 etc.).
  **20/20 mortos**, cada um acusado no critério esperado.

**Decisões**:
- Empate na classificação usa ranking de competição (1, 2, 2, 4), desempate da lista por `id`.
- Brecha de verificação é só `abertoEm`; idade não precisa de brecha, depende da data do evento.
- Cancelar inscrição com check-in é recusado (regra declarada, sem critério próprio).

**Config do experimento 2**: `tasks = ["inscricoes"]`, semente nova. Resto idêntico.
O fingerprint muda, como previsto; as 12 execuções seguem válidas sob a tag `matriz-v1`.

**Para o B20.5**: `b12.mjs` escolhe o experimento com mais execuções avaliadas; precisa de
`--exp <experiment_id>` para analisar o experimento 2.

**Próximo**: B20.3, piloto de 1 execução `full_history`, regra de decisão já fixada no plano.

## 36. B20.3 piloto e achado sobre o ambiente isolado

**Piloto** `a9f4ca6c` (inscricoes / full_history / rep 1, experimento `927619ef4495`, commit
`03292a6`): qa_approved em 1 rodada, **26/26 critérios**, juiz 2/2 nas cinco dimensões, 9 min.
Tokens do processo 2.352.988 (2.611.840 com juiz), custo recalculado US$ 1,50.

**Regra de decisão aplicada**: até 6 M, logo 3 repetições, 6 execuções. Nada mudou depois do
piloto (mesmo fingerprint, mesma célula), então ele **conta como execução válida**.

**Leitura honesta**: o enunciado é cerca de 2 vezes o da `biblioteca`, mas o custo subiu só
cerca de 17% (biblioteca full_history fica perto de 2,0 M). O teto de corretude provavelmente
se repete. A tarefa **não** será endurecida depois de ver o piloto: isso seria ajustar o
instrumento ao resultado. Teto repetido é resultado e vai para o texto como tal.

**Defeitos de `report.mjs`, sem efeito nos dados**: (1) o "custo reportado pela CLI" de US$ 4,017
é a soma dos valores cumulativos das fases em sessão retomada (0,245 + 0,473 + 0,606 + 1,193 +
1,500); o valor certo é o da última fase, 1,500, que fecha com o recalculado. Mesmo defeito que
o B12 corrigiu no `analyze.mjs`. (2) A comparação entre políticas mistura experimentos.

**Achado: o ambiente isolado não era o que o texto descreve.** O evento `system/init` das
execuções oficiais do experimento 1 (conferido em `8230d651`, `0471ac3b`, `2486f040`) e do piloto
do experimento 2 registra, idêntico em todas: CLI 2.1.337, **49 skills**, **7 plugins** (5
embutidos `cc-plugin-*` mais `design` e `cowork-plugin-management`, sincronizados da conta do
autor em `~/.claude-sdd-exp/plugins/synced/`), **8 servidores MCP** do plugin `design`, todos
`needs-auth` ou `failed`, e 25 ferramentas. Em duas fases `plan` (`0471ac3b` e `db19ad0f`), a lista
traz também 6 conectores da conta do autor, pendentes, sem nenhuma ferramenta carregada. As skills incluem as da conta do autor,
entre elas as pessoais de produção de conteúdo. A skill de desenvolvimento orientado por
especificação, a mais perigosa para um estudo de SDD, **não** aparece. A verificação anterior (18 skills, 5 plugins,
nenhum MCP) foi feita antes de a sincronização da conta popular o diretório isolado.

**Uso efetivo nas 12 execuções oficiais**: zero chamadas a `Skill` e zero a ferramenta MCP. A
única chamada a `Skill` do banco foi em `c127dd4b`, piloto não avaliado. Os 8 `ToolSearch` das
execuções oficiais foram todos `select:TaskStop`, ferramenta embutida da CLI.

**Consequências**:
1. Exposição, não uso: nenhum resultado muda, e o ambiente foi igual nas duas políticas.
2. O texto do método está **errado** e precisa ser corrigido (tabela do ambiente isolado em
   `capitulos/metodo-experimento.tex`).
3. Ameaça nova, que conversa com o mecanismo principal: a listagem de skills e plugins aumenta o
   prompt de sistema, e esse custo fixo é pago em cache creation **a cada sessão nova**. Como
   `artifact_boundary` abre mais sessões, parte da diferença de custo pode vir desse sobrecusto
   por sessão. Declarar como ameaça e, se der, estimar pelo cache creation da primeira chamada.
4. Para o experimento 2: **não mexer em `.claude-sdd-exp` nem nas skills da conta até a matriz
   acabar**, senão os dois experimentos deixam de ser comparáveis. Conferir o `init` de cada
   execução nova.

## 37. B20.4 e B20.5, matriz do experimento 2 concluída e analisada

**Matriz**: 6/6 execuções `done (qa_approved)`, experimento `a76425ad` (fingerprint
`927619ef4495`), todas com 1 rodada de QA, 26/26 critérios e juiz 2,00. Nenhuma repetição por
limite de uso, nenhuma compactação de contexto (zero `compact_boundary` nos transcripts).

**Análise**: `node scripts/b20.mjs`, saída em `docs/resultados/exp2/b20.md` e `execucoes.csv`.
O script reproduz exatamente os números do B12 para o experimento 1, o que valida a lógica.

| Métrica (mediana) | FH | AB | Diferença | p exato | δ Cliff |
| --- | --- | --- | --- | --- | --- |
| Tokens | 2.352.988 | 1.648.728 | −29,9% | 0,100 (2/20) | −1,00 |
| Cache read | 2.130.079 | 1.275.185 | −40,1% | 0,100 | −1,00 |
| Cache creation | 156.940 | 298.671 | +90,3% | 0,100 | +1,00 |
| Custo US$ | 1,500 | 2,071 | +38,0% | 0,100 | +1,00 |

**Limite do teste**: com 3 contra 3 há só 20 permutações, então o menor p bilateral possível é
0,100. Separação completa (δ = ±1) é o máximo que o desenho consegue mostrar. Reportar como
tamanho de efeito, sem chamar de significativo a 0,05.

**Leitura**:
1. **H3, sem suporte**: a diferença relativa de custo quase não muda com o porte (+41,7% no
   experimento 1, +38,0% no 2). A fronteira continua mais cara, e pelo mesmo mecanismo: cache
   creation praticamente dobra nas duas tarefas (+92,1% e +90,3%).
2. **O que muda com o porte é o volume**: a vantagem de tokens da fronteira vai de −7,1% (não
   detectável) para −29,9% (separação completa). Com mais turnos, `full_history` relê mais
   histórico; `artifact_boundary` cai em volume, e a sessão contínua cresce 16%.
3. **H4, rejeitada**: 100% de corretude nas 6. O teto se repete na tarefa maior, o que reforça a
   ameaça de construto em vez de resolvê-la.
4. **Custo escala bem abaixo do porte**: enunciado com o dobro de critérios, custo +25% (FH) e
   +22% (AB).
5. **Variância**: `db19ad0f` (FH rep 3) gastou 4,99 M tokens, o dobro das outras FH, sem
   compactação. O `implement` fez 40 chamadas com cerca de 66 k de contexto relido cada, contra
   cerca de 28 k nas outras. Em custo pesa pouco (US$ 2,00), porque cache read é barato. Mostra
   a instabilidade de volume da sessão contínua.

**Desvio de ambiente entre o piloto e o resto**: entre o piloto e a segunda execução, a sincronização da
conta reempacotou as 9 skills pessoais do autor de `anthropic-skills:x` para plugins `x:x`
(plugins 7 para 16, skills 49 para 49, mesmos nomes de base). O prompt inicial ficou igual: a
primeira chamada do `specify` tem 14.264 a 14.281 de cache creation e 11.006 de cache read nas
execuções conferidas, ou seja, no máximo 17 tokens de diferença. Zero chamadas a `Skill` no
experimento 2. O desvio é registrado e considerado desprezível.

**Dado para a ameaça do sobrecusto fixo por sessão**: a primeira chamada de toda sessão carrega
cerca de 25,3 k tokens (14,3 k criados e 11,0 k lidos) antes de qualquer trabalho. Isso é a base
para estimar quanto da diferença de cache creation vem do prompt de sistema.

**Próximo**: B20.6, seção "Extensão: tarefa de maior porte" em resultados e discussão.

## 38. Critérios divulgados como causa do teto e abertura da suíte oculta

**Constatação**: `acceptance.md` é entrada das fases Specify e QA (`prompts/specify.md`,
`prompts/qa.md`), e a suíte externa verifica exatamente esses critérios. A corretude de 100% é
conformidade com critérios conhecidos de antemão. A medida continua independente (código
determinístico, fora da sessão, sem acesso do modelo, e o modelo sem acesso a ela), mas a
divulgação explica ao menos parte do teto.

**Texto**: parágrafo "Critérios de aceite divulgados aos agentes" acrescentado em
`capitulos/resultados-experimento.tex`, Ameaças à validade, validade de construto, logo depois
de "Teto de corretude". Deixa claro que o modelo nunca avaliou a própria corretude: o QA agente
é processo e o juiz não mede corretude. Comentário `PENDENTE(suite-oculta)` para citar o
resultado depois. A compilação não foi verificada na VM, que não tem `abntex2`; compilar no Mac.

**Suíte oculta, passo 1**: `docs/suite-oculta/criterios.md`, com 38 critérios não divulgados
(12 `biblioteca`, 12 `chamados`, 14 `inscricoes`), todos derivados do `task.md`, em quatro
categorias (R regra explícita, B borda, V validação, P persistência). Medida principal é R e B,
25 critérios. Hipóteses H5 e H6 registradas **antes** de qualquer execução da suíte. Status:
aguardando revisão do autor; nada roda antes disso.

## 39. Suíte oculta, passos 2 e 3 (construção e validação)

**Decisões da revisão**: o autor delegou as quatro decisões pendentes de `criterios.md`. Tomadas:
OC-BIB-06 rebaixado de R para V (leitura "só ativos" é defensável); V e P como medida
secundária em tabela própria; 29/02 fora; referências reescritas. Medida principal: 24 critérios.

**Referências do B7 não preservadas**: este diário registra que existiram e passaram 12/12 e
14/14, mas os arquivos não estão em lugar nenhum de `~/Desktop/Mestrado`. Reescritas em
`docs/referencias/biblioteca/server.js` e `docs/referencias/chamados/server.js` e validadas
primeiro contra as suítes **divulgadas**: 12/12 e 14/14.

**Suítes ocultas** em `docs/suite-oculta/` (`lib.mjs`, `biblioteca.mjs`, `chamados.mjs`,
`inscricoes.mjs`). Mesmo mecanismo das divulgadas, mais reinício sem apagar o banco para a
categoria P. O servidor sobe em grupo de processos próprio e é encerrado pelo grupo.

**Validação**: 12/12, 12/12 e 14/14 nas referências. Mutação com um mutante por critério:
**38/38 mortos**, cada um acusado no critério alvo (`mutantes.mjs`).

**Teste de fumaça** numa execução real (`8230d651`, biblioteca/full_history), em cópia fora de
`runs/`, na VM: suíte completa sem erro de setup, reinício funcionando. O resultado dessa
execução **não** é tomado como dado; a rodada oficial é a do passo 4.

**Passo 4**: `node docs/suite-oculta/rodar.mjs`, no Mac, com o Node das execuções. Copia cada
workspace para pasta temporária (sem `data/app.db` e sem `.harness`), não altera `runs/`, salva
em `docs/resultados/suite-oculta/`.

**Achado lateral, sem efeito em dado**: as suítes divulgadas encerram o `npm` mas deixam o
`node` filho vivo depois da avaliação. Portas aleatórias evitaram colisão, mas é processo órfão
por execução. Não corrigir: as suítes divulgadas fazem parte do fingerprint.

## 40. Suíte oculta, passo 4 (aplicação)

`node docs/suite-oculta/rodar.mjs` no Mac, commit `1c4dbe7`: 18 execuções válidas, **100% na
medida principal e 100% na secundária em todas**, 684 verificações, zero reprovação, zero erro
de setup. Saída em `docs/resultados/suite-oculta/`.

**Hipóteses**: H5 rejeitada (nenhuma execução abaixo de 100%). H6 sem suporte (nenhuma
diferença entre as políticas). Vale H0.

**Leitura**: a divulgação do `acceptance.md` não explica o teto. As aplicações atendem ao
enunciado também nos pontos não divulgados. O teto passa a ser atribuído à classe de tarefas
diante do modelo: sem erro detectável por duas suítes independentes, uma delas não divulgada e
validada por mutação. Isso fortalece a afirmação "nenhuma perda de corretude detectável" e, ao
mesmo tempo, restringe sua validade a essa classe. Testar a H2 de verdade exige tarefa mais
difícil (repositório grande e em evolução), que fica como trabalho futuro.

**Texto**: o parágrafo "Critérios de aceite divulgados aos agentes" de
`resultados-experimento.tex` foi atualizado: saiu "explica ao menos parte do teto" e o
comentário `PENDENTE`; entrou o desenho, a validação e o resultado da suíte complementar.

## 41. B20.6 escrito, ambiente isolado corrigido no texto, prefixo medido

**Prefixo fixo por sessão** (`node scripts/prefixo.mjs`): a primeira chamada de cada fase de
uma sessão nova de AB escreve cerca de 12,5 k tokens no cache, contra cerca de 2,8 k numa fase
retomada de FH. Excesso mediano por execução: 39.668 tokens (exp. 1) e 39.123 (exp. 2), cerca de
US$ 0,16, ou seja, 32% e 27% da diferença mediana de custo. É limite superior do efeito do
ambiente carregado, porque o prefixo inclui também prompt de sistema e ferramentas. Mesmo
eliminando o prefixo inteiro, AB seguiria +28,5% e +27,6%. Direção e separação completa não
dependem do ambiente.

**Texto** (edições feitas por script com conferência de ocorrência única, testado em cópia):
- `metodo-experimento.tex`: linha "Ambiente da CLI isolado" e subseção "Ambiente isolado"
  reescritas; tabela `tab:ambiente-isolado` agora com três estados (pessoal, calibração,
  matriz efetiva), declara exposição sem uso e remete às ameaças.
- `resultados-experimento.tex`: nova seção `sec:res-extensao` ("Extensão: tarefa de maior
  porte": desenho, H3 e H4, regra do piloto, tabela `tab:extensao`, limite de p com 3+3,
  leitura); ameaça "Ambiente isolado incompleto" em validade interna, com os números do
  prefixo; validade externa com três tarefas; Síntese atualizada.
- `conclusoes-dissertacao.tex`: resposta à questão, contribuições (sem "isola o ambiente"),
  limitações e trabalhos futuros atualizados com o experimento 2 e a suíte oculta.
Compilação não verificada na VM (sem `abntex2`); compilar no Mac.

---

## 42. Gate humano concluído

Executado o gate previsto no protocolo, seção 8.3, seguindo o roteiro da seção 1 de
a lista interna de pendências. Seis execuções conferidas manualmente pelo avaliador, uma por célula de
política × tarefa nos dois experimentos.

| Execução | Tarefa / política | Critérios | Manual | Suíte | Divergência |
| --- | --- | --- | --- | --- | --- |
| `8230d651` | biblioteca / full_history | 12 | 12 de 12 | 12 de 12 | nenhuma |
| `0471ac3b` | biblioteca / artifact_boundary | 12 | 12 de 12 | 12 de 12 | nenhuma |
| `e25384c5` | chamados / full_history | 14 | 14 de 14 | 14 de 14 | nenhuma |
| `2486f040` | chamados / artifact_boundary | 14 | 14 de 14 | 14 de 14 | nenhuma |
| `a9f4ca6c` | inscricoes / full_history | 26 | 26 de 26 | 26 de 26 | nenhuma |
| `b35a6dd3` | inscricoes / artifact_boundary | 26 | 26 de 26 | 26 de 26 | nenhuma |

**104 critérios conferidos à mão, nenhuma divergência.** A interface de cada execução foi
inspecionada em 1.280 px e em janela larga, sem problema relatado.

**Método da conferência**: aplicação subida a partir de `runs/<id>/` com `npm start` em porta
livre e banco vazio, critérios percorridos por `curl` na ordem de
`tasks/<tarefa>/acceptance.md`, interface aberta no navegador. As duas execuções de `inscricoes`
tiveram verificação prévia assistida por script, na VM Linux da própria máquina, com resultado
idêntico ao da conferência humana; a distinção entre as duas verificações está registrada em
`docs/GATE-HUMANO.md` e deve aparecer no texto.

**O que o gate sustenta**: a suíte externa mede o que se pretendia medir, nas seis execuções
amostradas. Isso a sustenta como oráculo da corretude e responde à crítica do Netto sobre QA
humano no gate final.

**O que o gate não sustenta**: ausência de defeito. A conferência humana percorreu os mesmos
critérios finitos da suíte, então a concordância indica fidelidade da medição, não esgotamento da
qualidade. A ressalva vai para Ameaças à validade, validade de construto, junto com o teto de
corretude de 100%.

**Incidentes de operação, sem efeito sobre os dados**: variável de shell vazia produzindo `404`
por rota inexistente em BIB-08 e BIB-09; erro de quoting no roteiro enviando texto literal em vez
do valor da variável nas inscrições, corrigido e validado com os 80 corpos JSON renderizados e
checados antes da execução. Ambos registrados em `docs/GATE-HUMANO.md`.

**Pendência aberta**: a lista interna de pendências registrava, antes do gate, corte da coluna de ações da
tabela em 1.280 px na execução `2486f040`, com prints em `docs/resultados/fig/print-chamados*.jpg`
e nota 2 de 2 do juiz em `interface_web`. O avaliador conferiu e não relatou o corte. A
contradição precisa ser resolvida contra os prints antes de escrever o apêndice.

## 43. Anotação de corte de layout retirada e texto do gate escrito

**Correção de registro.** A anotação de a lista interna de pendências que afirmava corte da coluna de
ações da tabela em 1.280 px na execução `2486f040` estava **errada**. No gate o avaliador
conferiu a interface em 1.280 px e em janela maximizada e não há corte, a tabela aparece
completa. A anotação havia sido feita antes do gate, por leitura do print largo, e nunca foi
confirmada por conferência. Retirada de a lista interna de pendências e resolvida em `GATE-HUMANO.md`.

**Consequência para o texto, declarada aqui para não se perder**: a nota da figura
`fig:print-chamados` usava esse corte como exemplo de defeito de layout não detectado pelo juiz,
que deu 2 de 2 em `interface_web`. O exemplo não existe. A nota foi reescrita e o trabalho fica
sem contraexemplo próprio sobre o juiz, restando o argumento geral em Ameaças à validade (juiz do
mesmo modelo, juiz não avalia corretude). Isso enfraquece o argumento, e é o que os dados
sustentam.

**Alterações no texto da dissertação:**

- `capitulos/apendices-dissertacao.tex`: comentário `PENDENTE` do gate removido do cabeçalho;
  nota da figura `fig:print-chamados` reescrita, citando a conferência em 1.280 px sem transbordo;
  nova `\section{Gate humano}` (`sec:gate-humano`) no capítulo Rastreabilidade e reprodução, com a
  tabela `tab:gate-humano` das seis execuções, 104 critérios, nenhuma divergência, a distinção
  entre conferência manual e verificação assistida por script, e a ressalva de que concordância
  não demonstra ausência de defeito. Comentário `PENDENTE` do gate removido.
- `capitulos/resultados-experimento.tex`: parágrafo **Gate humano sobre a suíte de aceite** em
  Ameaças à validade, validade de construto, entre os critérios divulgados aos agentes e o ciclo
  de correção não exercitado.
- `docs/GATE-HUMANO.md`: linha de interface da `8230d651` fechada como aprovada nas duas
  larguras, conforme relato do avaliador, e bloco "Pendente nesta execução" substituído.

**Pendência que permanece**: comentário `PENDENTE` do endereço público do repositório com o commit
congelado, em `apendices-dissertacao.tex`. E o slide do gate humano, que fica para o B19, deck da
defesa, já que o deck em `apresentacao/` é o da qualificação.

**Não compilei o LaTeX**: a VM Linux usada aqui não tem `abntex2.cls`. Conferir o build na máquina
antes de fechar.

## 44. Correções do texto a partir da revisão (achados A1, A3, A4, A6, A8 e A9)

Revisão completa registrada num relatório interno de achados. Corrigidos os cinco achados mais
graves, a pedido do autor. Nenhum dado, script ou item do fingerprint foi alterado.

- **Resumo e abstract** (`2-pretextual_dissertacao.tex`): passam a incluir o experimento 2, a
  suíte complementar e o gate humano; "ambiente isolado da configuração pessoal do autor" saiu,
  porque a tabela `tab:ambiente-isolado` mostra o contrário; o próximo passo passa a ser
  "repositórios existentes" no lugar de "tarefas maiores", que já foram testadas; nomes das políticas
  em `\texttt`.
- **Critério de leitura de H1**: o protocolo, seção 10, considerava H1 compatível com corretude
  não inferior e mediana de tokens menor, sem custo. Pelo critério literal, H1 seria compatível.
  Parágrafo novo em `sec:res-questao` confronta o critério e explica que a rejeição vem da parte
  de custo do enunciado. Errata 1.2 do protocolo, seção 15.
- **Material de reprodução** (`apendices-dissertacao.tex`): saiu a comparação com uma "versão
  publicada" que não existe. Ela foi trocada pela comparação com a tag `matriz-v1`, conferida na revisão: `git diff 03e88c5 matriz-v1` e `git diff 16346f6 matriz-v1`, restritos a config, prompts,
  tasks, src e templates, são vazios. Banco, manifestos e runs passam a ser descritos como fora do
  controle de versão, com novo comentário `PENDENTE` sobre onde serão depositados.
- **"684 verificações" corrigido para 228 avaliações de critério.** A entrada deste diário sobre a aplicação da suíte oculta registra 684, mas `docs/resultados/suite-oculta/resultados.json` tem 18 execuções e
  228 resultados de critério (72 + 72 + 84), e nenhum script conta "verificações". O valor 684 do
  diário fica como está, por ser registro histórico, e é declarado aqui como sem origem rastreável.
- **Método** (`metodo-experimento.tex`): seções novas para o experimento 2 (`sec:met-exp2`) e, em
  `sec:avaliacao`, para a suíte complementar e o gate humano. Em Resultados, o desenho do
  experimento 2 foi reduzido a uma remissão e ao resultado do piloto.
- **Hipóteses**: H3 a H6 entram na tabela `tab:hipoteses`, com veredito; H5 e H6 passam a ser
  nomeadas no texto (H5 rejeitada, H6 sem suporte, como registrado na entrada sobre a aplicação da suíte oculta).

**Não compilei o LaTeX**: a VM não tem `abntex2.cls`. Conferir o build no Mac.

## 45. Fechamento da revisão do texto

A pedido do autor, corrigidos os demais achados da revisão interna que não
dependem dele. Nenhum dado nem item do fingerprint alterado.

**Achado novo durante a correção: duas definições de duração.** `b12.mjs` mede a duração pelo
relógio da execução (`ended_at - started_at`), e `b20.mjs` somava `duration_ms` das fases. As
duas excluem o juiz (conferido no banco: o relógio termina antes da fase `judge`, e as duas
medidas diferem em no máximo 1 s por execução). `b20.mjs` passou a usar a mesma definição do
`b12.mjs`. Efeito: a mediana de duração de `full_history` no experimento 2 passa de 467 para
468 s, e a do experimento 1 na tabela `tab:extensao` passa de 320/369 para 321/370, igual à
`tab:comparacao-politicas`. Diferenças percentuais e delta de Cliff não mudam.

**Achado novo: confronto com Salim et al. comparava grandezas diferentes.** O texto comparava os
59,4% de **tokens** da revisão de código no ChatDev com 21% a 27% do **custo** do QA aqui. Em
tokens, somadas as execuções, o QA responde por 37,0% (`full_history`) e 36,6%
(`artifact_boundary`). Novo script `scripts/participacao_qa.py`. Em custo, pela mesma soma,
18,2% e 22,2%; o texto de custo por fase continua usando a mediana de cada fase (21% e 27%), agora
dito explicitamente.

**Scripts novos ou alterados (só `scripts/`)**:
- `sensibilidade.py`: análise de sensibilidade à tarifação, que até aqui só existia neste
  diário. Reproduz os valores do texto: −0,018; −1,196; limiar 0,708 (7,1 vezes); com medianas,
  1,992 (19,9 vezes).
- `participacao_qa.py`: participação do QA em tokens e custo.
- `b12.mjs` e `figuras_b12.py`: rótulos das tabelas e figuras passam a usar `full_history` e
  `artifact_boundary` (em `\texttt` no LaTeX) e "leitura de cache" e "escrita de cache". Tabelas
  regeneradas; números conferidos idênticos aos anteriores. Figuras regeneradas na VM, com a
  mesma fonte (DejaVu Sans); conferidas visualmente.
- `b20.mjs`: duração pelo relógio da execução, como acima.

**Texto**:
- Introdução: hipóteses H3 a H6, três aplicações, objetivo 2 sem "isolada", quatro
  contribuições (entra a suíte de critérios não divulgados; "isola o ambiente" virou "controla e
  registra o ambiente"), 1,5% passa a ser "tokens de saída", e parágrafo de escopo com o que
  ficou fora por decisão de desenho: humano no loop, comparação com equipe humana, Spec Kit e
  OpenSpec, rastreabilidade regulatória.
- Trabalhos relacionados: linha "Este trabalho" com 3 tarefas, 2 experimentos e 18 execuções;
  "três condições" virou "quatro".
- Método: reconciliação de 0,14% do piloto dita como feita com a tarifa do Sonnet 4.6, validando
  só o TTL de uma hora; juiz LLM com referência nova, `Zheng2023` (NeurIPS 2023, Datasets and
  Benchmarks; viés de autopreferência).
- Resultados: 27 execuções no banco; H0 sem "rejeitada" para medidas só indicativas; quatro
  afirmações enfraquecidas para o que o dado sustenta; rótulos de cache em português na
  `tab:extensao`; leitura de cache de `artifact_boundary` "caiu 18,9%" no lugar de "não cresceu";
  validade de conclusão com o limite de p do experimento 2.
- Conclusões: regime sem cache em vez de "agentes atuais"; vantagens não medidas da fronteira
  declaradas como tais; Salim citado por tokens, não por custo.
- Apêndices: tabela das 6 execuções do experimento 2 (`tab:execucoes-exp2`), critérios INS-01 a
  INS-26 em duas tabelas, identidade do experimento 2 (`927619ef4495`, commit `03292a6`),
  "onze com o commit 03e88c5, dez com a marca modificada", gate com remissão à tabela e
  "sem problema relatado" no lugar de "sem transbordo" para todas.
- Pré-textuais: autor e palavras-chave na ficha; linhas de coorientador removidas.
- `references.bib`: anos de `Zhang2025` e `Taghavi2025` corrigidos para 2026 (chaves mantidas),
  identificadores arXiv em `Zhang2025`, `Taghavi2025` e `Rosa2026`; `Salim2026` como
  `@inproceedings` do MSR 2026; "Alex Pentland" como no arXiv; `Zheng2023` acrescentada; 17
  entradas removidas por não serem citadas em nenhum documento (dissertação, qualificação ou
  `abntex-exemplos.tex`).
- Protocolo: errata 1.2 completa (experimento 2, suíte complementar, motivos de parada, gate).

**Conferido nas fontes**: Taghavi e Bhavani atribuem o ganho à detecção precoce de erros de
contexto acumulados e reportam latência (texto completo do arXiv); as duas frases do capítulo de
trabalhos relacionados estavam corretas e ficaram.

**Não compilei o LaTeX**: sem `abntex2.cls` na VM nem no container. Conferir no Mac.
