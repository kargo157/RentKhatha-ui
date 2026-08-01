import type { Request, Response, NextFunction } from "express";
import { z } from "zod";

const aiMessageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

const aiChatRequestSchema = z.object({
  messages: z.array(aiMessageSchema).min(1),
});

/**
 * Middleware to validate AI chat request body.
 * Ensures messages array is present and properly formatted.
 */
export function validateAIChatRequest(req: Request, res: Response, next: NextFunction): void {
  const parsed = aiChatRequestSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid message list" });
    return;
  }

  // Attach validated data to request for downstream handlers
  (req as any).validatedMessages = parsed.data.messages;
  next();
}

/**
 * Middleware to check if ANTHROPIC_API_KEY is configured.
 * Returns early if not configured instead of letting it fail downstream.
 */
export function requireAIKey(req: Request, res: Response, next: NextFunction): void {
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({
      error: "ANTHROPIC_API_KEY not configured — the assistant needs a real key to answer.",
    });
    return;
  }

  next();
}
