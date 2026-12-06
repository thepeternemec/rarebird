import { NextResponse } from "next/server";
import { verifiedUser } from "@/lib/auth/server";
import { PRIVATE_AUTH_HEADERS } from "@/lib/auth/policy";
export const dynamic = "force-dynamic";
export async function GET() {
  const { user, status } = await verifiedUser();
  // Navigation needs one bit, not a user profile or access/refresh tokens.
  return NextResponse.json({ signedIn: !!user }, { status: status === "unavailable" ? 503 : 200, headers: PRIVATE_AUTH_HEADERS });
}
