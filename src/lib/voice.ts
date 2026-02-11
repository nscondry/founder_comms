import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/db";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/**
 * Extract only lines spoken by a specific speaker from a Grain transcript.
 * Grain format: "Speaker Name: text"
 */
export function extractSpeakerLines(
  transcript: string,
  speakerName: string
): string {
  const lines = transcript.split("\n");
  const speakerLines: string[] = [];
  const lowerName = speakerName.toLowerCase();

  let currentSpeakerIsTarget = false;
  let currentBlock = "";

  for (const line of lines) {
    // Check if this line starts a new speaker turn
    const match = line.match(/^([^:]+):\s*(.*)/);
    if (match) {
      // Save previous block if it was the target speaker
      if (currentSpeakerIsTarget && currentBlock.trim()) {
        speakerLines.push(currentBlock.trim());
      }
      const speaker = match[1].trim().toLowerCase();
      currentSpeakerIsTarget = speaker.includes(lowerName) || lowerName.includes(speaker);
      currentBlock = currentSpeakerIsTarget ? match[2] : "";
    } else if (currentSpeakerIsTarget) {
      // Continuation of current speaker's turn
      currentBlock += " " + line;
    }
  }

  // Don't forget the last block
  if (currentSpeakerIsTarget && currentBlock.trim()) {
    speakerLines.push(currentBlock.trim());
  }

  return speakerLines.join("\n\n");
}

/**
 * Sample a diverse set of calls for voice profiling.
 * Tries to get a mix of call types by looking at title patterns.
 */
export async function sampleCallsForVoice(count: number = 15): Promise<
  { id: string; title: string; rawTranscript: string }[]
> {
  // Get calls with substantial transcripts, spread across time
  const calls = await prisma.call.findMany({
    where: {
      rawTranscript: { not: "" },
    },
    select: { id: true, title: true, rawTranscript: true, date: true },
    orderBy: { date: "desc" },
  });

  // Filter to calls where Nick actually speaks a decent amount
  const withNickSpeech = calls.filter((c) => {
    const nickLines = extractSpeakerLines(c.rawTranscript, "Nick");
    return nickLines.length > 500; // at least ~500 chars of Nick talking
  });

  if (withNickSpeech.length <= count) return withNickSpeech;

  // Sample evenly across the list to get temporal diversity
  const step = Math.floor(withNickSpeech.length / count);
  const sampled: typeof withNickSpeech = [];
  for (let i = 0; i < withNickSpeech.length && sampled.length < count; i += step) {
    sampled.push(withNickSpeech[i]);
  }

  return sampled;
}

/**
 * Build a voice profile by analyzing how Nick actually talks across calls.
 */
export async function buildVoiceProfile(): Promise<string> {
  const samples = await sampleCallsForVoice(15);

  if (samples.length === 0) {
    throw new Error("No calls with sufficient speech found");
  }

  // Extract Nick's speech from each sample, truncated to keep context manageable
  const speechSamples = samples.map((call) => {
    const speech = extractSpeakerLines(call.rawTranscript, "Nick");
    return {
      title: call.title,
      speech: speech.slice(0, 3000), // ~3k chars per sample
    };
  });

  const systemPrompt = `You are a voice analyst and writing coach. You will receive samples of how a specific person talks in various business meetings — 1:1s, client calls, team syncs, sales conversations.

Your job is to create a detailed VOICE PROFILE that a ghostwriter could use to write LinkedIn posts that sound exactly like this person.

Analyze and document:

1. **Vocabulary & Word Choice**: What words and phrases do they gravitate toward? Any signature expressions or verbal tics? Do they use jargon, or keep it plain? Formal vs informal register?

2. **Sentence Structure**: Short and punchy, or longer and complex? Do they use fragments? How do they handle transitions?

3. **How They Explain Things**: Do they use analogies? Examples? Data? Stories? How do they break down complex ideas?

4. **Tone & Energy**: Direct or diplomatic? Confident or hedging? Do they use humor, and what kind? Optimistic/realistic/blunt?

5. **Recurring Themes & Values**: What topics do they care about most? What principles seem to guide their thinking?

6. **Conversational Patterns**: How do they open and close thoughts? Do they think out loud? Do they ask rhetorical questions? Do they challenge assumptions?

7. **What They Sound Like vs. Don't Sound Like**: Concrete comparisons. "Sounds like X, not like Y."

Be extremely specific. Use direct quotes from the samples to illustrate every point. The goal is that someone reading this profile could write a paragraph and a reader who knows this person would say "that sounds exactly like them."

Return the voice profile as a structured document. No generic filler — every observation should be grounded in the actual speech samples.`;

  const userMessage = `Here are speech samples from this person across ${samples.length} different meetings:\n\n` +
    speechSamples.map((s, i) =>
      `--- Meeting ${i + 1}: "${s.title}" ---\n${s.speech}`
    ).join("\n\n");

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const profileText =
    response.content[0].type === "text" ? response.content[0].text : "";

  // Store in DB
  await prisma.voiceProfile.create({
    data: {
      content: profileText,
      samples: JSON.stringify(samples.map((s) => s.id)),
    },
  });

  return profileText;
}

/**
 * Get the most recent voice profile, or null if none exists.
 */
export async function getVoiceProfile(): Promise<string | null> {
  const profile = await prisma.voiceProfile.findFirst({
    orderBy: { createdAt: "desc" },
  });
  return profile?.content || null;
}
