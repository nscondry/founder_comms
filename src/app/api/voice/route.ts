import { NextResponse } from "next/server";
import { getVoiceProfile } from "@/lib/voice";

/** GET /api/voice — get the current voice profile */
export async function GET() {
  const profile = await getVoiceProfile();
  return NextResponse.json({ profile });
}
