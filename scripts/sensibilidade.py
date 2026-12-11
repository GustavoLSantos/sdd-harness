"""Analise de sensibilidade a tarifacao (secao Discussao, capitulo de resultados).

Le docs/resultados/execucoes.csv (gerado por scripts/b12.mjs, experimento 1) e reprecifica as
diferencas entre politicas por categoria de token, sem nova coleta. Nao altera o banco nem o CSV.

Uso: python3 scripts/sensibilidade.py
"""
import csv, json, statistics as st
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
rows = list(csv.DictReader(open(raiz / "docs/resultados/execucoes.csv", encoding="utf8")))
preco = json.load(open(raiz / "config/pricing.json", encoding="utf8"))["models"]["sonnet-5-5"]
pin, pout, pcr, pcc = preco["input"], preco["output"], preco["cache_read"], preco["cache_creation"]
cats = ["entrada", "saida", "cache_read", "cache_creation"]

def por(pol, k):
    return [float(r[k]) for r in rows if r["politica"] == pol]

print(f"Precos (US$/M): entrada {pin}, saida {pout}, leitura {pcr}, escrita {pcc}")
for nome, agg in (("media", st.mean), ("mediana", st.median)):
    d = {k: agg(por("artifact_boundary", k)) - agg(por("full_history", k)) for k in cats}
    atual = (d["entrada"] * pin + d["saida"] * pout + d["cache_read"] * pcr + d["cache_creation"] * pcc) / 1e6
    escrita_gratis = (d["entrada"] * pin + d["saida"] * pout + d["cache_read"] * pcr) / 1e6
    sem_cache = ((d["entrada"] + d["cache_read"] + d["cache_creation"]) * pin + d["saida"] * pout) / 1e6
    limiar = -(d["entrada"] * pin + d["saida"] * pout + d["cache_creation"] * pcc) / d["cache_read"]
    print(f"\n[{nome} por categoria] diferenca AB - FH, US$ por execucao (positivo = AB mais cara)")
    print(f"  tarifa atual            {atual:+.3f}")
    print(f"  escrita de cache gratis {escrita_gratis:+.3f}")
    print(f"  sem cache (tudo entrada){sem_cache:+.3f}")
    print(f"  limiar da leitura de cache que empata: US$ {limiar:.3f}/M ({limiar / pcr:.1f} vezes o atual)")
