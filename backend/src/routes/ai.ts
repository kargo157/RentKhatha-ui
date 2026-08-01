import { Router } from "express";
import { chat, toServerSentEventsResponse } from "@tanstack/ai";
import { anthropicText } from "@tanstack/ai-anthropic";
import { buildOwnerTools } from "../services/aiTools.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateAIChatRequest, requireAIKey } from "../middleware/aiValidation.js";
import { getAIModel, getSystemPrompt } from "../lib/aiClient.js";

export const aiRouter = Router();

// POST /api/ai/chat   (owner only, requires ANTHROPIC_API_KEY)
// Follows TanStack AI's documented Express SSE pattern exactly: chat()
// returns an AsyncIterable, toServerSentEventsResponse() turns it into a
// fetch-style Response, and we pump its body into Express's res stream.
aiRouter.post(
  "/ai/chat",
  requireAuth,
  requireRole("owner"),
  // Validate the body before checking configuration: a malformed request is a
  // client error (400) regardless of whether the server happens to have a key.
  validateAIChatRequest,
  requireAIKey,
  async (req, res) => {
    const messages = (req as any).validatedMessages;
    const tools = buildOwnerTools(req.user!.id); // scoped to the caller — never another owner's data

    try {
      const stream = chat({
        adapter: anthropicText(getAIModel()),
        systemPrompts: [getSystemPrompt()],
        messages,
        tools,
      });

      const response = toServerSentEventsResponse(stream);
      res.writeHead(response.status, Object.fromEntries(response.headers));

      const body = response.body;
      if (body) {
        const reader = body.getReader();
        const pump = async (): Promise<void> => {
          const { done, value } = await reader.read();
          if (done) {
            res.end();
            return;
          }
          res.write(value);
          await pump();
        };
        await pump();
      } else {
        res.end();
      }
    } catch (error) {
      if (!res.headersSent) {
        res.status(500).json({ error: error instanceof Error ? error.message : "The assistant hit an error." });
      } else {
        res.end();
      }
    }
  }
);

// GET /api/ai/status   (owner only)
// Check if AI assistant is properly configured. Lets frontend show a clean
// "not connected" state instead of a broken chat box when no key is set.
aiRouter.get("/ai/status", requireAuth, requireRole("owner"), (_req, res) => {
  res.json({ configured: Boolean(process.env.ANTHROPIC_API_KEY) });
});
