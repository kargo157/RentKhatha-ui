import { useState, useCallback, useRef } from "react";
import { streamAIChat, AIMessage } from "../lib/aiClient";
import { loadToken } from "../lib/api";

export interface UsAIChatState {
  messages: AIMessage[];
  input: string;
  streaming: boolean;
  error: string | null;
}

export interface UseAIChatActions {
  setInput: (input: string) => void;
  send: () => Promise<void>;
  clearError: () => void;
  clearMessages: () => void;
  cancelStreaming: () => void;
}

/**
 * Custom hook for managing AI chat state and streaming.
 * Handles message history, input, loading state, and error management.
 *
 * @returns [state, actions] - Current chat state and control functions
 */
export function useAiChat(): [UsAIChatState, UseAIChatActions] {
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const send = useCallback(async () => {
    const question = input.trim();
    if (!question || streaming) return;

    const next: AIMessage[] = [...messages, { role: "user", content: question }];
    setMessages(next);
    setInput("");
    setError(null);
    setStreaming(true);

    abortControllerRef.current = new AbortController();

    try {
      const token = await loadToken();
      if (!token) {
        throw new Error("Not authenticated");
      }

      let assistant = "";
      setMessages([...next, { role: "assistant", content: "" }]);

      const response = await streamAIChat(next, {
        token,
        onChunk: (chunk) => {
          assistant += chunk;
          setMessages([...next, { role: "assistant", content: assistant }]);
        },
        onError: (err) => {
          setError(err.message);
        },
        signal: abortControllerRef.current.signal,
      });

      if (!response) {
        setMessages([...next, { role: "assistant", content: "(No response received.)" }]);
      }
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : "The assistant hit an error.";
      setError(errorMsg);
      if (messages.length === 0) {
        setMessages(next);
      }
    } finally {
      setStreaming(false);
      abortControllerRef.current = null;
    }
  }, [input, messages, streaming]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setInput("");
    setError(null);
  }, []);

  const cancelStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setStreaming(false);
    }
  }, []);

  return (
    [
      { messages, input, streaming, error },
      { setInput, send, clearError, clearMessages, cancelStreaming },
    ]
  );
}
