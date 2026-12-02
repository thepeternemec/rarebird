import type { TypeSafeRecord } from "@rarebird/contracts";
export const TYPE_APPLE = "b_7d5acdda6186";
export function typeSafeRecord(id = "a_00000000-0000-4000-8000-000000000001"): TypeSafeRecord {
  const left = { report_id: "trace-original", title: "TEST ONLY orchard report rejected as Apple company news", source: "Original Wire", url: "https://example.com/trace-original", published_at: "2026-11-26T14:00:00Z" };
  return { id, capture: "full",scope: "events",status: "succeeded",started_at: "2026-11-30T14:58:00Z",completed_at: "2026-11-30T14:58:01Z",
    model: "jev-fixture-returned",requested_model: "jev-fixture-requested",request_hash: "exact-fixture-hash",request_id: "exact-provider-request",asset_ids: [TYPE_APPLE],question_count: 4,input_tokens: 1234,output_tokens: 56,failure_code: null,
    input: {model: "jev-fixture-requested",state:{asset:{beat_id:TYPE_APPLE},reports:[left]},questions:{identity_0:{type:"noul",instructions:"Does the report refer to the company?"},relevance_0:{type:"noul"},same_0:{type:"noul"},duplicate_0:{type:"noul"}}},
    output:{model:"jev-fixture-returned",answers:{identity_0:{type:"noul",noul:.01},relevance_0:{type:"noul",noul:.02},same_0:{type:"noul",noul:0},duplicate_0:{type:"noul",noul:.99}},usage:{input_tokens:1234,output_tokens:56}},
    stored_judgments:[{job_id:"mapping",kind:"mapping",status:"scored",beat_id:TYPE_APPLE,left,right:null,probability_1:.01,probability_2:.02,market:{price_usd:123.45},scored_at:"2026-11-30T14:58:01Z",model:"jev-fixture-returned",request_id:"exact-provider-request",request_hash:"exact-fixture-hash"},
      {job_id:"pair",kind:"pair",status:"scored",beat_id:null,left,right:{...left,report_id:"second-original",title:"TEST ONLY distinct second original report"},probability_1:0,probability_2:.99,market:null,scored_at:"2026-11-30T14:58:01Z",model:"jev-fixture-returned",request_id:"pair-request",request_hash:"pair-hash"}],
  };
}
