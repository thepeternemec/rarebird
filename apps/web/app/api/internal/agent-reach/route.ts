import { receiveAgentReach, VercelObjectStore } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export function POST(request: Request) {
  return receiveAgentReach(request, new VercelObjectStore());
}
