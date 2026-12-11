"""Participacao da fase de QA nos tokens e no custo, somadas as execucoes de cada politica.

Le docs/resultados/fases.csv (gerado por scripts/b12.mjs, experimento 1). Usado no confronto
com Salim et al. (2026), que reportam participacao por etapa em tokens.
Uso: python3 scripts/participacao_qa.py
"""
import csv
from pathlib import Path
raiz = Path(__file__).resolve().parent.parent
rows = list(csv.DictReader(open(raiz / "docs/resultados/fases.csv", encoding="utf8")))
for pol in ("full_history", "artifact_boundary"):
    r = [x for x in rows if x["politica"] == pol]
    tok = sum(float(x["tokens"]) for x in r); qa_tok = sum(float(x["tokens"]) for x in r if x["fase"] == "qa")
    cus = sum(float(x["custo"]) for x in r); qa_cus = sum(float(x["custo"]) for x in r if x["fase"] == "qa")
    print(f"{pol:18} QA: {100 * qa_tok / tok:.1f}% dos tokens, {100 * qa_cus / cus:.1f}% do custo")
