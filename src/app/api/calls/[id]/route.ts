import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** GET /api/calls/:id — get a single call with its ideas */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const call = await prisma.call.findUnique({
    where: { id },
    include: {
      ideas: {
        orderBy: { qualityScore: "desc" },
        include: { posts: true },
      },
    },
  });

  if (!call) {
    return NextResponse.json({ error: "Call not found" }, { status: 404 });
  }

  return NextResponse.json({
    ...call,
    participants: JSON.parse(call.participants || "[]"),
    ideas: call.ideas.map((idea) => ({
      ...idea,
      tags: JSON.parse(idea.tags || "[]"),
    })),
  });
}

/** DELETE /api/calls/:id */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await prisma.call.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
