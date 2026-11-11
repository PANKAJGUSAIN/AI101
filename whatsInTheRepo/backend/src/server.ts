import { app } from "./app";
import { config } from "./config/env";
import "./config/supabase";

const server = app.listen(config.port, () => {
  console.info(`RepoMind backend listening on http://localhost:${config.port}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  console.error("Failed to start RepoMind backend.", { code: error.code });
  process.exitCode = 1;
});
