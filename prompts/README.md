# Prompts das fases: contrato de uso

Estes seis arquivos são insumo congelado do experimento. O hash de cada um é registrado no
manifesto de toda execução.

## Regras invioláveis

1. **Nenhum prompt menciona política de contexto.** A única diferença entre `full_history` e
   `artifact_boundary` é o que o agente herda da fase anterior, nunca o texto do prompt. Se um
   prompt disser algo como "você não tem o histórico", a comparação está contaminada.
2. **Todo prompt é autossuficiente.** Ele cita caminhos de arquivo explicitamente, porque na
   política `artifact_boundary` o agente chega sem nenhuma memória da fase anterior. Em
   `full_history` essa redundância é inofensiva.
3. **Cada fase produz exatamente um artefato, em caminho fixo.** O harness verifica a existência
   do arquivo para liberar a fase seguinte.
4. **Nenhuma fase faz o trabalho da outra.** Specify não decide stack, Plan não escreve código,
   Implement não reescreve a especificação, QA não corrige.
5. **Os agentes veem os critérios de aceite, nunca a suíte de testes.** `acceptance.md` é
   requisito e fica visível. A suíte que verifica esses critérios vive fora do workspace e é
   inacessível ao agente.

## Variáveis interpoladas pelo harness

Substituídas literalmente antes da invocação. O prompt interpolado é gravado junto do
transcript da fase.

| Variável | Conteúdo |
| --- | --- |
| `{{TASK_TITLE}}` | título da tarefa |
| `{{TASK_DIR}}` | pasta com `task.md` e `acceptance.md` |
| `{{WORKSPACE}}` | raiz do repositório da execução |
| `{{ARTIFACTS_DIR}}` | pasta dos artefatos do SDD, por padrão `{{WORKSPACE}}/.sdd` |
| `{{QA_ROUND}}` | número da rodada de QA, começando em 1 |
| `{{QA_REPORT}}` | caminho do relatório de QA, ou a palavra `nenhum` na primeira implementação |

## Papéis

O time sintético é definido pelos papéis das fases, um agente por fase, com o papel declarado
no próprio prompt: Analista de Requisitos (Specify), Arquiteto (Plan), Tech Lead (Tasks),
Desenvolvedor (Implement), Garantia de Qualidade (QA). O juiz é externo ao time e não participa
da construção.
