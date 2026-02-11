import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { listAllRecordings, getTranscriptText } from "@/lib/grain";

/** GET /api/calls — list all calls from local DB */
export async function GET() {
  const calls = await prisma.call.findMany({
    orderBy: { date: "desc" },
    include: { ideas: { select: { id: true } } },
  });

  return NextResponse.json(
    calls.map((c) => ({
      ...c,
      participants: JSON.parse(c.participants || "[]"),
      ideaCount: c.ideas.length,
      ideas: undefined,
      // Don't send full transcript in list view
      rawTranscript: undefined,
      hasTranscript: (c.rawTranscript || "").length > 0,
    }))
  );
}

/** POST /api/calls — create a call manually OR sync from Grain */
export async function POST(req: NextRequest) {
  const body = await req.json();

  // ─── Manual transcript upload ─────────────────────────
  if (body.title && body.transcript) {
    const call = await prisma.call.create({
      data: {
        title: body.title,
        date: body.date ? new Date(body.date) : new Date(),
        participants: JSON.stringify(body.participants || []),
        rawTranscript: body.transcript,
        status: "new",
      },
    });
    return NextResponse.json(call, { status: 201 });
  }

  // ─── Sync from Grain ─────────────────────────────────
  if (body.action === "sync_grain") {
    try {
      const recordings = await listAllRecordings();
      let synced = 0;
      let skipped = 0;

      for (const rec of recordings) {
        // Skip if already imported
        const existing = await prisma.call.findFirst({
          where: { grainId: rec.id },
        });
        if (existing) {
          skipped++;
          continue;
        }

        // Fetch the transcript text
        let transcript = "";
        try {
          transcript = await getTranscriptText(rec.id);
        } catch (e) {
          console.warn(`Could not fetch transcript for ${rec.id}:`, e);
        }

        const participantNames = (rec.participants || []).map((p) => p.name);

        await prisma.call.create({
          data: {
            grainId: rec.id,
            title: rec.title,
            date: new Date(rec.start_datetime),
            participants: JSON.stringify(participantNames),
            rawTranscript: transcript,
            status: "new",
          },
        });
        synced++;
        // Small delay to respect rate limits
        await new Promise((r) => setTimeout(r, 300));
      }

      return NextResponse.json({
        synced,
        skipped,
        total: recordings.length,
        message: `Synced ${synced} new recordings from Grain (${skipped} already imported)`,
      });
    } catch (e) {
      console.error("Grain sync error:", e);
      return NextResponse.json(
        { error: "Failed to sync from Grain", detail: String(e) },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
}
