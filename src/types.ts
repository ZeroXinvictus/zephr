import { z } from "zod";

export const ToolCategory = z.enum([
  "filesystem",
  "shell",
  "search",
  "web",
  "git",
  "media",
  "automation",
  "mcp",
]);

export const ToolSchema = z.object({
  name: z.string().min(1),
  category: ToolCategory,
  description: z.string().min(1),
  inputSchema: z.object({
    type: z.literal("object"),
    properties: z.record(z.any()),
    required: z.array(z.string()).optional(),
  }),
  permission: z.enum(["read", "write", "execute", "network"]).optional(),
});

export type Tool = z.infer<typeof ToolSchema>;

export const ProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  baseUrl: z.string(),
  apiKeyEnv: z.string(),
  models: z.array(z.string()).default([]),
  defaultModel: z.string(),
  streaming: z.boolean().default(true),
  protocol: z.enum(["openai", "anthropic", "ollama"]).default("openai"),
});

export type Provider = z.infer<typeof ProviderSchema>;

export const McpServerSchema = z.object({
  name: z.string(),
  url: z.string(),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  enabled: z.boolean().default(true),
});

export type McpServer = z.infer<typeof McpServerSchema>;

export const ConfigSchema = z.object({
  agent: z.object({
    name: z.string().default("zephr"),
    model: z.string().default("gpt-4o"),
    provider: z.string().default("openai"),
    temperature: z.number().min(0).max(2).default(0.2),
    maxTokens: z.number().int().positive().default(8192),
    stream: z.boolean().default(true),
    systemPrompt: z.string().optional(),
  }),
  providers: z.array(ProviderSchema).default([]),
  tools: z.record(z.boolean()).default({}),
  mcp: z.object({
    configPath: z.string().default("~/.config/zephr/mcp.json"),
    servers: z.array(McpServerSchema).default([]),
  }),
  sessions: z.object({
    path: z.string().default("~/.config/zephr/sessions"),
    maxHistory: z.number().int().positive().default(200),
  }),
  ui: z.object({
    theme: z.enum(["dark", "light"]).default("dark"),
    wordWrap: z.boolean().default(false),
    syntaxHighlighting: z.boolean().default(true),
    statusBar: z.boolean().default(true),
    scrollback: z.number().int().positive().default(2000),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

export const ToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  arguments: z.record(z.any()),
});

export type ToolCall = z.infer<typeof ToolCallSchema>;

export const ToolResultSchema = z.object({
  callId: z.string(),
  name: z.string(),
  content: z.string(),
  isError: z.boolean().default(false),
  durationMs: z.number().optional(),
});

export type ToolResult = z.infer<typeof ToolResultSchema>;

export const MessageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.string(),
  timestamp: z.string().optional(),
  toolCalls: z.array(ToolCallSchema).optional(),
  toolCallId: z.string().optional(),
  model: z.string().optional(),
});

export type Message = z.infer<typeof MessageSchema>;

export const StreamChunkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("token"), content: z.string() }),
  z.object({
    type: z.literal("tool_calls"),
    calls: z.array(ToolCallSchema),
  }),
  z.object({
    type: z.literal("done"),
    stopReason: z.enum(["end_turn", "tool_use", "max_tokens", "error"]),
  }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("usage"), tokensIn: z.number(), tokensOut: z.number() }),
]);

export type StreamChunk = z.infer<typeof StreamChunkSchema>;

export const StreamResultSchema = z.object({
  text: z.string(),
  toolCalls: z.array(ToolCallSchema).default([]),
  usage: z.object({
    inputTokens: z.number().default(0),
    outputTokens: z.number().default(0),
  }).default({ inputTokens: 0, outputTokens: 0 }),
  latencyMs: z.number().default(0),
  stopReason: z.enum(["end_turn", "tool_use", "max_tokens", "error"]).default("end_turn"),
  provider: z.string().optional(),
  model: z.string().optional(),
});

export type StreamResult = z.infer<typeof StreamResultSchema>;

export const SubagentTaskSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  agent: z.string().default("general"),
  status: z.enum(["pending", "running", "done", "error"]).default("pending"),
  result: z.string().optional(),
  error: z.string().optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
});

export type SubagentTask = z.infer<typeof SubagentTaskSchema>;

export const SessionSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  provider: z.string().optional(),
  model: z.string().optional(),
  messages: z.array(MessageSchema).default([]),
  context: z.record(z.string()).default({}),
});

export type Session = z.infer<typeof SessionSchema>;

export const AgentEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("session_created"), session: SessionSchema }),
  z.object({ type: z.literal("agent_start"), prompt: z.string() }),
  z.object({ type: z.literal("agent_token"), content: z.string() }),
  z.object({ type: z.literal("agent_done"), result: StreamResultSchema }),
  z.object({
    type: z.literal("tool_invoke"),
    name: z.string(),
    args: z.record(z.any()),
    callId: z.string(),
  }),
  z.object({
    type: z.literal("tool_result"),
    name: z.string(),
    content: z.string(),
    callId: z.string(),
    isError: z.boolean().default(false),
    durationMs: z.number().optional(),
  }),
  z.object({
    type: z.literal("subagent_spawn"),
    task: SubagentTaskSchema,
  }),
  z.object({
    type: z.literal("subagent_complete"),
    taskId: z.string(),
    result: z.string().optional(),
  }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);

export type AgentEvent = z.infer<typeof AgentEventSchema>;
