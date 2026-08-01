import { API_BASE } from "./api";

export interface AIMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
}

export interface AIChatOptions {
  token: string;
  onChunk?: (chunk: string) => void;
  onError?: (error: Error) => void;
  signal?: AbortSignal;
}

/**
 * Stream AI chat response from backend.
 * Handles Server-Sent Events (SSE) from /api/ai/chat endpoint.
 * Supports both platforms: uses ReadableStream when available (native),
 * falls back to full text parsing for web.
 */
export async function streamAIChat(
  messages: AIMessage[],
  options: AIChatOptions
): Promise<string> {
  const { token, onChunk, onError, signal } = options;

  try {
    const res = await fetch(`${API_BASE}/api/ai/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ messages }),
      signal,
    });

    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error ?? `Request failed (${res.status})`);
    }

    let fullResponse = "";

    // Try to use ReadableStream for better streaming support (native platforms)
    const reader = (res.body as ReadableStream<Uint8Array> | null)?.getReader?.();

    if (reader) {
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;

          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          try {
            const evt = JSON.parse(payload);
            const delta = evt.delta ?? evt.text ?? evt.content ?? "";

            if (typeof delta === "string" && delta) {
              fullResponse += delta;
              onChunk?.(delta);
            }
          } catch {
            // Keep-alive or comment frame, skip
          }
        }
      }
    } else {
      // Fallback for platforms without ReadableStream support
      const text = await res.text();

      for (const line of text.split("\n")) {
        if (!line.startsWith("data:")) continue;

        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;

        try {
          const evt = JSON.parse(payload);
          const delta = evt.delta ?? evt.text ?? evt.content ?? "";

          if (typeof delta === "string" && delta) {
            fullResponse += delta;
            onChunk?.(delta);
          }
        } catch {
          // Skip
        }
      }
    }

    return fullResponse;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Request cancelled");
    }

    const err = error instanceof Error ? error : new Error("Unknown error");
    onError?.(err);
    throw err;
  }
}
