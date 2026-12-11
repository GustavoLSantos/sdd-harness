import { spawn } from "node:child_process";
import { createWriteStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import type { CallUsage, PhaseResult, Pricing, ResultUsage, ToolUse } from "./types.ts";
import { nowUtc } from "./util.ts";
import { supports } from "./capabilities.ts";

export interface InvokeOptions {
  prompt: string;
  cwd: string;
  model: string;
  allowedTools: string;
  permissionMode: string;
  timeoutMs: number;
  transcriptPath: string;
  resumeSessionId?: string | null;
  jsonSchema?: string | null;
  extraArgs?: string[];
  /** CLAUDE_CONFIG_DIR, quando o experimento roda em ambiente isolado. */
  configDir?: string | null;
}

/**
 * ATENCAO: os nomes de campo do stream-json podem variar entre versoes da CLI.
 * O parser abaixo e defensivo: grava o stream bruto antes de interpretar, aceita
 * caminhos alternativos de campo e registra divergencia em parseWarnings em vez de
 * quebrar a execucao. Valide contra uma execucao real antes de congelar o experimento.
 */
export async function invoke(opts: InvokeOptions, pricing: Pricing): Promise<PhaseResult> {
  // Base estavel em qualquer versao da CLI.
  const args = [
    "-p", opts.prompt,
    "--output-format", "stream-json",
    "--verbose",
    "--model", opts.model,
  ];
  const skipped: string[] = [];

  // Flags opcionais: so entram se a versao instalada as aceitar.
  const optional: [string, string | null][] = [
    ["--allowedTools", opts.allowedTools],
    ["--permission-mode", opts.permissionMode],
    ["--permission-prompts", "none"],
  ];
  for (const [flag, value] of optional) {
    if (value === null) continue;
    if (supports(flag)) args.push(flag, value);
    else skipped.push(flag);
  }

  if (opts.resumeSessionId) args.push("--resume", opts.resumeSessionId);
  if (opts.jsonSchema) {
    if (supports("--json-schema")) args.push("--json-schema", opts.jsonSchema);
    else skipped.push("--json-schema");
  }
  if (opts.extraArgs) args.push(...opts.extraArgs);

  const started = Date.now();
  const result: PhaseResult = {
    sessionId: null, calls: [], toolUses: [], totalTokens: 0, reportedCostUsd: 0,
    exitCode: null, timedOut: false, usageLimitHit: false, resultText: "",
    transcriptPath: opts.transcriptPath, parseWarnings: [], resultUsage: null, initEvent: null,
  };

  // Proveniencia: o argv exato de cada fase fica gravado ao lado do transcript.
  writeFileSync(
    opts.transcriptPath.replace(/\.jsonl$/, ".args.json"),
    JSON.stringify({
      args: args.map((a) => (a === opts.prompt ? "<prompt>" : a)),
      skipped,
      configDir: opts.configDir ?? null,
    }, null, 2),
    "utf8",
  );
  if (skipped.length > 0) {
    result.parseWarnings.push(`flags nao suportadas por esta CLI, ignoradas: ${skipped.join(", ")}`);
  }

  const child = spawn("claude", args, {
    cwd: opts.cwd,
    stdio: ["ignore", "pipe", "pipe"],
    env: opts.configDir
      ? { ...process.env, CLAUDE_CONFIG_DIR: opts.configDir }
      : { ...process.env },
  });
  active.add(child);

  const transcript = createWriteStream(opts.transcriptPath, { flags: "a" });
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

  const timer = setTimeout(() => {
    result.timedOut = true;
    child.kill("SIGINT");
    setTimeout(() => child.kill("SIGKILL"), 5000);
  }, opts.timeoutMs);

  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim().length === 0) continue;
    transcript.write(line + "\n");
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      result.parseWarnings.push(`linha nao-JSON ignorada: ${line.slice(0, 120)}`);
      continue;
    }
    handleEvent(event, result, pricing);
  }

  const exitCode = await new Promise<number | null>((res) => {
    child.on("close", (code) => res(code));
  });
  clearTimeout(timer);
  active.delete(child);
  transcript.end();

  result.exitCode = exitCode;
  // Avisos conhecidos e inofensivos da CLI nao viram registro de erro.
  const stderrRelevante = stderr
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .filter((l) => !l.startsWith("[mcp-sdk]"))
    .filter((l) => !l.includes("ExperimentalWarning"))
    .join("\n");
  if (stderrRelevante.length > 0) {
    result.parseWarnings.push(`stderr: ${stderrRelevante.slice(0, 1000)}`);
  }
  if (/usage limit|rate.?limit|limite de uso/i.test(stderr + result.resultText)) {
    result.usageLimitHit = true;
  }
  result.totalTokens = result.calls.reduce(
    (sum, c) => sum + c.inputTokens + c.outputTokens + c.cacheReadTokens + c.cacheCreationTokens, 0,
  );
  void started;
  return result;
}

function handleEvent(event: Record<string, unknown>, result: PhaseResult, pricing: Pricing): void {
  const type = typeof event.type === "string" ? event.type : "";
  const subtype = typeof event.subtype === "string" ? event.subtype : "";

  if (typeof event.session_id === "string" && !result.sessionId) {
    result.sessionId = event.session_id;
  }

  if (type === "system" && subtype === "init") {
    result.initEvent = JSON.stringify(event);
    return;
  }

  if (type === "system" && subtype === "api_retry") {
    result.parseWarnings.push(`api_retry: ${JSON.stringify(event.error ?? "")} attempt=${String(event.attempt ?? "")}`);
    return;
  }

  if (type === "assistant") {
    const message = event.message as Record<string, unknown> | undefined;
    if (!message) return;
    const usage = message.usage as Record<string, unknown> | undefined;
    const content = Array.isArray(message.content) ? (message.content as Record<string, unknown>[]) : [];
    const toolUses = content.filter((b) => b.type === "tool_use");

    for (const block of toolUses) {
      result.toolUses.push({
        ts: nowUtc(),
        toolName: typeof block.name === "string" ? block.name : "desconhecida",
        target: extractTarget(block.input),
      });
    }

    if (usage) {
      const model = typeof message.model === "string" ? message.model : "desconhecido";
      const call: CallUsage = {
        model,
        inputTokens: num(usage.input_tokens),
        outputTokens: num(usage.output_tokens),
        cacheReadTokens: num(usage.cache_read_input_tokens),
        cacheCreationTokens: num(usage.cache_creation_input_tokens),
        costUsd: 0,
        numToolUses: toolUses.length,
        ts: nowUtc(),
      };
      call.costUsd = calcCost(call, pricing);
      result.calls.push(call);
    } else {
      result.parseWarnings.push("evento assistant sem campo usage");
    }
    return;
  }

  if (type === "result") {
    const cost = event.total_cost_usd ?? event.cost_usd;
    if (typeof cost === "number") result.reportedCostUsd = cost;
    else result.parseWarnings.push("evento result sem total_cost_usd");
    if (typeof event.result === "string") result.resultText = event.result;
    if (event.is_error === true) result.parseWarnings.push("result marcado como erro pela CLI");
    result.resultUsage = extractResultUsage(event, typeof cost === "number" ? cost : null);
    if (result.resultUsage.inputTokens === null) {
      result.parseWarnings.push("evento result sem usage agregado reconhecivel; raw_json preservado");
    }
  }
}

/**
 * Le o uso agregado do evento final. Os nomes variam entre versoes da CLI
 * (usage, modelUsage, snake_case ou camelCase), por isso o evento inteiro
 * fica gravado em raw_json: nada se perde se um campo mudar de nome.
 */
function extractResultUsage(event: Record<string, unknown>, cost: number | null): ResultUsage {
  const out: ResultUsage = {
    inputTokens: null, outputTokens: null, cacheReadTokens: null,
    cacheCreationTokens: null, costUsdReported: cost, rawJson: JSON.stringify(event),
  };

  const pick = (obj: Record<string, unknown>, keys: string[]): number | null => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
    }
    return null;
  };

  const usage = event.usage as Record<string, unknown> | undefined;
  if (usage && typeof usage === "object") {
    out.inputTokens = pick(usage, ["input_tokens", "inputTokens"]);
    out.outputTokens = pick(usage, ["output_tokens", "outputTokens"]);
    out.cacheReadTokens = pick(usage, ["cache_read_input_tokens", "cacheReadInputTokens"]);
    out.cacheCreationTokens = pick(usage, ["cache_creation_input_tokens", "cacheCreationInputTokens"]);
  }

  // Quando a CLI reporta por modelo, soma os modelos.
  const modelUsage = (event.modelUsage ?? event.model_usage) as Record<string, unknown> | undefined;
  if (out.inputTokens === null && modelUsage && typeof modelUsage === "object") {
    let input = 0, output = 0, read = 0, creation = 0, seen = false;
    for (const entry of Object.values(modelUsage)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      seen = true;
      input += pick(e, ["input_tokens", "inputTokens"]) ?? 0;
      output += pick(e, ["output_tokens", "outputTokens"]) ?? 0;
      read += pick(e, ["cache_read_input_tokens", "cacheReadInputTokens"]) ?? 0;
      creation += pick(e, ["cache_creation_input_tokens", "cacheCreationInputTokens"]) ?? 0;
    }
    if (seen) {
      out.inputTokens = input; out.outputTokens = output;
      out.cacheReadTokens = read; out.cacheCreationTokens = creation;
    }
  }
  return out;
}

/** Mata todo processo da CLI ainda rodando. Usado no tratamento de interrupcao. */
const active = new Set<import("node:child_process").ChildProcess>();

export function killActive(): void {
  for (const child of active) {
    child.kill("SIGINT");
  }
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
}

function extractTarget(input: unknown): string | null {
  if (!input || typeof input !== "object") return null;
  const obj = input as Record<string, unknown>;
  for (const key of ["file_path", "path", "command", "pattern", "url", "notebook_path"]) {
    if (typeof obj[key] === "string") return obj[key] as string;
  }
  return null;
}

/** Custo recalculado a partir dos tokens, independente do que a CLI reporta. */
export function calcCost(call: CallUsage, pricing: Pricing): number {
  // Casa o padrao mais especifico primeiro: "sonnet-4-6" antes de "sonnet".
  const entry = Object.values(pricing.models)
    .filter((m) => call.model.toLowerCase().includes(m.match.toLowerCase()))
    .sort((a, b) => b.match.length - a.match.length)[0];
  if (!entry) return 0;
  const perMillion = (tokens: number, price: number): number => (tokens / 1_000_000) * price;
  return (
    perMillion(call.inputTokens, entry.input) +
    perMillion(call.outputTokens, entry.output) +
    perMillion(call.cacheReadTokens, entry.cache_read) +
    perMillion(call.cacheCreationTokens, entry.cache_creation)
  );
}
