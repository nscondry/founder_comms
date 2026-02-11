import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generatePost, ContentType } from "@/lib/claude";
import { getVoiceProfile } from "@/lib/voice";

/** POST /api/themes/:id/generate — generate a LinkedIn post from a theme */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const contentType: ContentType = body.contentType || "narrative";

  const theme = await prisma.theme.findUnique({ where: { id } });
  if (!theme) {
    return NextResponse.json({ error: "Theme not found" }, { status: 404 });
  }

  const voiceProfile = await getVoiceProfile();

  try {
    const supportingCalls = JSON.parse(theme.supportingCalls || "[]");

    const content = await generatePost({
      contentType,
      theme: {
        title: theme.title,
        narrative: theme.narrative,
        supportingCalls,
      },
      voiceProfile,
    });

    const draft = await prisma.postDraft.create({
      data: {
        themeId: id,
        tone: contentType,
        content,
      },
    });

    return NextResponse.json(draft);
  } catch (e) {
    return NextResponse.json(
      { error: "Post generation failed", detail: String(e) },
      { status: 500 }
    );
  }
}
