import { GoogleGenAI } from "@google/genai";

import { env } from "../config/env.js";

export class GeminiServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode: 502 | 503,
  ) {
    super(message);
    this.name = "GeminiServiceError";
  }
}

function getProviderStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return undefined;
  }

  return typeof error.status === "number" ? error.status : undefined;
}

export async function generateGeminiResponse(prompt: string): Promise<string> {
  if (!env.geminiApiKey) {
    throw new GeminiServiceError(
      "Gemini API is not configured on the server.",
      503,
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const result = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    const text = result.text;

    if (!text?.trim()) {
      throw new GeminiServiceError(
        "Gemini returned an empty response.",
        502,
      );
    }

    return text;
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      throw error;
    }

    const providerStatus = getProviderStatus(error);
    if (providerStatus === 429) {
      throw new GeminiServiceError(
        "Gemini is temporarily rate-limited. Please try again shortly.",
        503,
      );
    }

    if (providerStatus === 401 || providerStatus === 403) {
      throw new GeminiServiceError(
        "Gemini rejected the server API key or its access permissions.",
        503,
      );
    }

    if (providerStatus === 404) {
      throw new GeminiServiceError(
        "The configured Gemini model is not available.",
        502,
      );
    }

    console.error(
      "Gemini API request failed.",
      providerStatus ? `HTTP ${providerStatus}` : "Unknown provider error",
    );
    throw new GeminiServiceError(
      "Gemini could not generate a response.",
      502,
    );
  }
}
