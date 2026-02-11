import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { extractIdeas } from "@/lib/claude";

/** POST /api/calls/:id/analyze — extract ideas from the transcript using Claude */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const call = await prisma.call.findUnique({ where: { id } });

  if (!call) {
    return NextResponse.json({ error: "Call not found" }, { status: 404 });
  }

  if (!call.rawTranscript || call.rawTranscript.trim().length === 0) {
    return NextResponse.json(
      { error: "No transcript available for this call" },
      { status: 400 }
    );
  }

  try {
    // Clear previous ideas for this call (re-analysis)
    await prisma.idea.deleteMany({ where: { callId: id } });

    const ideas = await extractIdeas(call.title, call.rawTranscript);

    // Store ideas
    const created = await Promise.all(
      ideas.map((idea) =>
        prisma.idea.create({
          data: {
            callId: id,
            summary: idea.summary,
            angle: idea.angle,
            evidenceSnippet: idea.evidenceSnippet,
            tags: JSON.stringify(idea.tags),
            qualityScore: idea.qualityScore,
          },
        })
      )
    );

    // Update call status
    await prisma.call.update({
      where: { id },
      data: { status: "analyzed" },
    });

    return NextResponse.json({
      count: created.length,
      ideas: created.map((i) => ({ ...i, tags: JSON.parse(i.tags) })),
    });
  } catch (e) {
    await prisma.call.update({
      where: { id },
      data: { status: "error" },
    });
    return NextResponse.json(
      { error: "Analysis failed", detail: String(e) },
      { status: 500 }
    );
  }
}
