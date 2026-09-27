import { Router } from "express";

import {
  generate,
  streamGenerate,
} from "../controllers/generate.controller.js";

const router = Router();

router.post("/", generate);

router.post("/stream", streamGenerate);

export default router;
