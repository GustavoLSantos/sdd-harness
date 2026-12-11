import { execFileSync } from "node:child_process";

let cache: Set<string> | null = null;

/**
 * Le as flags que ESTA versao da CLI aceita, em vez de assumir pela documentacao.
 * Flag ausente nao derruba a execucao: o harness registra a ausencia e segue sem ela.
 */
export function supportedFlags(): Set<string> {
  if (cache) return cache;
  let help = "";
  try {
    help = execFileSync("claude", ["--help"], { encoding: "utf8" });
  } catch {
    try {
      help = execFileSync("claude", ["-p", "--help"], { encoding: "utf8" });
    } catch {
      help = "";
    }
  }
  const found = new Set<string>();
  for (const match of help.matchAll(/--[a-zA-Z][\w-]*/g)) found.add(match[0]);
  cache = found;
  return found;
}

export function supports(flag: string): boolean {
  const flags = supportedFlags();
  // Help vazio (CLI nao respondeu): assume suporte so ao conjunto minimo e estavel.
  if (flags.size === 0) {
    return ["-p", "--output-format", "--verbose", "--model", "--resume"].includes(flag);
  }
  return flags.has(flag);
}

export function helpSummary(): string {
  const flags = [...supportedFlags()].sort();
  return flags.length === 0 ? "indisponivel" : flags.join(" ");
}
