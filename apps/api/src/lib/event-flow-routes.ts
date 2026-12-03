import { Hono } from "hono";
import { NewsError } from "./news.js";
import { readTypeSafeData } from "./typesafe-data.js";
import { readEventFlow } from "./event-flow-store.js";
import { readMarketSpotlight } from "./market-spotlight-store.js";
import { readStockAttention } from "./stock-attention-store.js";
import { readAttentionAssessments } from "./attention-assessment-store.js";

export const eventFlowRoutes = new Hono();
eventFlowRoutes.onError((error, c) => {
  c.header("Cache-Control", "no-store");
  if (error instanceof NewsError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 400 | 404 | 503);
  return c.json({ error: { code: "event_flow_unavailable", message: "Persisted event flow is temporarily unavailable." } }, 503);
});
eventFlowRoutes.get("/events", async c => {
  c.header("Cache-Control", "no-store");
  const response = await readEventFlow(c.req.query());
  return c.json(response, response.status === "unavailable" ? 503 : 200);
});

eventFlowRoutes.get("/attention", async c => {
  c.header("Cache-Control", "no-store");
  const response = await readAttentionAssessments(c.req.query());
  return c.json(response, response.status === "unavailable" ? 503 : 200);
});

/** Legacy news-only ranking; /attention now serves shared persisted asset assessments. */
eventFlowRoutes.get("/stock-attention", async c => {
  c.header("Cache-Control", "no-store");
  const response = await readStockAttention(c.req.query());
  return c.json(response, response.status === "unavailable" ? 503 : 200);
});

eventFlowRoutes.get("/typesafe-data", async c => {
  c.header("Cache-Control", "no-store");
  const response = await readTypeSafeData(c.req.query());
  return c.json(response, response.status === "unavailable" ? 503 : 200);
});

eventFlowRoutes.get("/spotlight", async c => {
  c.header("Cache-Control", "no-store");
  const data = await readMarketSpotlight(c.req.query());
  return c.json(data, data.status === "unavailable" ? 503 : 200);
});
