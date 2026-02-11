"use client";

import { useState, useEffect, useCallback, useRef } from "react";

// ─── Types ──────────────────────────────────────────────

interface Call {
  id: string;
  grainId: string | null;
  title: string;
  date: string;
  participants: string[];
  status: string;
  ideaCount: number;
  hasTranscript: boolean;
}

interface Theme {
  id: string;
  title: string;
  narrative: string;
  supportingCalls: { callId: string; callTitle: string; evidence: string }[];
  angle: string;
  tags: string[];
  qualityScore: number;
  postCount: number;
}

interface PostDraft {
  id: string;
  tone: string;
  content: string;
  createdAt: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  postSnapshot?: string;
}

// ─── Small components ───────────────────────────────────

function QualityDots({ score }: { score: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className={`w-2 h-2 rounded-full ${
            i <= score ? "bg-amber-400" : "bg-zinc-700"
          }`}
        />
      ))}
    </div>
  );
}

function Spinner({ text }: { text: string }) {
  return (
    <div className="py-12 text-center text-zinc-500 text-sm">
      <div className="inline-block w-5 h-5 border-2 border-zinc-600 border-t-indigo-400 rounded-full animate-spin mb-3" />
      <p>{text}</p>
    </div>
  );
}

// ─── Main Page ──────────────────────────────────────────

export default function Home() {
  // ─── Data state ────────────────────────────────────────
  const [calls, setCalls] = useState<Call[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [hasVoice, setHasVoice] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // ─── Pipeline state ────────────────────────────────────
  const [syncing, setSyncing] = useState(false);
  const [buildingVoice, setBuildingVoice] = useState(false);
  const [digesting, setDigesting] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [pipelineMsg, setPipelineMsg] = useState<string | null>(null);
  const [digestProgress, setDigestProgress] = useState<string | null>(null);

  // ─── Post editor state ─────────────────────────────────
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorPost, setEditorPost] = useState("");
  const [editorTheme, setEditorTheme] = useState<Theme | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [iterating, setIterating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);

  // ─── Fetch data ────────────────────────────────────────
  const fetchCalls = useCallback(async () => {
    const res = await fetch("/api/calls");
    setCalls(await res.json());
  }, []);

  const fetchThemes = useCallback(async () => {
    const res = await fetch("/api/themes");
    if (res.ok) setThemes(await res.json());
  }, []);

  const checkVoice = useCallback(async () => {
    const res = await fetch("/api/voice");
    const data = await res.json();
    setHasVoice(!!data.profile);
  }, []);

  useEffect(() => {
    fetchCalls();
    fetchThemes();
    checkVoice();
  }, [fetchCalls, fetchThemes, checkVoice]);

  // ─── Pipeline actions ──────────────────────────────────

  async function syncFromGrain() {
    setSyncing(true);
    setPipelineMsg(null);
    const res = await fetch("/api/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync_grain" }),
    });
    const data = await res.json();
    setPipelineMsg(res.ok ? data.message : `Error: ${data.error}`);
    if (res.ok) await fetchCalls();
    setSyncing(false);
  }

  async function buildVoice() {
    setBuildingVoice(true);
    setPipelineMsg("Building voice profile from your transcripts...");
    const res = await fetch("/api/voice/build", { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      setPipelineMsg("Voice profile built successfully");
      setHasVoice(true);
    } else {
      setPipelineMsg(`Error: ${data.error}`);
    }
    setBuildingVoice(false);
  }

  async function digestCalls() {
    setDigesting(true);
    setPipelineMsg(null);
    let totalDigested = 0;
    let remaining = 1; // start the loop

    while (remaining > 0) {
      const res = await fetch("/api/calls/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 10 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPipelineMsg(`Error: ${data.error}`);
        break;
      }
      totalDigested += data.digested;
      remaining = data.remaining;
      setDigestProgress(`Digested ${totalDigested} calls (${remaining} remaining)...`);
      if (data.digested === 0) break; // nothing more to digest
    }

    setDigestProgress(null);
    setPipelineMsg(`Finished digesting ${totalDigested} calls`);
    await fetchCalls();
    setDigesting(false);
  }

  async function discoverThemes() {
    setDiscovering(true);
    setPipelineMsg("Analyzing digests to discover cross-call themes...");
    // Clear old themes first
    await fetch("/api/themes", { method: "DELETE" });
    const res = await fetch("/api/themes/discover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 60 }),
    });
    const data = await res.json();
    if (res.ok) {
      setPipelineMsg(`Discovered ${data.count} themes`);
      await fetchThemes();
    } else {
      setPipelineMsg(`Error: ${data.error}`);
    }
    setDiscovering(false);
  }

  // ─── Generate post from theme ──────────────────────────

  type ContentType = "narrative" | "quick_tip" | "crowdsource";

  async function generateFromTheme(theme: Theme, contentType: ContentType) {
    setGeneratingFor(theme.id + ":" + contentType);
    const res = await fetch(`/api/themes/${theme.id}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType }),
    });
    if (res.ok) {
      const draft: PostDraft = await res.json();
      setCopied(false);
      setEditorPost(draft.content);
      setEditorTheme(theme);
      setChatHistory([
        {
          role: "assistant",
          content:
            "Here's your first draft. Tell me how you'd like to refine it -- tone, hook, length, angle, anything.",
          postSnapshot: draft.content,
        },
      ]);
      setChatInput("");
      setEditorOpen(true);
    } else {
      alert("Failed to generate post");
    }
    setGeneratingFor(null);
  }

  // ─── Iterate on post ──────────────────────────────────

  async function handleIterate() {
    if (!chatInput.trim() || iterating) return;
    const instruction = chatInput.trim();
    setChatInput("");
    setIterating(true);

    const userMsg: ChatMessage = { role: "user", content: instruction };
    setChatHistory((prev) => [...prev, userMsg]);

    const apiHistory = chatHistory
      .filter(
        (m) =>
          m.role === "user" ||
          (m.role === "assistant" && m.postSnapshot)
      )
      .map((m) => ({
        role: m.role,
        content:
          m.role === "assistant" ? m.postSnapshot || m.content : m.content,
      }));

    try {
      const res = await fetch("/api/posts/iterate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPost: editorPost,
          theme: editorTheme
            ? { title: editorTheme.title, narrative: editorTheme.narrative }
            : undefined,
          history: apiHistory,
          instruction,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const revised = data.revisedPost;
        const parts = revised.split("\n---\n");
        let commentary = "";
        let newPost = revised;
        if (parts.length >= 2) {
          commentary = parts[0].trim();
          newPost = parts.slice(1).join("\n---\n").trim();
        }
        setEditorPost(newPost);
        setCopied(false);
        setChatHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content: commentary || "Updated. What else?",
            postSnapshot: newPost,
          },
        ]);
      } else {
        const err = await res.json();
        setChatHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Error: ${err.error || "Something went wrong"}`,
          },
        ]);
      }
    } catch (e) {
      setChatHistory((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${String(e)}` },
      ]);
    }
    setIterating(false);
  }

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  useEffect(() => {
    if (editorOpen) setTimeout(() => chatInputRef.current?.focus(), 100);
  }, [editorOpen]);

  // ─── Filtered calls ────────────────────────────────────
  const filteredCalls = calls.filter((c) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.participants.some((p) => p.toLowerCase().includes(q))
    );
  });

  const digestedCount = calls.filter((c) => c.status === "digested" || c.status === "analyzed").length;
  const totalWithTranscript = calls.filter((c) => c.hasTranscript).length;

  // ─── Are we running anything? ──────────────────────────
  const pipelineBusy = syncing || buildingVoice || digesting || discovering;

  // ─── Render ────────────────────────────────────────────
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-8">
      {/* ═══ Left Panel: Calls + Pipeline ═══════════════════ */}
      <div>
        {/* ─── Pipeline controls ──────────────────────────── */}
        <div className="mb-6 p-4 bg-zinc-900 border border-zinc-800 rounded-lg space-y-3">
          <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            Pipeline
          </h2>

          {/* Status indicators */}
          <div className="flex items-center gap-3 text-xs">
            <span className={hasVoice ? "text-emerald-400" : "text-zinc-600"}>
              {hasVoice ? "Voice profile built" : "No voice profile"}
            </span>
            <span className="text-zinc-700">|</span>
            <span className="text-zinc-400">
              {digestedCount}/{totalWithTranscript} digested
            </span>
            <span className="text-zinc-700">|</span>
            <span className="text-zinc-400">
              {themes.length} themes
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={syncFromGrain}
              disabled={pipelineBusy}
              className="text-xs bg-violet-600 hover:bg-violet-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white px-3 py-1.5 rounded-md transition-colors"
            >
              {syncing ? "Syncing..." : "Sync Grain"}
            </button>
            <button
              onClick={buildVoice}
              disabled={pipelineBusy}
              className="text-xs bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white px-3 py-1.5 rounded-md transition-colors"
            >
              {buildingVoice
                ? "Building..."
                : hasVoice
                ? "Rebuild Voice"
                : "Build Voice"}
            </button>
            <button
              onClick={digestCalls}
              disabled={pipelineBusy}
              className="text-xs bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white px-3 py-1.5 rounded-md transition-colors"
            >
              {digesting ? "Digesting..." : "Digest Calls"}
            </button>
            <button
              onClick={discoverThemes}
              disabled={pipelineBusy || digestedCount < 5}
              className="text-xs bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white px-3 py-1.5 rounded-md transition-colors"
            >
              {discovering ? "Discovering..." : "Discover Themes"}
            </button>
          </div>

          {/* Progress / messages */}
          {(pipelineMsg || digestProgress) && (
            <div className="text-xs text-zinc-400 bg-zinc-800/50 px-3 py-2 rounded">
              {digestProgress || pipelineMsg}
            </div>
          )}
        </div>

        {/* ─── Call list ──────────────────────────────────── */}
        <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
          Meetings ({calls.length})
        </h2>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search meetings..."
          className="w-full mb-3 bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-1">
          {filteredCalls.slice(0, 60).map((call) => (
            <div
              key={call.id}
              className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-left"
            >
              <span className="text-xs font-medium leading-tight line-clamp-1 text-zinc-300">
                {call.title}
              </span>
              <div className="flex items-center gap-2 mt-1 text-[10px] text-zinc-600">
                <span>{new Date(call.date).toLocaleDateString()}</span>
                {call.grainId && (
                  <span className="text-violet-500">grain</span>
                )}
                <span
                  className={
                    call.status === "digested"
                      ? "text-amber-500"
                      : call.status === "analyzed"
                      ? "text-emerald-500"
                      : "text-zinc-600"
                  }
                >
                  {call.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ═══ Right Panel: Themes ═══════════════════════════ */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-semibold">Themes</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Cross-call patterns and narratives from your meetings
            </p>
          </div>
        </div>

        {/* Empty states */}
        {themes.length === 0 && !discovering && (
          <div className="py-16 text-center">
            <p className="text-zinc-500 text-sm mb-2">
              No themes discovered yet.
            </p>
            <p className="text-zinc-600 text-xs max-w-md mx-auto">
              Run the pipeline on the left: Sync Grain &#8594; Build Voice &#8594; Digest
              Calls &#8594; Discover Themes
            </p>
          </div>
        )}

        {discovering && <Spinner text="Analyzing your conversations for recurring themes..." />}

        {/* Theme cards */}
        {themes.length > 0 && (
          <div className="space-y-4">
            {themes.map((theme) => (
              <div
                key={theme.id}
                className="p-5 bg-zinc-900 border border-zinc-800 rounded-lg hover:border-zinc-700 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    {/* Header */}
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs px-2 py-0.5 bg-indigo-900/40 text-indigo-300 rounded-full">
                        {theme.angle}
                      </span>
                      <QualityDots score={theme.qualityScore} />
                      <span className="text-[10px] text-zinc-600">
                        {theme.supportingCalls.length} calls
                      </span>
                    </div>

                    {/* Title */}
                    <h3 className="text-base font-semibold mb-2 leading-snug">
                      {theme.title}
                    </h3>

                    {/* Narrative */}
                    <p className="text-sm text-zinc-400 mb-3 leading-relaxed">
                      {theme.narrative}
                    </p>

                    {/* Supporting calls */}
                    <div className="space-y-1.5">
                      {theme.supportingCalls.slice(0, 3).map((sc, i) => (
                        <div
                          key={i}
                          className="text-xs text-zinc-600 border-l-2 border-zinc-800 pl-3"
                        >
                          <span className="text-zinc-500 font-medium">
                            {sc.callTitle}:
                          </span>{" "}
                          {sc.evidence}
                        </div>
                      ))}
                      {theme.supportingCalls.length > 3 && (
                        <p className="text-[10px] text-zinc-700 pl-3">
                          +{theme.supportingCalls.length - 3} more calls
                        </p>
                      )}
                    </div>

                    {/* Tags */}
                    {theme.tags.length > 0 && (
                      <div className="flex gap-1.5 mt-3">
                        {theme.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] px-1.5 py-0.5 bg-zinc-800 text-zinc-500 rounded"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Generate buttons by type */}
                  <div className="flex flex-col gap-1.5 shrink-0 self-start">
                    {([
                      { type: "narrative" as ContentType, label: "Narrative", icon: "pen" },
                      { type: "quick_tip" as ContentType, label: "Quick Tip", icon: "zap" },
                      { type: "crowdsource" as ContentType, label: "Crowdsource", icon: "ask" },
                    ]).map(({ type, label }) => (
                      <button
                        key={type}
                        onClick={() => generateFromTheme(theme, type)}
                        disabled={generatingFor === theme.id + ":" + type}
                        className={`text-xs text-left px-3 py-1.5 rounded-md transition-colors disabled:bg-zinc-800 disabled:text-zinc-600 ${
                          type === "narrative"
                            ? "bg-indigo-600 hover:bg-indigo-500 text-white"
                            : type === "quick_tip"
                            ? "bg-amber-600 hover:bg-amber-500 text-white"
                            : "bg-sky-600 hover:bg-sky-500 text-white"
                        }`}
                      >
                        {generatingFor === theme.id + ":" + type
                          ? "Writing..."
                          : label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ═══ Post Editor Overlay ═══════════════════════════ */}
      {editorOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-stretch z-50">
          <div className="flex w-full h-full">
            {/* ─── Left: Post ────────────────────────────── */}
            <div className="flex-1 flex flex-col p-6 min-w-0">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-white">
                    LinkedIn Post
                  </h3>
                  {editorTheme && (
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Theme: {editorTheme.title.slice(0, 80)}
                      {editorTheme.title.length > 80 ? "..." : ""}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-500">
                    {editorPost.length} chars
                  </span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(editorPost);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-md transition-colors"
                  >
                    {copied ? "Copied!" : "Copy"}
                  </button>
                  <button
                    onClick={() => setEditorOpen(false)}
                    className="text-xs bg-zinc-700 hover:bg-zinc-600 text-zinc-300 px-3 py-1.5 rounded-md transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>

              <textarea
                value={editorPost}
                onChange={(e) => {
                  setEditorPost(e.target.value);
                  setCopied(false);
                }}
                className="flex-1 w-full bg-zinc-900 border border-zinc-700 rounded-lg px-5 py-4 text-sm leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                placeholder="Your post will appear here..."
              />

              <div className="mt-3 flex items-center gap-4 text-xs text-zinc-600">
                <span>
                  {editorPost.length <= 1300
                    ? "Good length for LinkedIn"
                    : "Consider trimming -- over 1300 chars"}
                </span>
                <span>
                  ~{Math.ceil(editorPost.split(/\s+/).length / 200)} min read
                </span>
              </div>
            </div>

            {/* ─── Right: Chat ───────────────────────────── */}
            <div className="w-[380px] border-l border-zinc-800 flex flex-col bg-zinc-950">
              <div className="px-4 py-3 border-b border-zinc-800">
                <h4 className="text-sm font-medium text-zinc-300">
                  Refine with AI
                </h4>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Ask for changes -- tone, hook, length, angle, anything
                </p>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {chatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] px-3 py-2 rounded-lg text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))}
                {iterating && (
                  <div className="flex justify-start">
                    <div className="bg-zinc-800 text-zinc-400 px-3 py-2 rounded-lg text-sm">
                      <span className="inline-flex gap-1">
                        <span className="animate-pulse">Revising</span>
                        <span className="animate-bounce" style={{ animationDelay: "0.1s" }}>.</span>
                        <span className="animate-bounce" style={{ animationDelay: "0.2s" }}>.</span>
                        <span className="animate-bounce" style={{ animationDelay: "0.3s" }}>.</span>
                      </span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {chatHistory.length <= 1 && (
                <div className="px-4 pb-2 flex flex-wrap gap-1.5">
                  {[
                    "Make it punchier",
                    "Add a personal story",
                    "More contrarian",
                    "Shorter",
                    "Different hook",
                    "More vulnerable",
                  ].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setChatInput(s);
                        setTimeout(() => chatInputRef.current?.focus(), 50);
                      }}
                      className="text-[11px] px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 rounded-md transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3 border-t border-zinc-800">
                <div className="flex gap-2">
                  <textarea
                    ref={chatInputRef}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleIterate();
                      }
                    }}
                    placeholder="e.g. Make the hook more contrarian..."
                    rows={2}
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm placeholder-zinc-500 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                  <button
                    onClick={handleIterate}
                    disabled={iterating || !chatInput.trim()}
                    className="self-end bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white px-3 py-2 rounded-lg text-sm transition-colors"
                  >
                    Send
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
