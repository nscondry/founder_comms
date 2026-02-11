import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getVoiceProfile } from "@/lib/voice";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/**
 * POST /api/posts/iterate
 *
 * Takes the current post, context (theme or idea), conversation history,
 * and the user's latest instruction. Returns a revised post.
 * Automatically loads the voice profile to maintain consistent voice.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    currentPost,
    idea,
    theme,
    history,
    instruction,
  }: {
    currentPost: string;
    idea?: { summary: string; angle: string; evidenceSnippet: string };
    theme?: { title: string; narrative: string };
    history: { role: "user" | "assistant"; content: string }[];
    instruction: string;
  } = body;

  if (!currentPost || !instruction) {
    return NextResponse.json(
      { error: "currentPost and instruction are required" },
      { status: 400 }
    );
  }

  // Load voice profile
  const voiceProfile = await getVoiceProfile();

  let voiceSection = "";
  if (voiceProfile) {
    voiceSection = `\n\n## VOICE PROFILE — the post MUST match this person's actual voice:\n${voiceProfile}\n\nThis is non-negotiable. Every revision must sound like this specific person, not a generic LinkedIn writer.`;
  }

  const systemPrompt = `You are a LinkedIn post editor helping a founder refine their posts.
${voiceSection}

You are given the current version of the post and the user's instruction for how to change it.

Your job: REWRITE the post incorporating the user's feedback. Always make meaningful changes based on their direction.

Rules:
- Return ONLY the revised post text. No preamble, no commentary, no "here's the updated version".
- Actually change the post — don't return the same text. Even subtle instructions like "punchier" should result in noticeable rewrites.
- Maintain the voice from the voice profile above. Every word choice should feel authentic to this person.
- Keep posts under 1300 characters unless asked otherwise.
- Preserve the core message but be bold with the changes the user requests.
- If the user asks a question (not requesting edits), answer briefly on its own line, then "---" on a new line, then the current post unchanged below.`;

  // Build context string
  let contextStr = "";
  if (theme) {
    contextStr = `Theme: "${theme.title}"\nNarrative: ${theme.narrative}`;
  } else if (idea) {
    contextStr = `Idea: ${idea.summary}\nAngle: ${idea.angle}\nContext: ${idea.evidenceSnippet}`;
  }

  // Build the message history for Claude
  const messages: { role: "user" | "assistant"; content: string }[] = [];

  messages.push({
    role: "user",
    content: `Here's a LinkedIn post I'm working on.${contextStr ? `\n\nOriginal context:\n${contextStr}` : ""}

Current post:
---
${currentPost}
---

I'd like to iterate on this. My first request: ${history.length === 0 ? instruction : history[0]?.content || instruction}`,
  });

  if (history.length > 0) {
    if (history[0].role === "assistant") {
      messages.push({ role: "assistant", content: history[0].content });
    }
    for (let i = 1; i < history.length; i++) {
      messages.push({
        role: history[i].role,
        content: history[i].content,
      });
    }
    messages.push({ role: "user", content: instruction });
  }

  try {
    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1500,
      system: systemPrompt,
      messages,
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    return NextResponse.json({ revisedPost: text });
  } catch (e) {
    return NextResponse.json(
      { error: "Iteration failed", detail: String(e) },
      { status: 500 }
    );
  }
}
