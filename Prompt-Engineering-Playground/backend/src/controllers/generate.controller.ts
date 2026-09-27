import type { Request, Response } from "express";

import {
  GeminiServiceError,
  generateGeminiResponse,
  streamGeminiResponse,
} from "../services/gemini.service.js";

export async function generate(req: Request, res: Response): Promise<void> {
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

export async function streamGenerate(
  req: Request,
  res: Response,
): Promise<void> {
  const { prompt } = req.body;

  if (typeof prompt !== "string" || !prompt.trim()) {
    res.status(400).json({
      error: "A valid prompt is required.",
    });
    return;
  }

  try {
    res.status(200);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Transfer-Encoding", "chunked");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Content-Type-Options", "nosniff");

    for await (const chunk of streamGeminiResponse(prompt)) {
      res.write(chunk);
    }

    res.end();
  } catch (error) {
    console.error("Streaming controller error:", error);

    if (res.headersSent) {
      res.end();
      return;
    }

    if (error instanceof GeminiServiceError) {
      res.status(error.statusCode).json({
        error: error.message,
      });
      return;
    }

    res.status(500).json({
      error: "Something went wrong while generating the response.",
    });
  }
}
