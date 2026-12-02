import { ConfigSchema, Config, ProviderSchema, Provider } from "../types.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CONFIG_DIR = process.env.XDG_CONFIG_HOME
  ? path.join(process.env.XDG_CONFIG_HOME, "zephr")
  : path.join(os.homedir(), ".config", "zephr");

const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

const DEFAULT_PROVIDERS: Provider[] = [
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    apiKeyEnv: "OPENAI_API_KEY",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "o4-mini"],
    defaultModel: "gpt-4o",
    streaming: true,
    protocol: "openai",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    apiKeyEnv: "ANTHROPIC_API_KEY",
    models: ["claude-sonnet-4-5", "claude-opus-4", "claude-3-7-sonnet"],
    defaultModel: "claude-sonnet-4-5",
    streaming: true,
    protocol: "anthropic",
  },
  {
    id: "ollama",
    name: "Ollama (local)",
    baseUrl: "http://localhost:11434",
    apiKeyEnv: "",
    models: ["llama3.1:8b", "qwen2.5:7b", "deepseek-r1:7b"],
    defaultModel: "llama3.1:8b",
    streaming: true,
    protocol: "ollama",
  },
];

export const DEFAULT_CONFIG: Config = ConfigSchema.parse({
  agent: {
    name: "zephr",
    model: "gpt-4o",
    provider: "openai",
    temperature: 0.2,
    maxTokens: 8192,
    stream: true,
  },
  providers: DEFAULT_PROVIDERS,
  tools: {
    shell: true,
    read_file: true,
    write_file: true,
    edit_file: true,
    list_dir: true,
    grep: true,
    glob: true,
    web_fetch: true,
    git: true,
    schedule: true,
    subagent: true,
  },
  mcp: {
    configPath: path.join(CONFIG_DIR, "mcp.json"),
    servers: [],
  },
  sessions: {
    path: path.join(CONFIG_DIR, "sessions"),
    maxHistory: 200,
  },
  ui: {
    theme: "dark",
    wordWrap: false,
    syntaxHighlighting: true,
    statusBar: true,
    scrollback: 2000,
  },
});

function resolvePath(raw: string): string {
  if (raw.startsWith("~")) {
    return path.join(os.homedir(), raw.slice(1));
  }
  return path.resolve(raw);
}

function readConfigFile(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const yamlResult = safeParseYaml(trimmed);
    if (yamlResult) {
      return yamlResult;
    }
    throw new Error(
      `Config file at ${filePath} is not valid JSON. ` +
        "Fix the syntax or convert to JSON."
    );
  }
}

function safeParseYaml(text: string): Record<string, unknown> | null {
  if (!text.includes(":")) {
    return null;
  }
  if (text.includes("\n  ") || text.startsWith("- ")) {
    try {
      return JSON.parse(JSON.stringify(parseSimpleYaml(text)));
    } catch {
      return null;
    }
  }
  return null;
}

function parseSimpleYaml(text: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const stack: Array<{ key: string; obj: Record<string, unknown>; indent: number }> = [];
  stack.push({ key: "__root__", obj: result, indent: -1 });

  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) {
      continue;
    }
    const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
    const content = line.trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1].obj;
    const match = content.match(/^([^\s:]+):\s*(.*)$/);
    if (!match) {
      continue;
    }
    const [, key, rawVal] = match;
    if (rawVal === "" || rawVal === null) {
      const child: Record<string, unknown> = {};
      parent[key] = child;
      stack.push({ key, obj: child, indent });
    } else {
      parent[key] = coerceValue(rawVal);
    }
  }
  return result;
}

function coerceValue(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
  if (/^-?\d+\.\d+$/.test(raw)) return parseFloat(raw);
  if (raw.startsWith("[") && raw.endsWith("]")) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1).split(",").map((s) => s.trim());
    }
  }
  const stripped = raw.replace(/^['"]|['"]$/g, "");
  return stripped;
}

function deepMerge(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, val] of Object.entries(override)) {
    if (val !== null && typeof val === "object" && !Array.isArray(val) && typeof out[key] === "object" && out[key] !== null && !Array.isArray(out[key])) {
      out[key] = deepMerge(out[key] as Record<string, unknown>, val as Record<string, unknown>);
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function loadConfig(configPath?: string): Config {
  const fileConfig = readConfigFile(configPath ?? CONFIG_FILE);
  const envOverrides: Record<string, unknown> = {};

  if (process.env.ZEPHR_MODEL) {
    envOverrides.agent = { model: process.env.ZEPHR_MODEL };
  }
  if (process.env.ZEPHR_PROVIDER) {
    envOverrides.agent = { provider: process.env.ZEPHR_PROVIDER };
  }
  if (process.env.ZEPHR_TEMPERATURE) {
    envOverrides.agent = { temperature: parseFloat(process.env.ZEPHR_TEMPERATURE) };
  }
  if (process.env.ZEPHR_MAX_TOKENS) {
    envOverrides.agent = { maxTokens: parseInt(process.env.ZEPHR_MAX_TOKENS, 10) };
  }

  const merged = deepMerge(
    deepMerge(DEFAULT_CONFIG as unknown as Record<string, unknown>, fileConfig),
    envOverrides
  );

  const parsed = ConfigSchema.safeParse(merged);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid config:\n${issues}`);
  }

  const config = parsed.data;
  config.mcp.configPath = resolvePath(config.mcp.configPath);
  config.sessions.path = resolvePath(config.sessions.path);
  fs.mkdirSync(config.sessions.path, { recursive: true });
  fs.mkdirSync(CONFIG_DIR, { recursive: true });

  return config;
}

export function saveConfig(config: Config, configPath?: string): string {
  const target = configPath ?? CONFIG_FILE;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(config, null, 2) + "\n");
  return target;
}

export function resolveApiKey(provider: Provider): string | null {
  if (!provider.apiKeyEnv) {
    return null;
  }
  const key = process.env[provider.apiKeyEnv];
  return key ?? null;
}

export function findProvider(config: Config, id: string): Provider | null {
  return config.providers.find((p) => p.id === id) ?? null;
}

export function activeProvider(config: Config): Provider {
  const p = findProvider(config, config.agent.provider);
  if (!p) {
    throw new Error(
      `Provider "${config.agent.provider}" not found in config. ` +
        `Available: ${config.providers.map((x) => x.id).join(", ")}`
    );
  }
  return p;
}

export function ensureConfigDir(): string {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.mkdirSync(path.join(CONFIG_DIR, "sessions"), { recursive: true });
  return CONFIG_DIR;
}

export function configFilePath(): string {
  return CONFIG_FILE;
}

export { CONFIG_DIR };
