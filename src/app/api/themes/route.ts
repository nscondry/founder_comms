import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** GET /api/themes — list all discovered themes */
export async function GET() {
  const themes = await prisma.theme.findMany({
    orderBy: { qualityScore: "desc" },
    include: { posts: { select: { id: true } } },
  });

  return NextResponse.json(
    themes.map((t) => ({
      ...t,
      supportingCalls: JSON.parse(t.supportingCalls || "[]"),
      tags: JSON.parse(t.tags || "[]"),
      postCount: t.posts.length,
      posts: undefined,
    }))
  );
}

/** DELETE /api/themes — clear all themes (for re-discovery) */
export async function DELETE() {
  await prisma.theme.deleteMany();
  return NextResponse.json({ ok: true });
}
