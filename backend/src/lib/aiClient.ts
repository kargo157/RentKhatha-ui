/**
 * Centralized AI client configuration for consistent setup across routes and tests.
 * This module provides reusable constants and configuration for TanStack AI.
 */

export const AI_CONFIG = {
  // Model selection - easy to update in one place
  MODEL: "claude-sonnet-4-5" as const,

  // System prompt for the assistant
  SYSTEM_PROMPT: `You are the "Ask your khata" assistant inside RentKhata, a rent-collection app.
You help the property owner understand their own portfolio: who owes rent,
how much, and drafting reminder messages. Only use the tools provided —
never invent figures. If a tool reports a tenant as "not_found" or
"ambiguous", say so plainly and ask the owner to clarify rather than
guessing. Keep replies short and concrete: lead with the number or name
that answers the question. All amounts are in Indian Rupees (₹).`,

  // Request timeout in milliseconds
  TIMEOUT_MS: 30000,

  // Keep-alive interval for long-running requests
  KEEPALIVE_INTERVAL_MS: 15000,
};

/**
 * Type-safe model reference for TanStack AI adapters
 */
export type AIModel = typeof AI_CONFIG.MODEL;

/**
 * Get the current AI model name
 */
export function getAIModel(): AIModel {
  return AI_CONFIG.MODEL;
}

/**
 * Get the system prompt
 */
export function getSystemPrompt(): string {
  return AI_CONFIG.SYSTEM_PROMPT;
}
