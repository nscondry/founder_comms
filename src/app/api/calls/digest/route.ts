import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { digestCall } from "@/lib/claude";

/**
 * POST /api/calls/digest
 * Batch-digest calls that don't have a digest yet.
 * Accepts optional { limit: number } to control batch size (default 20).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const limit = body.limit || 20;

  // Find calls with transcripts but no digest
  const calls = await prisma.call.findMany({
    where: {
      digest: "",
      rawTranscript: { not: "" },
    },
    select: { id: true, title: true, rawTranscript: true },
    orderBy: { date: "desc" },
    take: limit,
  });

  if (calls.length === 0) {
    return NextResponse.json({
      message: "All calls with transcripts are already digested",
      digested: 0,
    });
  }

  let digested = 0;
  let failed = 0;

  for (const call of calls) {
    try {
      const digest = await digestCall(call.title, call.rawTranscript, "Nick");
      await prisma.call.update({
        where: { id: call.id },
        data: { digest, status: "digested" },
      });
      digested++;
    } catch (e) {
      console.warn(`Failed to digest "${call.title}":`, e);
      failed++;
    }
    // Small delay to avoid rate limits
    await new Promise((r) => setTimeout(r, 200));
  }

  // Count remaining
  const remaining = await prisma.call.count({
    where: { digest: "", rawTranscript: { not: "" } },
  });

  return NextResponse.json({
    message: `Digested ${digested} calls (${failed} failed, ${remaining} remaining)`,
    digested,
    failed,
    remaining,
  });
}
