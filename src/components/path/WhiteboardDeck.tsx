import { useState } from "react";
import { Volume2, Mic, Send, Sparkles, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import {
  getAiQuotaSnapshot,
  isLiveAiTutorEnabled,
  requestTutorWhiteboard,
  simulateAi429Cooldown,
  TUTOR_QUOTA_ADAPTER_NOTICE,
  TUTOR_RESTING_MESSAGE,
} from "@/services/tutor";
import type { AiQuotaState, BoardCard } from "@/services/learningPath.schemas";

export function BoardCardRenderer({
  card,
  showArabicHints,
}: {
  card: BoardCard;
  showArabicHints: boolean;
}) {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  switch (card.kind) {
    case "explanation":
      return (
        <article className="surface-card space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Whiteboard · Rule</p>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(card.ruleSummary)}
              aria-label={`Listen to rule ${card.title}`}
              className="btn btn-ghost min-h-9 px-2.5 text-xs"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Listen
            </Button>
          </div>
          <h3 className="text-lg font-semibold text-balance">{card.title}</h3>
          <p className="text-sm leading-relaxed text-foreground/90">{card.ruleSummary}</p>
          <ul className="space-y-2 border-t pt-3">
            {card.examples.map((ex, i) => (
              <li key={i} className="flex items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-medium">{ex.en}</span>
                  {ex.note && (
                    <span className="ml-2 text-xs text-muted-foreground">· {ex.note}</span>
                  )}
                </div>
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => speak(ex.en)}
                  aria-label={`Play example: ${ex.en}`}
                  className="btn btn-ghost size-9 shrink-0 p-0"
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {showArabicHints && card.arabicHint && (
            <p dir="rtl" lang="ar" className="border-t pt-2 text-sm text-muted-foreground">
              {card.arabicHint}
            </p>
          )}
        </article>
      );

    case "comparison":
      return (
        <article className="surface-card space-y-3 p-5">
          <p className="eyebrow">Whiteboard · Comparison</p>
          <h3 className="text-lg font-semibold text-balance">{card.title}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">{card.leftLabel}</th>
                  <th className="py-2 pr-3 font-semibold">{card.rightLabel}</th>
                  <th className="py-2 font-semibold">Why it matters</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {card.rows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-3 font-medium">{row.left}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{row.right}</td>
                    <td className="py-2.5 text-xs text-muted-foreground">{row.difference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      );

    case "sound_word":
      return (
        <article className="surface-card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Whiteboard · Sound & Word</p>
              <div className="mt-1 flex items-baseline gap-2">
                <h3 className="text-xl font-semibold">{card.word}</h3>
                {card.ipa && (
                  <span className="font-mono text-xs text-muted-foreground">{card.ipa}</span>
                )}
              </div>
            </div>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(card.word)}
              aria-label={`Pronounce ${card.word}`}
              className="btn btn-secondary min-h-10 px-3 text-xs"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Word
            </Button>
          </div>
          <p className="text-sm">{card.englishDefinition}</p>
          {card.synonyms.length > 0 && (
            <p className="text-xs text-muted-foreground">Similar: {card.synonyms.join(", ")}</p>
          )}
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <p className="text-sm italic text-foreground/90">{card.sentence}</p>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(card.sentence)}
              aria-label={`Play sentence: ${card.sentence}`}
              className="btn btn-ghost size-9 shrink-0 p-0"
            >
              <Volume2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {showArabicHints && card.arabicHint && (
            <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
              {card.arabicHint}
            </p>
          )}
        </article>
      );

    case "exercise": {
      const isCorrect = checked && selectedOption === card.correctAnswer;
      return (
        <article className="surface-card space-y-3 p-5">
          <p className="eyebrow">Whiteboard · Quick Check</p>
          <p className="text-base font-semibold">{card.prompt}</p>
          <div className="grid gap-2">
            {card.options.map((opt) => (
              <Button
                key={opt}
                variant="unstyled"
                size="content"
                onClick={() => {
                  setSelectedOption(opt);
                  setChecked(false);
                }}
                className={`min-h-11 justify-start rounded-md border px-3 py-2 text-left text-sm transition ${
                  selectedOption === opt
                    ? "border-primary bg-primary-soft font-semibold"
                    : "hover:bg-surface"
                }`}
              >
                {opt}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              variant="unstyled"
              size="content"
              disabled={!selectedOption}
              onClick={() => setChecked(true)}
              className="btn btn-primary min-h-10 px-4 text-sm"
            >
              Check answer
            </Button>
            {checked && (
              <p className="text-sm">
                <span className="font-semibold">{isCorrect ? "Correct:" : "Review:"}</span>{" "}
                {card.explanation}
              </p>
            )}
          </div>
        </article>
      );
    }

    case "word_family":
      return (
        <article className="surface-card space-y-3 p-5">
          <p className="eyebrow">Whiteboard · Word Family</p>
          <h3 className="text-lg font-semibold">Base word: {card.baseWord}</h3>
          <ul className="divide-y text-sm">
            {card.members.map((m) => (
              <li key={m.word} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <span className="font-semibold">{m.word}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {card.baseWord} + {m.affix} · {m.partOfSpeech}
                  </span>
                </div>
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => speak(m.word)}
                  aria-label={`Play ${m.word}`}
                  className="btn btn-ghost size-9 p-0"
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </article>
      );
  }
}

export function WhiteboardDeck({
  cards,
  showArabicHints,
  showTutorDrawer = true,
  stageCode,
  currentUnitText,
}: {
  cards: readonly BoardCard[];
  showArabicHints: boolean;
  showTutorDrawer?: boolean;
  stageCode?: string;
  currentUnitText?: string;
}) {
  const [tutorOpen, setTutorOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [tutorReply, setTutorReply] = useState<string | null>(null);
  const [tutorCards, setTutorCards] = useState<BoardCard[]>([]);
  const [restingMsg, setRestingMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuotaSnapshot());
  const speech = useSpeechRecognition("en-US");
  const liveEnabled = isLiveAiTutorEnabled();
  const quotaPct = Math.min(100, Math.round((quota.callsUsed / Math.max(1, quota.dailyLimit)) * 100));

  async function handleAskTutor(textInput?: string) {
    const query = (textInput ?? prompt).trim();
    if (!query || loading) return;
    setRestingMsg(null);
    setNoticeMsg(null);
    setLoading(true);
    try {
      const res = await requestTutorWhiteboard({
        prompt: query,
        ...(stageCode !== undefined ? { stageCode } : {}),
        ...(currentUnitText !== undefined ? { currentUnitText } : {}),
      });
      setQuota(res.quota);
      if (res.status === "resting") {
        setRestingMsg(res.fallbackMessage ?? TUTOR_RESTING_MESSAGE);
        return;
      }
      setTutorReply(res.data.replyText);
      setTutorCards(res.data.cards);
      setFromCache(res.fromCache);
      setNoticeMsg(res.notice ?? null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4">
        {cards.map((card) => (
          <BoardCardRenderer key={card.id} card={card} showArabicHints={showArabicHints} />
        ))}
      </div>

      {showTutorDrawer && (
        <section className="surface-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-56 flex-1 space-y-1.5">
              <p className="eyebrow">
                {liveEnabled
                  ? "AI Whiteboard Tutor (Live Gemini Flash-Lite)"
                  : "AI Whiteboard Tutor (Mock Free-Tier Preview)"}
              </p>
              <div className="flex items-center gap-3">
                <div
                  className="h-2 w-36 overflow-hidden rounded-full bg-surface"
                  role="progressbar"
                  aria-label="Daily AI tutor quota"
                  aria-valuenow={quota.callsUsed}
                  aria-valuemin={0}
                  aria-valuemax={quota.dailyLimit}
                >
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${quotaPct}%` }}
                  />
                </div>
                <p className="text-xs tabular-nums text-muted-foreground">
                  Daily AI calls: {quota.callsUsed} / {quota.dailyLimit} · Cache hits:{" "}
                  {quota.cacheHits}
                </p>
              </div>
              {liveEnabled && (
                <p className="text-[11px] text-muted-foreground">{TUTOR_QUOTA_ADAPTER_NOTICE}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="unstyled"
                size="content"
                onClick={() => {
                  const next = simulateAi429Cooldown();
                  setQuota(next);
                  setRestingMsg(TUTOR_RESTING_MESSAGE);
                }}
                className="btn btn-ghost min-h-9 px-3 text-xs text-muted-foreground"
              >
                Test 429 fallback
              </Button>
              <Button
                variant="unstyled"
                size="content"
                onClick={() => setTutorOpen((v) => !v)}
                className="btn btn-secondary min-h-10 px-4 text-sm"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                {tutorOpen ? "Hide tutor" : "Ask tutor on whiteboard"}
              </Button>
            </div>
          </div>

          {tutorOpen && (
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask about a grammar rule, word choice, or sentence..."
                  aria-label="Ask AI Tutor"
                  className="field"
                />
                <div className="flex gap-2">
                  {speech.supported && (
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => {
                        if (speech.status === "listening") {
                          void speech.stopAndWait().then((txt) => {
                            if (txt) setPrompt(txt);
                          });
                        } else {
                          speech.setText("");
                          speech.start();
                        }
                      }}
                      aria-label={
                        speech.status === "listening" ? "Stop voice input" : "Speak question"
                      }
                      className="btn btn-secondary min-h-11 px-3"
                    >
                      <Mic className="size-4" aria-hidden="true" />
                      {speech.status === "listening" ? "Stop" : "Voice"}
                    </Button>
                  )}
                  <Button
                    variant="unstyled"
                    size="content"
                    disabled={loading || !prompt.trim()}
                    onClick={() => void handleAskTutor()}
                    className="btn btn-primary min-h-11 px-4 whitespace-nowrap"
                  >
                    <Send className="size-4" aria-hidden="true" />
                    {loading ? "Thinking..." : "Send"}
                  </Button>
                </div>
              </div>

              {restingMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border bg-surface p-3 text-sm"
                >
                  <AlertCircle className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
                  <span>{restingMsg}</span>
                </div>
              )}

              {noticeMsg && !restingMsg && (
                <p className="text-xs text-muted-foreground">{noticeMsg}</p>
              )}

              {tutorReply && !restingMsg && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <p>
                      {tutorReply}{" "}
                      {fromCache && (
                        <span className="text-xs text-muted-foreground">
                          (Served from cache · 0 quota used)
                        </span>
                      )}
                    </p>
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(tutorReply)}
                      className="btn btn-ghost min-h-9 px-2.5 text-xs"
                    >
                      <Volume2 className="size-4" aria-hidden="true" />
                      Read aloud
                    </Button>
                  </div>
                  {tutorCards.map((c) => (
                    <BoardCardRenderer key={c.id} card={c} showArabicHints={showArabicHints} />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
