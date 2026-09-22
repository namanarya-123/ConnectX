import { Router } from "express";
import { summarizeChat, askAssistant } from "../controllers/ai.controller.js";

const router = Router();

router.route("/summarize").post(summarizeChat);
router.route("/ask").post(askAssistant);

export default router;