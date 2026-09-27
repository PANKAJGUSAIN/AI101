import type { GenerateRequest } from "./types";

const GENERATE_ENDPOINT = "http://localhost:5000/api/generate/stream";

type ApiError = {
  error: string;
};

function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  );
}

async function getApiError(response: Response): Promise<string> {
  try {
    const result: unknown = await response.json();
    if (isApiError(result)) {
      return result.error;
    }
  } catch {
    return `The request failed with status ${response.status}.`;
  }

  return `The request failed with status ${response.status}.`;
}

export async function streamGenerateResponse(
  prompt: string,
  signal: AbortSignal,
  onChunk: (chunk: string) => void,
): Promise<void> {
  const request: GenerateRequest = { prompt };
  let response: Response;

  try {
    response = await fetch(GENERATE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    throw new Error(
      "Could not connect to the backend. Check that it is running on port 5000.",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new Error(await getApiError(response));
  }

  if (!response.body) {
    throw new Error("The backend did not return a readable response stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      const chunk = decoder.decode(value, { stream: true });
      console.log("Chunk received:", {
        time: new Date().toISOString(),
        size: chunk.length,
        text: chunk,
      });
      if (chunk) {
        onChunk(chunk);
      }
    }

    const finalChunk = decoder.decode();
    if (finalChunk) {
      onChunk(finalChunk);
    }
  } catch (error) {
    if (
      signal.aborted ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      throw error;
    }

    throw new Error("The response stream ended unexpectedly.", {
      cause: error,
    });
  } finally {
    reader.releaseLock();
  }
}
