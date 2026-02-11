import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generatePost } from "@/lib/claude";
import { getVoiceProfile } from "@/lib/voice";

/** POST /api/ideas/:id/generate — generate a LinkedIn post from an idea */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const idea = await prisma.idea.findUnique({ where: { id } });
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 });
  }

  const voiceProfile = await getVoiceProfile();

  try {
    const content = await generatePost({
      idea: {
        summary: idea.summary,
        angle: idea.angle,
        evidenceSnippet: idea.evidenceSnippet,
        tags: JSON.parse(idea.tags || "[]"),
      },
      voiceProfile,
    });

    const draft = await prisma.postDraft.create({
      data: {
        ideaId: id,
        tone: "default",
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
