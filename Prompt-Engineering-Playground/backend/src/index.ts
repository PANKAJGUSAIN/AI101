import cors from "cors";
import express from "express";
import type { ErrorRequestHandler } from "express";

import { env } from "./config/env.js";
import generateRoute from "./routes/generate.routes.js";

const app = express();

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/hello", (_req, res) => {
  res.json({ message: "Hello, world!" });
});

app.use("/api/generate", generateRoute);

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : undefined;

  if (status === 400) {
    res.status(400).json({ error: "Request body must be valid JSON." });
    return;
  }

  if (status === 413) {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }

  console.error("Unhandled API request error.");
  res.status(500).json({ error: "An unexpected server error occurred." });
};

app.use(errorHandler);

app.listen(env.port, () => {
  console.log(`Server listening on port ${env.port}`);
});
