import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts";
/** TEST ONLY: synthetic persisted assessment; no provider, model or worker is contacted. */
export function attentionFixture(asset: "equity" | "crypto" = "equity"): AttentionAssessmentFeedResponse {
  const crypto = asset === "crypto", at = "2026-11-30T15:00:00.000Z", expires = "2026-11-30T15:01:00.000Z";
  return { status: "partial", generated_at: at, valid_until: expires, policy: "combined-asset-attention", version: "1",
    ranking: [{ policy: "combined-asset-attention", version: "1", id: "TEST_ONLY_assessment", beat_id: crypto ? "b_7883c6d63df4" : "b_bb964843350e", ticker: crypto ? "BTC" : "NVDA", label: crypto ? "Bitcoin" : "NVIDIA", asset,
      attention_score: 72.5, score_kind: "heuristic_attention_not_probability", what_changed: "TEST ONLY measured move with reported demand update.", why_now: "TEST ONLY fresh market and reporting evidence warrant investigation.", invalidation: "TEST ONLY a corrected report or reversal would change this assessment.", finding: "news_supported_move", created_at: at, evaluated_at: at, expires_at: expires, input_hash: "TEST_ONLY_input_hash",
      market: { id: "TEST_ONLY_market", observed_at: at, window_start: "2026-11-30T14:55:00.000Z", window_end: at, known_at: at, expires_at: expires, source: "TEST ONLY market", source_url: "https://example.test/market", scope: "TEST ONLY bounded market", direction: "up", return_percent: 1.5, relative_return_percent: 1, residual_z: null, relative_volume: 2, volatility_ratio: null, spread_bps: 5, unusual: true, detector: "TEST_ONLY_detector", baseline_status: "ready", reasons: ["TEST ONLY measured change"] },
      news: [{ report_id: "TEST_ONLY_report", title: "TEST ONLY demand update", url: "https://example.test/report", source: "TEST ONLY publisher", published_at: "2026-11-30T14:58:00.000Z", known_at: at, identity: .98, relevance: .95, novelty: .8, materiality: .9, cluster_reports: 1 }], news_coverage: "TEST ONLY partial reporting",
      jev: { model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_request_hash", request_id: "TEST_ONLY_request", scores: { meaningful: .9, current_attention: .8, news_significance: .8, market_support: .9, contradiction: .1 } }, limitations: ["TEST ONLY incomplete coverage; not a forecast."] }],
    coverage: { candidate_assets: 3, evaluated_assets: 1, market_assets: 2, news_assets: 2, excluded_assets: 1, truncated: false, worker_status: "partial", worker_last_success_at: at },
    limitations: ["TEST ONLY offline fixture. No providers or models contacted."] };
}
