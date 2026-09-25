import type { Request, Response } from "express";

import {
  GeminiServiceError,
  generateGeminiResponse,
} from "../services/gemini.service.js";

export async function generate(
  req: Request,
  res: Response,
): Promise<void> {
  const prompt: unknown = req.body?.prompt;

  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    res.status(400).json({ error: "Prompt must be a non-empty string." });
    return;
  }

  try {
    const response = await generateGeminiResponse(prompt);
    res.json({ response });
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    console.error(
      "Unexpected error while generating a response.",
      error instanceof Error ? error.name : "UnknownError",
    );
    res.status(500).json({ error: "An unexpected server error occurred." });
  }
}
