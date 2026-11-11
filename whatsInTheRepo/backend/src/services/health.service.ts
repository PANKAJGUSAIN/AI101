import type { HealthResponse } from "../types/health";

export function getHealthStatus(): HealthResponse {
  return {
    status: "ok",
    message: "RepoMind backend is running",
  };
}
