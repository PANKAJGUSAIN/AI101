import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);

    return;
  }

  if (isMalformedJsonError(error)) {
    response.status(400).json({
      message: "Request body must be valid JSON.",
    });

    return;
  }

  console.error(new Error("Unhandled request failure"), { method: request.method });
  response.status(500).json({
    status: "error",
    message: "Internal server error",
  });
};

function isMalformedJsonError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}
