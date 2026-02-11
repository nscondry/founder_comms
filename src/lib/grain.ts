/**
 * Grain API v2 client.
 *
 * Docs: https://developers.grain.com
 * Base: https://api.grain.com
 * Auth: Bearer token (PAT or WAT)
 * Version header required: Public-Api-Version: 2025-10-31
 */

const GRAIN_BASE = "https://api.grain.com/_/public-api/v2";
const API_VERSION = "2025-10-31";

function headers() {
  return {
    Authorization: `Bearer ${process.env.GRAIN_API_KEY}`,
    "Content-Type": "application/json",
    "Public-Api-Version": API_VERSION,
  };
}

// ─── Types ────────────────────────────────────────────

export interface GrainParticipant {
  id: string;
  name: string;
  scope: string;
  email: string;
  confirmed_attendee: boolean;
}

export interface GrainRecording {
  id: string;
  title: string;
  source: string;
  url: string;
  media_type: string;
  tags: string[];
  start_datetime: string;
  end_datetime: string;
  duration_ms: number;
  thumbnail_url: string;
  participants?: GrainParticipant[];
  teams?: { id: string; name: string }[];
  meeting_type?: { id: string; name: string; scope: string };
}

export interface GrainTranscriptSegment {
  participant_id: string | null;
  speaker: string;
  start: number;
  end: number;
  text: string;
}

// ─── Rate limit helper ────────────────────────────────

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 3
): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, init);
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get("Retry-After") || "5", 10);
      const waitMs = (retryAfter + 1) * 1000;
      console.log(`Rate limited, waiting ${waitMs}ms before retry ${attempt + 1}/${maxRetries}`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    return res;
  }
  throw new Error("Grain API: max retries exceeded due to rate limiting");
}

// ─── API calls ────────────────────────────────────────

/**
 * List recordings from Grain.
 * This is a POST endpoint that supports filtering and pagination.
 */
export async function listRecordings(options?: {
  cursor?: string;
  titleSearch?: string;
}): Promise<{ recordings: GrainRecording[]; cursor: string | null }> {
  const body: Record<string, unknown> = {
    include: { participants: true },
  };

  if (options?.cursor) body.cursor = options.cursor;
  if (options?.titleSearch) {
    body.filter = { title_search: options.titleSearch };
  }

  const res = await fetchWithRetry(`${GRAIN_BASE}/recordings`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Grain API error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return {
    recordings: data.recordings || [],
    cursor: data.cursor || null,
  };
}

/**
 * List ALL recordings by paginating through all pages.
 */
export async function listAllRecordings(): Promise<GrainRecording[]> {
  const all: GrainRecording[] = [];
  let cursor: string | null = null;

  do {
    const page = await listRecordings({ cursor: cursor || undefined });
    all.push(...page.recordings);
    cursor = page.cursor;
    // Small delay between pages to be kind to rate limits
    if (cursor) await new Promise((r) => setTimeout(r, 250));
  } while (cursor);

  return all;
}

/**
 * Get a single recording by ID (includes participants).
 */
export async function getRecording(
  recordingId: string
): Promise<GrainRecording> {
  const res = await fetchWithRetry(`${GRAIN_BASE}/recordings/${recordingId}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ include: { participants: true } }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Grain API error ${res.status}: ${text}`);
  }

  return res.json();
}

/**
 * Get the full transcript for a recording as plain text.
 */
export async function getTranscriptText(
  recordingId: string
): Promise<string> {
  const res = await fetchWithRetry(
    `${GRAIN_BASE}/recordings/${recordingId}/transcript.txt`,
    {
      method: "GET",
      headers: headers(),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Grain transcript error ${res.status}: ${text}`);
  }

  return res.text();
}

/**
 * Get the full transcript as structured JSON segments.
 */
export async function getTranscriptJson(
  recordingId: string
): Promise<GrainTranscriptSegment[]> {
  const res = await fetchWithRetry(
    `${GRAIN_BASE}/recordings/${recordingId}/transcript`,
    {
      method: "GET",
      headers: headers(),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Grain transcript error ${res.status}: ${text}`);
  }

  return res.json();
}
