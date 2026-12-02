import type {
  Message,
  StreamResult,
  ToolCall,
  Tool,
  Provider,
} from "../types.js";

export interface StreamParams {
  provider: Provider;
  model: string;
  messages: Message[];
  tools?: Tool[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  apiKey?: string | null;
}

export interface StreamChunk {
  type: "token" | "tool_calls" | "done" | "error" | "usage";
  content?: string;
  calls?: ToolCall[];
  stopReason?: "end_turn" | "tool_use" | "max_tokens" | "error";
  message?: string;
  tokensIn?: number;
  tokensOut?: number;
}

export interface StreamingProvider {
  id: string;
  stream(params: StreamParams): AsyncGenerator<StreamChunk>;
}

export function collectStream(
  stream: AsyncGenerator<StreamChunk>
): Promise<StreamResult> {
  const startedAt = Date.now();
  let text = "";
  let toolCalls: ToolCall[] = [];
  let stopReason: "end_turn" | "tool_use" | "max_tokens" | "error" = "end_turn";
  let tokensIn = 0;
  let tokensOut = 0;
  let error: string | null = null;

  return (async (): Promise<StreamResult> => {
    for await (const chunk of stream) {
      switch (chunk.type) {
        case "token":
          text += chunk.content ?? "";
          break;
        case "tool_calls":
          toolCalls = [...toolCalls, ...(chunk.calls ?? [])];
          stopReason = "tool_use";
          break;
        case "done":
          if (chunk.stopReason) stopReason = chunk.stopReason;
          break;
        case "usage":
          tokensIn = chunk.tokensIn ?? 0;
          tokensOut = chunk.tokensOut ?? 0;
          break;
        case "error":
          error = chunk.message ?? "unknown provider error";
          stopReason = "error";
          break;
      }
    }
    if (error) {
      throw new Error(error);
    }
    return {
      text,
      toolCalls,
      usage: { inputTokens: tokensIn, outputTokens: tokensOut },
      latencyMs: Date.now() - startedAt,
      stopReason,
    };
  })();
}

export function toMessages(messages: Message[], provider: Provider): unknown {
  switch (provider.protocol) {
    case "anthropic":
      return messagesToAnthropic(messages);
    default:
      return messages;
  }
}

function messagesToAnthropic(messages: Message[]) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const rest = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role,
      content: m.content,
    }));
  return { system: system || undefined, messages: rest };
}

export async function* emptyStream(): AsyncGenerator<StreamChunk> {
  yield { type: "error", message: "no provider registered" };
}
