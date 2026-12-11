import { randomUUID, createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const id = (): string => randomUUID();

export const nowUtc = (): string => new Date().toISOString();

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Hash estavel do conteudo de uma pasta de prompts, para registrar no manifesto. */
export function hashDir(dir: string): string {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f, "utf8");
    h.update(readFileSync(join(dir, f), "utf8"), "utf8");
  }
  return h.digest("hex");
}

/**
 * Hash recursivo de uma arvore de arquivos, em ordem estavel.
 * Define a identidade do experimento junto com config e prompts: so o que afeta a
 * execucao entra. Documentacao, scripts de leitura e o diario de bordo ficam de fora,
 * de modo que escrever no diario nao invalida execucoes ja concluidas.
 */
export function hashTree(dir: string, extensoes?: string[]): string {
  const arquivos: string[] = [];
  const caminhar = (atual: string, prefixo: string): void => {
    for (const entrada of readdirSync(atual, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entrada.name.startsWith(".") || entrada.name === "node_modules") continue;
      const relativo = prefixo === "" ? entrada.name : `${prefixo}/${entrada.name}`;
      if (entrada.isDirectory()) caminhar(join(atual, entrada.name), relativo);
      else if (!extensoes || extensoes.some((e) => entrada.name.endsWith(e))) arquivos.push(relativo);
    }
  };
  caminhar(dir, "");
  const h = createHash("sha256");
  for (const relativo of arquivos) {
    h.update(relativo, "utf8");
    h.update(readFileSync(join(dir, relativo), "utf8"), "utf8");
  }
  return h.digest("hex");
}

/** Gerador deterministico (mulberry32), para aleatorizar a ordem das celulas de forma reproduzivel. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const rnd = seededRandom(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    if (!(key in vars)) throw new Error(`Variavel nao fornecida no prompt: ${key}`);
    return vars[key]!;
  });
}

export function truncate(text: string, max = 500): string {
  return text.length <= max ? text : text.slice(0, max) + "...";
}
