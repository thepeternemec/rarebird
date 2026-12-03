import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts";
/** TEST ONLY: synthetic persisted assessment; no provider, model or worker is contacted. */
export function attentionFixture(asset: "equity" | "crypto" = "equity"): AttentionAssessmentFeedResponse {
  const crypto = asset === "crypto", at = "2026-11-30T15:00:00.000Z", expires = "2026-11-30T15:01:00.000Z";
  return { status: "partial", generated_at: at, valid_until: expires, policy: "combined-asset-attention", version: "1",
    ranking: [{ policy: "combined-asset-attention", version: "1", id: "TEST_ONLY_assessment", beat_id: crypto ? "b_06c91290de1c" : "b_bb964843350e", ticker: crypto ? "BTC" : "NVDA", label: crypto ? "Bitcoin" : "NVIDIA", asset,
      attention_score: 72.5, score_kind: "heuristic_attention_not_probability", what_changed: "TEST ONLY measured move with reported demand update.", why_now: "TEST ONLY fresh market and reporting evidence warrant investigation.", invalidation: "TEST ONLY a corrected report or reversal would change this assessment.", finding: "news_supported_move", created_at: at, evaluated_at: at, expires_at: expires, input_hash: "TEST_ONLY_input_hash",
      market: { id: "TEST_ONLY_market", observed_at: at, window_start: "2026-11-30T14:55:00.000Z", window_end: at, known_at: at, expires_at: expires, source: "TEST ONLY market", source_url: "https://example.test/market", scope: "TEST ONLY bounded market", direction: "up", return_percent: 1.5, relative_return_percent: 1, residual_z: null, relative_volume: 2, volatility_ratio: null, spread_bps: 5, unusual: true, detector: "TEST_ONLY_detector", baseline_status: "ready", reasons: ["TEST ONLY measured change"] },
      news: [{ report_id: "TEST_ONLY_report", title: "TEST ONLY demand update", url: "https://example.test/report", source: "TEST ONLY publisher", published_at: "2026-11-30T14:58:00.000Z", known_at: at, identity: .98, relevance: .95, novelty: .8, materiality: .9, cluster_reports: 1 }], news_coverage: "TEST ONLY partial reporting",
      jev: { model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_request_hash", request_id: "TEST_ONLY_request", scores: { meaningful: .9, current_attention: .8, news_significance: .8, market_support: .9, contradiction: .1 } }, limitations: ["TEST ONLY incomplete coverage; not a forecast."] }],
    coverage: { candidate_assets: 3, evaluated_assets: 1, market_assets: 2, news_assets: 2, excluded_assets: 1, truncated: false, worker_status: "partial", worker_last_success_at: at },
    limitations: ["TEST ONLY offline fixture. No providers or models contacted."] };
}

/** TEST ONLY: structured evidence includes explicit unknowns, never reconstructed full text. */
export function emergingAttentionFixture(asset: "equity" | "crypto" = "equity"): AttentionAssessmentFeedResponse {
  const data = attentionFixture(asset), row = data.ranking[0]!;
  row.what_changed = "TEST ONLY issuer reports a new supply agreement.";
  row.emerging = {
    event_key: "TEST_ONLY_emerging_event", report_id: "TEST_ONLY_report", status: "emerging",
    new_information: .91, changed_expectations: null, materiality: 2, evidence_support: .82,
    mechanism: asset === "crypto" ? "token_supply_demand" : "revenue", checkpoint_id: null, checkpoint: null,
    qualifies: true, substantive_update: true, market_response: "no_significant_response_observed",
    response_scope: "TEST ONLY five-minute venue window; wider market unknown", significance: "TEST ONLY supply terms could change revenue; expectations baseline is missing.", source_kind: "secondary",
    latency: { publication_to_collection_ms: null, collection_to_assessment_ms: null, publication_to_assessment_ms: 120000 },
    context: {
      report: { report_id: "TEST_ONLY_report", event_id: "TEST_ONLY_event", title: "TEST ONLY supply agreement report", source: "TEST ONLY publisher", url: "https://example.test/report", published_at: "2026-11-30T14:58:00.000Z", known_at: null, excerpt: null, source_kind: "secondary" },
      earlier_reports: [{ report_id: "TEST_ONLY_earlier", event_id: null, title: "TEST ONLY earlier supplier talks", source: "TEST ONLY earlier wire", url: "https://example.test/earlier", published_at: "2026-11-30T13:00:00.000Z", known_at: "2026-11-30T13:02:00.000Z", excerpt: null, source_kind: "secondary" }],
      prior_coverage: "supplied", expectations: [], milestones: [],
    }, limitations: ["TEST ONLY headline evidence; no full text supplied."],
  };
  data.evaluation = { tracking_started_at: null, retention_days: 30, entries: 5, qualifying: 2, nonqualifying: 3,
    outcomes: { observed: 0, pending: 4, missing: 1 }, qualified_outcomes: { observed: 0, pending: 2, missing: 0 },
    ranking_comparison: { top_n: 3, scope: "same_evaluated_batch", paired_entries: 0, censored_entries: 2, mean_lead_time_ms: null },
    false_alert_reviews: { reviewed: 0, false_alerts: 0, unreviewed: 2 }, baseline_comparison: "prospective_same_candidate_set" };
  return data;
}
