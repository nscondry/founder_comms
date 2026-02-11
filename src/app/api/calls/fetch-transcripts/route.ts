import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getTranscriptText } from "@/lib/grain";

/**
 * POST /api/calls/fetch-transcripts
 * Fetch transcripts for calls that were synced from Grain but are missing transcripts.
 */
export async function POST() {
  const callsMissingTranscripts = await prisma.call.findMany({
    where: {
      grainId: { not: null },
      rawTranscript: "",
    },
    select: { id: true, grainId: true, title: true },
  });

  if (callsMissingTranscripts.length === 0) {
    return NextResponse.json({
      message: "All synced calls already have transcripts",
      fetched: 0,
    });
  }

  let fetched = 0;
  let failed = 0;

  for (const call of callsMissingTranscripts) {
    try {
      const transcript = await getTranscriptText(call.grainId!);
      await prisma.call.update({
        where: { id: call.id },
        data: { rawTranscript: transcript },
      });
      fetched++;
      // Small delay between requests to respect rate limits
      await new Promise((r) => setTimeout(r, 300));
    } catch (e) {
      console.warn(`Failed to fetch transcript for ${call.title}:`, e);
      failed++;
    }
  }

  return NextResponse.json({
    message: `Fetched ${fetched} transcripts (${failed} failed)`,
    fetched,
    failed,
    remaining: callsMissingTranscripts.length - fetched,
  });
}
