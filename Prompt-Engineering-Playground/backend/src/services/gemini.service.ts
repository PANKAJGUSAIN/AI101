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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error: unknown): boolean {
  const status = getProviderStatus(error);

  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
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
      throw new GeminiServiceError("Gemini returned an empty response.", 502);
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
    throw new GeminiServiceError("Gemini could not generate a response.", 502);
  }
}

export async function* streamGeminiResponse(
  prompt: string,
): AsyncGenerator<string> {
  if (!env.geminiApiKey) {
    throw new GeminiServiceError(
      "Gemini API is not configured on the server.",
      503,
    );
  }

  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let hasReceivedText = false;

    try {
      const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });

      const stream = await ai.models.generateContentStream({
        model: "gemini-3-flash-preview",
        contents: prompt,
      });

      for await (const chunk of stream) {
        const text = chunk.text;

        if (text) {
          hasReceivedText = true;
          yield text;
        }
      }

      if (!hasReceivedText) {
        throw new GeminiServiceError("Gemini returned an empty response.", 502);
      }

      return;
    } catch (error) {
      if (error instanceof GeminiServiceError) {
        throw error;
      }

      const providerStatus = getProviderStatus(error);

      if (
        !hasReceivedText &&
        isRetryableError(error) &&
        attempt < maxAttempts - 1
      ) {
        const delay = 1000 * 2 ** attempt;

        console.warn(
          `Gemini request failed. Retrying attempt ${attempt + 2}/${maxAttempts} after ${delay}ms.`,
        );

        await wait(delay);
        continue;
      }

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
        "Gemini streaming request failed.",
        providerStatus ?? "Unknown provider error",
      );

      throw new GeminiServiceError(
        "Gemini could not generate a response.",
        502,
      );
    }
  }
}
