import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { discoverThemes } from "@/lib/claude";

/**
 * POST /api/themes/discover
 * Load recent call digests and discover cross-call themes.
 * Accepts optional { limit: number } for how many digests to analyze (default 50).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const limit = body.limit || 50;

  // Load digested calls
  const calls = await prisma.call.findMany({
    where: {
      digest: { not: "" },
    },
    select: { id: true, title: true, date: true, digest: true },
    orderBy: { date: "desc" },
    take: limit,
  });

  if (calls.length < 5) {
    return NextResponse.json(
      {
        error: "Need at least 5 digested calls to discover themes",
        digestedCount: calls.length,
      },
      { status: 400 }
    );
  }

  try {
    const digests = calls.map((c) => ({
      callId: c.id,
      title: c.title,
      date: c.date.toISOString().split("T")[0],
      digest: c.digest,
    }));

    const themes = await discoverThemes(digests);

    // Store themes
    const created = await Promise.all(
      themes.map((t) =>
        prisma.theme.create({
          data: {
            title: t.title,
            narrative: t.narrative,
            supportingCalls: JSON.stringify(t.supportingCalls),
            angle: t.angle,
            tags: JSON.stringify(t.tags),
            qualityScore: t.qualityScore,
          },
        })
      )
    );

    return NextResponse.json({
      count: created.length,
      themes: created.map((t) => ({
        ...t,
        supportingCalls: JSON.parse(t.supportingCalls),
        tags: JSON.parse(t.tags),
      })),
    });
  } catch (e) {
    console.error("Theme discovery error:", e);
    return NextResponse.json(
      { error: "Theme discovery failed", detail: String(e) },
      { status: 500 }
    );
  }
}
