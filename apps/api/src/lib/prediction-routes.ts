import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { NewsError } from "./news.js";
import { predictionConfigured } from "./prediction-model.js";
import { predictQuestion, predictionExamples } from "./prediction.js";
import { PREDICTION_POLICY } from "./prediction-policy.js";

export const predictionRoutes = new Hono();
predictionRoutes.onError((error, c) => {
  c.header("Cache-Control", "no-store");
  if (error instanceof NewsError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 400 | 502 | 503);
  return c.json({ error: { code: "prediction_unavailable", message: "Prediction is temporarily unavailable." } }, 503);
});
predictionRoutes.get("/predictions", c => {
  c.header("Cache-Control", "no-store");
  return c.json({ engine: "TypeSafe Jev", version: PREDICTION_POLICY.version,
    configured: predictionConfigured(), method: "POST", probability_kind: "unvalidated_model_estimate", examples: predictionExamples });
});
predictionRoutes.post("/predictions", bodyLimit({ maxSize: 8192, onError: c => {
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code: "request_too_large", message: "Prediction requests must fit within 8 KiB." } }, 413);
} }), async c => {
  c.header("Cache-Control", "no-store");
  let input: unknown;
  try { input = await c.req.json(); } catch { throw new NewsError("invalid_request", "Expected a JSON prediction request.", 400); }
  const result = await predictQuestion(input);
  return c.json(result, result.status === "not_configured" ? 503 : 200);
});
