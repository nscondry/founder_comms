import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// ─── Legacy: per-call idea extraction (kept for backward compat) ────

export interface ExtractedIdea {
  summary: string;
  angle: string;
  evidenceSnippet: string;
  tags: string[];
  qualityScore: number;
}

export async function extractIdeas(
  title: string,
  transcript: string
): Promise<ExtractedIdea[]> {
  const systemPrompt = `You are an expert content strategist who helps founders build their personal brand on LinkedIn.

You will receive a meeting transcript. Your job is to find 3-15 teachable or learnable moments — insights, stories, contrarian takes, tactical advice, mindset shifts, or interesting anecdotes — that could each fuel a strong LinkedIn post.

For each idea, provide:
- summary: A 1-2 sentence description of the insight/moment
- angle: The content angle (e.g. "founder mindset", "sales strategy", "product thinking", "hiring", "leadership", "technical insight", "customer discovery", "fundraising", "growth", "personal story")
- evidenceSnippet: A short direct quote or paraphrased excerpt from the transcript that supports this idea (keep it under 100 words)
- tags: 2-4 relevant tags as an array of strings
- qualityScore: 1-5 rating of how compelling this would be as a LinkedIn post (5 = viral-worthy, 1 = filler)

Return ONLY a valid JSON array of objects. No markdown, no explanation, just the JSON array.
Prioritize quality over quantity — if there are only 3 great moments, return 3. If there are 15, return 15.
Focus on moments that feel authentic, specific, and non-obvious.`;

  const userMessage = `Meeting title: "${title}"\n\nTranscript:\n${transcript.slice(0, 180000)}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "";

  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("No JSON array found in response");
    const ideas: ExtractedIdea[] = JSON.parse(jsonMatch[0]);
    return ideas.map((idea) => ({
      summary: idea.summary || "",
      angle: idea.angle || "",
      evidenceSnippet: idea.evidenceSnippet || "",
      tags: Array.isArray(idea.tags) ? idea.tags : [],
      qualityScore: Math.min(5, Math.max(1, idea.qualityScore || 3)),
    }));
  } catch (e) {
    console.error("Failed to parse Claude response:", e, text);
    throw new Error("Failed to parse ideas from Claude response");
  }
}

// ─── Call Digests ───────────────────────────────────────────────

/**
 * Generate a lightweight digest of a call: what was discussed,
 * the speaker's main positions, notable stories, and overall vibe.
 */
export async function digestCall(
  title: string,
  transcript: string,
  speakerName: string = "Nick"
): Promise<string> {
  const systemPrompt = `You summarize business meetings from the perspective of a specific participant.

You will receive a meeting transcript. Create a brief digest (150-300 words) covering:
1. What was the meeting about (1-2 sentences)
2. What were ${speakerName}'s main opinions, arguments, or positions
3. Any notable stories, analogies, or examples ${speakerName} shared
4. Key decisions or conclusions reached
5. The overall tone/energy of the conversation

Write in third person referring to ${speakerName} by name.
Be specific — include actual details, numbers, names of concepts discussed.
Return ONLY the digest text. No headers, no bullet points, no formatting — just flowing prose.`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 512,
    system: systemPrompt,
    messages: [
      {
        role: "user",
        content: `Meeting: "${title}"\n\nTranscript:\n${transcript.slice(0, 80000)}`,
      },
    ],
  });

  return response.content[0].type === "text" ? response.content[0].text : "";
}

// ─── Cross-Call Theme Discovery ────────────────────────────────

export interface DiscoveredTheme {
  title: string;
  narrative: string;
  supportingCalls: { callId: string; callTitle: string; evidence: string }[];
  angle: string;
  tags: string[];
  qualityScore: number;
}

/**
 * Discover recurring themes across multiple call digests.
 */
export async function discoverThemes(
  digests: { callId: string; title: string; date: string; digest: string }[]
): Promise<DiscoveredTheme[]> {
  const systemPrompt = `You are a content strategist analyzing a founder's recent meetings to find recurring themes and evolving narratives that would make compelling LinkedIn posts.

You will receive digests from multiple meetings. Your job is to find 5-12 CROSS-CUTTING THEMES — patterns, recurring opinions, evolving beliefs, or consistent narratives that appear across multiple conversations.

These should NOT be single tactical tips from one meeting. Each theme should:
- Span at least 2-3 different meetings
- Represent a genuine point of view or narrative arc
- Have enough depth and nuance for a compelling LinkedIn post
- Feel like something this founder genuinely believes and keeps returning to

For each theme, return:
- title: A punchy, specific title (like a post headline). Not generic ("leadership thoughts") — specific ("Why I stopped selling hours and started selling outcomes")
- narrative: 3-5 sentence summary of the arc. What's the through-line across calls? What's the evolution of thinking? What's the contrarian or interesting angle?
- supportingCalls: Array of objects with { callId, callTitle, evidence } — evidence is a 1-2 sentence summary of how that specific call relates to this theme
- angle: The content angle (e.g. "agency growth", "pricing philosophy", "client management", "hiring", "leadership", "sales")
- tags: 2-4 relevant tags
- qualityScore: 1-5 (5 = strong narrative with clear tension/insight, 1 = weak pattern)

Return ONLY a valid JSON array. No markdown wrapping, no explanation.
Prioritize themes with real narrative tension — not just "he talks about pricing a lot" but "he's developed a specific contrarian philosophy about pricing that challenges industry norms."`;

  const userMessage =
    `Here are digests from ${digests.length} recent meetings:\n\n` +
    digests
      .map(
        (d) =>
          `--- [${d.callId}] "${d.title}" (${d.date}) ---\n${d.digest}`
      )
      .join("\n\n");

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 8192,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "";

  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("No JSON array found in response");
    const themes: DiscoveredTheme[] = JSON.parse(jsonMatch[0]);
    return themes.map((t) => ({
      title: t.title || "",
      narrative: t.narrative || "",
      supportingCalls: Array.isArray(t.supportingCalls) ? t.supportingCalls : [],
      angle: t.angle || "",
      tags: Array.isArray(t.tags) ? t.tags : [],
      qualityScore: Math.min(5, Math.max(1, t.qualityScore || 3)),
    }));
  } catch (e) {
    console.error("Failed to parse themes:", e, text);
    throw new Error("Failed to parse themes from Claude response");
  }
}

// ─── Content Types ─────────────────────────────────────────────

export type ContentType = "narrative" | "quick_tip" | "crowdsource";

const CONTENT_TYPE_INSTRUCTIONS: Record<ContentType, { label: string; system: string; user: string }> = {
  narrative: {
    label: "Narrative",
    system: `Structure guidelines:
- Open with a hook (first 1-2 lines should stop the scroll)
- Use short paragraphs (1-3 sentences each)
- Include specific stories, examples, or insights — not vague platitudes
- End with a thought-provoking question or clear takeaway
- No hashtags. No emojis.
- Keep it under 1300 characters (LinkedIn sweet spot)
- Write in first person
- Weave a narrative arc — set up tension, share what happened, land a takeaway`,
    user: "Write a narrative LinkedIn post that tells a story or shares an evolving perspective. Draw on the specific examples to make it feel real and grounded.",
  },
  quick_tip: {
    label: "Quick Tip",
    system: `Structure guidelines:
- Open with a bold, specific claim or a "here's what most people get wrong" hook
- Get to the point FAST — the tip should be clear within the first 3 lines
- Use a tight structure: problem → tip → why it works (or a short example)
- Keep it SHORT. Under 800 characters ideally. Punchy. No fluff.
- No hashtags. No emojis.
- Write in first person
- End with a single clear takeaway, not a question`,
    user: "Write a SHORT, punchy quick-tip LinkedIn post. Extract one concrete, actionable insight. No long stories — just the sharpest version of the advice.",
  },
  crowdsource: {
    label: "Crowdsource",
    system: `Structure guidelines:
- Open by sharing a genuine challenge, curiosity, or something you're figuring out
- Be specific about what you're wrestling with — not vague ("leadership is hard")
- Invite the audience to share their experience, process, or recommendations
- The question should feel authentic — something you'd actually ask peers over coffee
- Keep it under 900 characters. Shorter is better for engagement.
- No hashtags. No emojis.
- Write in first person
- End with a direct, specific question (not generic "what do you think?")`,
    user: "Write a crowdsource/question LinkedIn post. The post should share a real challenge or curiosity from the meeting context and genuinely ask the audience for their input, process, or recommendations.",
  },
};

// ─── Post Generation (voice-aware, theme-aware, type-aware) ────

/**
 * Generate a LinkedIn post from a theme (or idea), using the voice profile.
 */
export async function generatePost(opts: {
  contentType?: ContentType;
  theme?: {
    title: string;
    narrative: string;
    supportingCalls: { callTitle: string; evidence: string }[];
  };
  idea?: {
    summary: string;
    angle: string;
    evidenceSnippet: string;
    tags: string[];
  };
  voiceProfile?: string | null;
}): Promise<string> {
  const { theme, idea, voiceProfile, contentType = "narrative" } = opts;
  const typeConfig = CONTENT_TYPE_INSTRUCTIONS[contentType];

  let voiceSection = "";
  if (voiceProfile) {
    voiceSection = `\n\n## VOICE PROFILE — match this person's actual speaking style:\n${voiceProfile}\n\nThis is critical: the post must sound like THIS person wrote it. Use their vocabulary, their sentence rhythms, their way of explaining things. Not a generic LinkedIn voice.`;
  }

  const systemPrompt = `You are ghostwriting a LinkedIn post for a specific founder. Your #1 job is to sound exactly like them — not like a generic LinkedIn content creator.

Post type: ${typeConfig.label}
${voiceSection}

${typeConfig.system}

Return ONLY the post text. No commentary, no alternatives, just the post.`;

  let userMessage = "";

  if (theme) {
    const evidence = theme.supportingCalls
      .map((sc) => `- ${sc.callTitle}: ${sc.evidence}`)
      .join("\n");

    userMessage = `${typeConfig.user}

Theme: ${theme.title}
Narrative: ${theme.narrative}

Supporting evidence from specific meetings:
${evidence}`;
  } else if (idea) {
    userMessage = `${typeConfig.user}

Idea: ${idea.summary}
Angle: ${idea.angle}
Evidence/Context: ${idea.evidenceSnippet}
Related tags: ${idea.tags.join(", ")}`;
  }

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1024,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  return response.content[0].type === "text" ? response.content[0].text : "";
}
