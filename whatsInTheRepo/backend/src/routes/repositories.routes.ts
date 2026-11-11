import { Router } from "express";

import {
  createRepositoryRecord,
  getRepositoryFileContents,
  getRepositoryIndexingEvents,
  getRepositoryStatus,
} from "../controllers/repositories.controller";

export const repositoriesRouter = Router();

repositoriesRouter.post("/", createRepositoryRecord);
repositoriesRouter.get("/:repositoryId/status", getRepositoryStatus);
repositoriesRouter.get("/:repositoryId/indexing/events", getRepositoryIndexingEvents);
repositoriesRouter.post("/:repositoryId/files", getRepositoryFileContents);
