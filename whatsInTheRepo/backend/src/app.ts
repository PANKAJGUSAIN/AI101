import cors from "cors";
import express from "express";

import { config } from "./config/env";
import { errorHandler } from "./middleware/error-handler";
import { notFoundHandler } from "./middleware/not-found";
import { healthRouter } from "./routes/health.routes";
import { repositoriesRouter } from "./routes/repositories.routes";

export const app = express();

app.use(cors({ origin: config.frontendUrl }));
app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/repositories", repositoriesRouter);

app.use(notFoundHandler);
app.use(errorHandler);
