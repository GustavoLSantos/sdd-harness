# Instruções do projeto

Este repositório é o espaço de trabalho de uma execução controlada. Siga apenas o que o prompt
da fase atual pedir.

## Regras

- Produza exatamente o artefato que a fase pede, no caminho indicado. Nenhum arquivo extra.
- Não altere arquivos em `.sdd/` que outra fase produziu, salvo quando o prompt pedir.
- Não crie `README.md`, documentação, Dockerfile, script de deploy nem configuração de CI.
- Não escreva testes automatizados: a verificação de aceite é externa a este repositório.
- Não instale dependência alguma. O `express` já está em `node_modules/`, em versão fixa, e o
  SQLite vem do módulo nativo `node:sqlite`. `npm install` de pacote novo é proibido.
- Você pode acrescentar o script `start` ao `package.json`, apontando para o arquivo de entrada
  que criar. Não altere o bloco `dependencies`.
- Não execute `git`: o versionamento é feito pelo processo que orquestra a execução.
- Ao terminar, responda de forma curta, só o que o prompt da fase pediu.
