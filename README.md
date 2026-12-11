# sdd-harness, experimento 1 (matriz-v1)

Estado do harness em que foram executadas as 12 execuções do experimento 1. Contém só os arquivos
que compõem o fingerprint do experimento e o mínimo para executá-lo. Documentação, análise e o
experimento 2 estão na versão final do repositório.

Para conferir o fingerprint (deve dar `39aa1322b145`):

```bash
node -e 'import("./src/config.ts").then(m => console.log(m.experimentFingerprint(require("fs").readFileSync("config/experiment.json", "utf8")).slice(0, 12)))'
```
