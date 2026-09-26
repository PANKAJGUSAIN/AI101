import type { GenerateRequest, GenerateResponse } from "./types";

const GENERATE_ENDPOINT = "http://localhost:5000/api/generate";

type ApiError = {
  error: string;
};

function isGenerateResponse(value: unknown): value is GenerateResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "response" in value &&
    typeof value.response === "string"
  );
}

function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  );
}

export async function generateResponse(
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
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

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error("The backend returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      isApiError(result)
        ? result.error
        : `The request failed with status ${response.status}.`,
    );
  }

  if (!isGenerateResponse(result)) {
    throw new Error("The backend returned an invalid response.");
  }

  return result.response;
}
