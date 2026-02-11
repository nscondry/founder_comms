import { NextResponse } from "next/server";
import { buildVoiceProfile, getVoiceProfile } from "@/lib/voice";

/** GET /api/voice/build — get current voice profile status */
export async function GET() {
  const profile = await getVoiceProfile();
  return NextResponse.json({
    exists: !!profile,
    profile: profile ? profile.slice(0, 200) + "..." : null,
    length: profile?.length || 0,
  });
}

/** POST /api/voice/build — build (or rebuild) the voice profile */
export async function POST() {
  try {
    const profile = await buildVoiceProfile();
    return NextResponse.json({
      success: true,
      length: profile.length,
      preview: profile.slice(0, 300) + "...",
    });
  } catch (e) {
    return NextResponse.json(
      { error: "Failed to build voice profile", detail: String(e) },
      { status: 500 }
    );
  }
}
