#!/usr/bin/env python3
"""
B12: figuras do capitulo de resultados, a partir de docs/resultados/*.csv (gerados por b12.mjs).
Saida: docs/resultados/fig/*.pdf (LaTeX) e *.png (revisao).
Uso: python3 scripts/figuras_b12.py
"""
import csv, os, statistics as st
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FuncFormatter

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RES = os.path.join(RAIZ, "docs", "resultados")
FIG = os.path.join(RES, "fig")
os.makedirs(FIG, exist_ok=True)

POL = ["full_history", "artifact_boundary"]
ROT = {"full_history": "full_history", "artifact_boundary": "artifact_boundary"}
COR = {"full_history": "#257de0", "artifact_boundary": "#f47230"}
HATCH = {"full_history": "", "artifact_boundary": "///"}
TEXTO, TEXTO2, GRADE = "#191919", "#666666", "#e6e6e6"
MARCA = {"biblioteca": "o", "chamados": "s"}

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": TEXTO2, "axes.labelcolor": TEXTO,
    "xtick.color": TEXTO2, "ytick.color": TEXTO2, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRADE, "grid.linewidth": 0.6, "axes.axisbelow": True,
    "hatch.linewidth": 0.6, "pdf.fonttype": 42,
})
br = lambda d: FuncFormatter(lambda v, _: f"{v:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", "."))

def ler(nome):
    with open(os.path.join(RES, nome), newline="") as f:
        return list(csv.DictReader(f))

ex = ler("execucoes.csv")
fa = [f for f in ler("fases.csv") if f["fase"] != "judge"]

def salvar(fig, nome):
    for ext in ("pdf", "png"):
        fig.savefig(os.path.join(FIG, f"{nome}.{ext}"), dpi=200, bbox_inches="tight")
    plt.close(fig)

# ---------------------------------------------------------------- 1. tokens contra custo, por execucao
fig, eixos = plt.subplots(1, 2, figsize=(6.3, 2.9))
for ax, chave, titulo, fmtd, esc in [
    (eixos[0], "tokens", "Tokens totais (milhões)", 1, 1e6),
    (eixos[1], "custo", "Custo estimado (US$)", 2, 1),
]:
    for i, p in enumerate(POL):
        linhas = [e for e in ex if e["politica"] == p]
        vals = [float(e[chave]) / esc for e in linhas]
        for j, e in enumerate(linhas):
            dx = (j % 3 - 1) * 0.07 + (0.035 if e["tarefa"] == "chamados" else -0.035)
            ax.scatter(i + dx, float(e[chave]) / esc, s=34, marker=MARCA[e["tarefa"]], color=COR[p],
                       edgecolor="white", linewidth=1.0, zorder=3)
        m = st.median(vals)
        ax.hlines(m, i - 0.25, i + 0.25, color=TEXTO, linewidth=1.4, zorder=4)
        ax.text(i + 0.28, m, br(fmtd)(m, None), va="center", ha="left", fontsize=8, color=TEXTO)
    ax.set_xticks([0, 1], [ROT[p] for p in POL])
    ax.set_xlim(-0.5, 1.75)
    ax.yaxis.set_major_formatter(br(fmtd))
    ax.set_title(titulo, fontsize=9, color=TEXTO, loc="left")
    ax.grid(axis="x", visible=False)
eixos[1].set_ylim(bottom=0)
eixos[0].set_ylim(bottom=0)
h = [plt.Line2D([], [], marker=MARCA[t], linestyle="", color=TEXTO2, markersize=6, label=t) for t in MARCA]
h.append(plt.Line2D([], [], color=TEXTO, linewidth=1.4, label="mediana"))
fig.legend(handles=h, loc="lower center", ncol=3, frameon=False, bbox_to_anchor=(0.5, -0.06), fontsize=8)
fig.tight_layout(rect=(0, 0.05, 1, 1))
salvar(fig, "fig-tokens-custo")

# ---------------------------------------------------------------- 2. composicao: tokens contra custo
CAT = [("cache_read", "Leitura de cache", "#257de0", ""), ("cache_creation", "Escrita de cache", "#f47230", "///"),
       ("saida", "Saída", "#00b894", "...")]
fig, eixos = plt.subplots(1, 2, figsize=(6.3, 2.2), sharey=True)
for ax, base, titulo in [(eixos[0], "", "% dos tokens"), (eixos[1], "custo_", "% do custo")]:
    for i, p in enumerate(POL):
        linhas = [e for e in ex if e["politica"] == p]
        tot = {k: sum(float(e[base + k]) for e in linhas) for k, *_ in CAT}
        tot_all = sum(float(e[base + "entrada"]) for e in linhas) + sum(tot.values())
        esq = 0
        for k, nome, cor, ht in CAT:
            w = 100 * tot[k] / tot_all
            ax.barh(i, w - 0.6, left=esq + 0.3, height=0.55, color=cor, hatch=ht, edgecolor="white", linewidth=0)
            if w >= 7:
                ax.text(esq + w / 2, i, f"{w:.0f}%", ha="center", va="center", fontsize=8,
                        color="white" if k == "cache_read" else TEXTO)
            esq += w
    ax.set_xlim(0, 100)
    ax.set_yticks([0, 1], [ROT[p] for p in POL])
    ax.invert_yaxis()
    ax.set_title(titulo, fontsize=9, color=TEXTO, loc="left")
    ax.grid(axis="y", visible=False)
    ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:.0f}%"))
h = [plt.Rectangle((0, 0), 1, 1, facecolor=c, hatch=ht, edgecolor="white", label=n) for _, n, c, ht in CAT]
fig.legend(handles=h, loc="lower center", ncol=3, frameon=False, bbox_to_anchor=(0.5, -0.1), fontsize=8)
fig.tight_layout(rect=(0, 0.08, 1, 1))
salvar(fig, "fig-composicao")

# ---------------------------------------------------------------- 3. custo por fase
FASES = ["specify", "plan", "tasks", "implement", "qa"]
fig, ax = plt.subplots(figsize=(6.3, 2.8))
larg = 0.36
for i, p in enumerate(POL):
    meds = []
    for j, f in enumerate(FASES):
        vals = [float(x["custo"]) for x in fa if x["politica"] == p and x["fase"] == f]
        m = st.median(vals); meds.append(m)
        x = j + (i - 0.5) * (larg + 0.04)
        ax.bar(x, m, width=larg, color=COR[p], hatch=HATCH[p], edgecolor="white", linewidth=0, zorder=2)
        ax.scatter([x] * len(vals), vals, s=9, color=TEXTO, alpha=0.55, zorder=3, linewidth=0)
        ax.text(x, max(vals) + 0.012, f"{m:.2f}".replace(".", ","), ha="center", va="bottom", fontsize=7, color=TEXTO)
ax.set_xticks(range(len(FASES)), FASES)
ax.yaxis.set_major_formatter(br(2))
ax.set_ylabel("Custo estimado por fase (US$)")
ax.grid(axis="x", visible=False)
h = [plt.Rectangle((0, 0), 1, 1, facecolor=COR[p], hatch=HATCH[p], edgecolor="white", label=ROT[p]) for p in POL]
h.append(plt.Line2D([], [], marker="o", linestyle="", color=TEXTO, alpha=0.55, markersize=3, label="execução"))
ax.legend(handles=h, loc="upper left", frameon=False, fontsize=8)
fig.tight_layout()
salvar(fig, "fig-custo-fase")

print("figuras em docs/resultados/fig/:", sorted(os.listdir(FIG)))
