import { useEffect, useState } from "react";
import { Volume2, Mic, Send, Sparkles, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import {
  buildCompactLearnerSummary,
  getLearningPathState,
  getStageById,
  getStages,
} from "@/services/learningPath";
import {
  fetchTutorQuotaStatus,
  getAiQuotaSnapshot,
  isLiveAiTutorEnabled,
  requestTutorChat,
  TUTOR_QUOTA_ADAPTER_NOTICE,
  TUTOR_RESTING_MESSAGE,
} from "@/services/tutor";
import type { AiQuotaState, BoardCard } from "@/services/learningPath.schemas";
import { BoardCardRenderer } from "./WhiteboardDeck";

type ChatTurn = {
  id: string;
  role: "learner" | "tutor";
  text: string;
  followUpQuestion?: string | null;
  suggestedWords?: string[];
  cards?: BoardCard[];
  fromCache?: boolean;
};

const LEVEL_PROMPTS: Record<string, string[]> = {
  A1: [
    "How do I ask politely for bread in a shop?",
    "Give me a quick whiteboard rule for simple present.",
  ],
  A2: [
    "Explain when to use 'going to' vs 'will' for plans.",
    "Practice ordering dinner using polite modal questions.",
  ],
  B1: [
    "Compare Present Perfect vs Past Simple with short examples.",
    "Give me a whiteboard card for 2nd conditionals.",
  ],
  B2: [
    "Explain formal vs informal register for a polite complaint.",
    "Quiz me on modals of deduction with a quick exercise.",
  ],
};

export function TutorPage() {
  const state = getLearningPathState();
  const stages = getStages();
  const [selectedStageId, setSelectedStageId] = useState(state.activeStageId);
  const activeStage = getStageById(selectedStageId) ?? stages[0];
  const levelKey = activeStage?.level ?? "A1";
  const summary = buildCompactLearnerSummary({ ...state, activeStageId: selectedStageId });

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: "welcome-turn",
      role: "tutor",
      text: `Welcome! I'm tuned to Stage ${selectedStageId} (${levelKey}). Ask a quick grammar or vocabulary question, or write a sentence to practice.`,
      followUpQuestion: "What topic from today's stage would you like to practice?",
      suggestedWords: summary.targetWords.slice(0, 3),
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [restingMsg, setRestingMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuotaSnapshot());
  const speech = useSpeechRecognition("en-US");
  const liveEnabled = isLiveAiTutorEnabled();

  useEffect(() => {
    let active = true;
    void fetchTutorQuotaStatus(selectedStageId).then((q) => {
      if (active) setQuota(q);
    });
    return () => {
      active = false;
    };
  }, [selectedStageId]);

  const quotaPct = Math.min(100, Math.round((quota.callsUsed / Math.max(1, quota.dailyLimit)) * 100));

  async function sendTurn(rawText?: string) {
    const clean = (rawText ?? input).trim();
    if (!clean || sending) return;
    setRestingMsg(null);
    setNoticeMsg(null);
    setSending(true);
    if (!rawText) setInput("");

    const learnerTurn: ChatTurn = {
      id: `learner-${Date.now()}`,
      role: "learner",
      text: clean,
    };
    const nextHistory = [...messages, learnerTurn].slice(-8);
    setMessages(nextHistory);

    try {
      const res = await requestTutorChat({
        message: clean,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        stageCode: selectedStageId,
        ...(activeStage
          ? { currentUnitText: `${activeStage.title}: ${activeStage.description}` }
          : {}),
      });

      setQuota(res.quota);
      if (res.status === "resting") {
        setRestingMsg(res.fallbackMessage ?? TUTOR_RESTING_MESSAGE);
      }
      if (res.notice) setNoticeMsg(res.notice);

      const tutorTurn: ChatTurn = {
        id: `tutor-${Date.now() + 1}`,
        role: "tutor",
        text: res.data.replyText,
        followUpQuestion: res.data.followUpQuestion,
        suggestedWords: res.data.suggestedWords,
        cards: res.data.cards,
        fromCache: res.fromCache,
      };
      setMessages((cur) => [...cur, tutorTurn]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`AI English Tutor · ${liveEnabled ? "Live Gemini Flash-Lite" : "Prepared Mock Mode"}`}
        title="Free Conversation & Whiteboard"
        action={
          <div className="flex items-center gap-2">
            <label htmlFor="tutor-stage-select" className="text-xs font-medium text-muted-foreground">
              Level / Stage
            </label>
            <select
              id="tutor-stage-select"
              value={selectedStageId}
              onChange={(e) => setSelectedStageId(e.target.value)}
              className="field min-h-10 w-36 text-sm"
            >
              {stages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.id} · {st.title}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <section className="surface-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium">
              Stage {selectedStageId} ({levelKey}) · Weak focus:{" "}
              {summary.weakSkills.join(", ") || "balanced"}
            </p>
            <p className="text-xs text-muted-foreground">
              {liveEnabled ? TUTOR_QUOTA_ADAPTER_NOTICE : "Mock responses active (enable VITE_ENABLE_LIVE_AI_TUTOR=true for Gemini)."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div
              className="h-2.5 w-36 overflow-hidden rounded-full bg-surface"
              role="progressbar"
              aria-label="Daily tutor quota"
              aria-valuenow={quota.callsUsed}
              aria-valuemin={0}
              aria-valuemax={quota.dailyLimit}
            >
              <div className="h-full bg-primary transition-all" style={{ width: `${quotaPct}%` }} />
            </div>
            <span className="text-xs tabular-nums text-muted-foreground">
              {quota.callsUsed} / {quota.dailyLimit} calls · {quota.cacheHits} cached
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(LEVEL_PROMPTS[levelKey] ?? LEVEL_PROMPTS["A1"] ?? []).map((starter) => (
            <Button
              key={starter}
              variant="unstyled"
              size="content"
              onClick={() => void sendTurn(starter)}
              className="btn btn-secondary min-h-9 px-3 text-xs"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {starter}
            </Button>
          ))}
        </div>
      </section>

      {restingMsg && (
        <div role="status" className="surface-card flex items-center gap-2 p-4 text-sm">
          <AlertCircle className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
          <span>{restingMsg}</span>
        </div>
      )}

      {noticeMsg && !restingMsg && (
        <p className="text-xs text-muted-foreground">{noticeMsg}</p>
      )}

      <section className="surface-card space-y-4 p-5" aria-label="Tutor conversation">
        <div className="space-y-4">
          {messages.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-lg border p-4 ${
                turn.role === "learner" ? "ml-auto max-w-2xl bg-primary-soft/40" : "bg-surface/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow">
                  {turn.role === "learner" ? "You" : `Tutor (${selectedStageId})`}
                  {turn.fromCache ? " · Cached" : ""}
                </p>
                {turn.role === "tutor" && (
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => speak(turn.text)}
                    aria-label="Read tutor reply aloud"
                    className="btn btn-ghost min-h-8 px-2.5 text-xs"
                  >
                    <Volume2 className="size-3.5" aria-hidden="true" />
                    Listen
                  </Button>
                )}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed">{turn.text}</p>
              {turn.followUpQuestion && (
                <p className="mt-2 text-xs font-medium text-brand-text">
                  Next prompt: {turn.followUpQuestion}
                </p>
              )}
              {turn.suggestedWords && turn.suggestedWords.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Try using: {turn.suggestedWords.join(", ")}
                </p>
              )}
              {turn.cards && turn.cards.length > 0 && (
                <div className="mt-3 space-y-3">
                  {turn.cards.map((card) => (
                    <BoardCardRenderer
                      key={card.id}
                      card={card}
                      showArabicHints={state.showArabicHints}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendTurn();
          }}
          className="flex flex-col gap-2 border-t pt-4 sm:flex-row"
        >
          <input
            type="text"
            value={
              speech.status === "listening"
                ? `${speech.finalText} ${speech.interim}`.trim()
                : input
            }
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Practice English at Stage ${selectedStageId} or ask for a whiteboard card...`}
            aria-label="Message the English tutor"
            className="field"
          />
          <div className="flex gap-2">
            {speech.supported && (
              <Button
                variant="unstyled"
                size="content"
                type="button"
                onClick={() => {
                  if (speech.status === "listening") {
                    void speech.stopAndWait().then((txt) => {
                      if (txt) setInput(txt);
                    });
                  } else {
                    speech.setText("");
                    speech.start();
                  }
                }}
                aria-label={speech.status === "listening" ? "Stop voice input" : "Speak message"}
                className="btn btn-secondary min-h-11 px-3"
              >
                <Mic className="size-4" aria-hidden="true" />
                {speech.status === "listening" ? "Stop" : "Voice"}
              </Button>
            )}
            <Button
              variant="unstyled"
              size="content"
              type="submit"
              disabled={sending || !input.trim()}
              className="btn btn-primary min-h-11 px-4 whitespace-nowrap"
            >
              <Send className="size-4" aria-hidden="true" />
              {sending ? "Sending..." : "Send"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
