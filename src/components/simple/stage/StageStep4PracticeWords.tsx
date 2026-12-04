import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Mic, RefreshCw, Volume2 } from "lucide-react";
import type { MyWordRecord, OxfordWord, StoryPart, Word350Entry } from "@/lib/simple/schemas";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { resolveDisplayArabic } from "@/lib/simple/arabic";
import { scoreSpokenWordMatch } from "@/lib/simple/typing-matcher";
import {
  analyzeLowPronunciation,
  analyzeTypingMistakes,
  type TypingMistakeEvent,
} from "@/lib/simple/explain/typing-speech";
import { createMyWordRecord } from "@/lib/simple/word-bank";
import { useSpeechRecognition } from "@/lib/simple/useSpeechRecognition";
import { useSimpleStoreActions } from "@/lib/simple/store/useSimpleStore";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";
import { HelperDock } from "@/components/simple/stage/HelperDock";
import { ArabicText } from "@/components/simple/stage/ArabicText";
import { TapTranslate } from "@/components/simple/stage/TapTranslate";
import { InlineTextTypist } from "@/components/simple/stage/InlineTextTypist";

interface StageStep4PracticeWordsProps {
  story: StoryPart;
  pickedWords: string[];
  words350: readonly Word350Entry[];
  oxford: readonly OxfordWord[];
  existingMyWords: readonly MyWordRecord[];
  showArabic: boolean;
  showDraftArabic?: boolean;
  initialWordIndex?: number;
  sessionPaused?: boolean;
  onSaveWord: (record: MyWordRecord) => Promise<unknown>;
  onMarkPracticed: (word: string) => void;
  onProgressReport?: (wordIndex: number, totalWords: number) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

export function StageStep4PracticeWords({
  story,
  pickedWords,
  words350,
  oxford,
  existingMyWords,
  showArabic,
  showDraftArabic = true,
  initialWordIndex = 0,
  sessionPaused = false,
  onSaveWord,
  onMarkPracticed,
  onProgressReport,
  onBackStep,
  onCompleteStep,
}: StageStep4PracticeWordsProps) {
  const wordsList = useMemo(() => {
    if (pickedWords.length > 0) return pickedWords;
    const defaults = new Set<string>();
    for (const s of story.sentences) {
      for (const w of s.newWords) defaults.add(w.toLowerCase());
      if (defaults.size >= 4) break;
    }
    return defaults.size > 0 ? Array.from(defaults) : ["story", "teacher", "room"];
  }, [pickedWords, story.sentences]);

  const clampedStart = Math.max(0, Math.min(Math.max(0, wordsList.length - 1), initialWordIndex));
  const [activeIdx, setActiveIdx] = useState(clampedStart);
  const [typingInProgress, setTypingInProgress] = useState(false);
  const savedSetRef = useRef(new Set<string>());

  useEffect(() => {
    onProgressReport?.(activeIdx + 1, wordsList.length);
  }, [activeIdx, wordsList.length]);

  useEffect(() => {
    return () => {
      audioManager.stop();
    };
  }, []);

  useEffect(() => {
    for (const raw of wordsList) {
      const clean = raw.toLowerCase();
      if (savedSetRef.current.has(clean)) continue;
      savedSetRef.current.add(clean);

      const already = existingMyWords.find((m) => m.word.toLowerCase() === clean);
      if (already) continue;

      const match350 = words350.find((w) => w.word.toLowerCase() === clean);
      const matchOx = oxford.find((o) => o.word.toLowerCase() === clean);
      const storySentences = story.sentences
        .filter((s) => new RegExp(`\\b${clean}\\b`, "i").test(s.text))
        .map((s) => s.text);

      const examples = [
        ...storySentences,
        ...(match350?.exampleEn ? [match350.exampleEn] : []),
      ].slice(0, 3);

      const rec = createMyWordRecord({
        word: clean,
        pos: match350?.pos ?? matchOx?.pos ?? "word",
        meaningEn:
          match350?.exampleEn ??
          (storySentences[0] ? `Used in: "${storySentences[0]}"` : `Saved from ${story.title}`),
        meaningAr: match350?.arMeaning ?? null,
        examples,
        audioUrl: story.audioUrl,
        source: {
          stageId: story.id,
          part: story.partNumber,
          stepName: "Pick words",
          ...(storySentences[0] ? { sentenceText: storySentences[0] } : {}),
        },
      });
      void onSaveWord(rec);
    }
  }, [wordsList, existingMyWords, words350, oxford, story, onSaveWord]);

  const jumpToWord = (nextIdx: number) => {
    audioManager.stop();
    setTypingInProgress(false);
    setActiveIdx(Math.max(0, Math.min(wordsList.length - 1, nextIdx)));
  };

  const handlePrimaryWord = () => {
    audioManager.stop();
    if (activeIdx < wordsList.length - 1) {
      jumpToWord(activeIdx + 1);
    } else {
      onCompleteStep();
    }
  };

  useRegisterSessionFooter(
    {
      backLabel: "Back",
      backDisabled: activeIdx <= 0 && !onBackStep,
      onBack: () => {
        audioManager.stop();
        if (activeIdx > 0) {
          jumpToWord(activeIdx - 1);
        } else {
          onBackStep?.();
        }
      },
      primaryLabel: activeIdx < wordsList.length - 1 ? "Next word" : "Continue to reading",
      onPrimary: handlePrimaryWord,
      pageIndex: activeIdx,
      totalPages: wordsList.length,
      onJumpPage: jumpToWord,
      typingInProgress,
      centerStat: `word ${activeIdx + 1} of ${wordsList.length}`,
    },
    [activeIdx, wordsList.length, typingInProgress, onBackStep, onCompleteStep],
  );

  const word = wordsList[activeIdx] ?? wordsList[0] ?? "story";

  return (
    <WordPracticeView
      key={`${word}-${activeIdx}`}
      word={word}
      index={activeIdx}
      total={wordsList.length}
      story={story}
      words350={words350}
      oxford={oxford}
      showArabic={showArabic}
      showDraftArabic={showDraftArabic}
      sessionPaused={sessionPaused}
      onTypingStateChange={setTypingInProgress}
      onPracticed={() => onMarkPracticed(word)}
      onNextWord={handlePrimaryWord}
    />
  );
}

function WordPracticeView({
  word,
  index,
  total,
  story,
  words350,
  oxford,
  showArabic,
  showDraftArabic,
  sessionPaused,
  onTypingStateChange,
  onPracticed,
  onNextWord,
}: {
  word: string;
  index: number;
  total: number;
  story: StoryPart;
  words350: readonly Word350Entry[];
  oxford: readonly OxfordWord[];
  showArabic: boolean;
  showDraftArabic: boolean;
  sessionPaused: boolean;
  onTypingStateChange: (typing: boolean) => void;
  onPracticed: () => void;
  onNextWord: () => void;
}) {
  const clean = word.toLowerCase();
  const match350 = words350.find((w) => w.word.toLowerCase() === clean);
  const matchOx = oxford.find((o) => o.word.toLowerCase() === clean);
  const pos = match350?.pos ?? matchOx?.pos ?? "word";
  const resolvedMeaningAr = resolveDisplayArabic(showArabic, word, match350?.arMeaning, {
    showDraftArabic,
    kind: "word",
  });

  const examples = useMemo(() => {
    const matchedStory = story.sentences.filter((s) =>
      new RegExp(`\\b${clean}\\b`, "i").test(s.text),
    );
    const list: Array<{ text: string; arabic: string | null }> = matchedStory.map((s) => ({
      text: s.text,
      arabic: s.arabic,
    }));
    if (match350?.exampleEn && !list.some((item) => item.text === match350.exampleEn)) {
      list.push({ text: match350.exampleEn, arabic: match350.exampleAr ?? null });
    }
    return list.slice(0, 3);
  }, [story.sentences, clean, match350]);

  const [matchPct, setMatchPct] = useState<number | null>(null);
  const [spokenTranscript, setSpokenTranscript] = useState("");
  const [typingErrors, setTypingErrors] = useState<TypingMistakeEvent[]>([]);
  const [typeMatched, setTypeMatched] = useState(false);
  const [typeResetNonce, setTypeResetNonce] = useState(0);
  const [typeFocusSignal, setTypeFocusSignal] = useState(0);
  const [showExampleDock, setShowExampleDock] = useState(true);
  const [exampleIdx, setExampleIdx] = useState(0);

  const { recordMistake } = useSimpleStoreActions();
  const speech = useSpeechRecognition({
    continuous: true,
    interimResults: true,
    lang: "en-US",
    paused: sessionPaused,
    onFinalSegment: (_segment, fullTranscript) => {
      const score = scoreSpokenWordMatch(word, fullTranscript);
      setMatchPct(score);
      setSpokenTranscript(fullTranscript);
      onPracticed();
      const lowPron = analyzeLowPronunciation({
        expectedText: word,
        transcript: fullTranscript,
        scorePct: score,
      });
      if (lowPron.isLowScore) {
        const heard = fullTranscript.trim() || "(unclear)";
        void recordMistake({
          kind: "pronunciation",
          prompt: `Pronounce "${word}" aloud`,
          userAnswer: heard,
          correctAnswer: word,
          whyWrong: `Unrecognised sound for "${word}" (match ${score}%).`,
          whyRight: "Listen to the audio and stress the syllables clearly.",
          why: `Unrecognised word "${word}" in "${heard}" (match ${score}%).`,
          tip: "Listen first and repeat slowly.",
          ruleId: null,
          wordId: null,
          word: clean,
          stageId: story.id,
          sourceLabel: `Stage ${story.partNumber} · Step 4 · Practice words`,
          itemSnapshot: {
            exerciseType: "pronunciation",
            prompt: `Say "${word}" aloud`,
            options: [],
            correctAnswer: word,
            audioText: word,
            word: clean,
          },
        });
      }
    },
  });

  useEffect(() => {
    if (speech.shouldFallbackToText) {
      setTypeFocusSignal((s) => s + 1);
    }
  }, [speech.shouldFallbackToText]);

  const handleActivateTyping = () => {
    if (typeMatched) {
      setTypeMatched(false);
      setTypeResetNonce((n) => n + 1);
    }
    setTypeFocusSignal((s) => s + 1);
  };

  const safeExampleIdx = Math.max(0, Math.min(Math.max(0, examples.length - 1), exampleIdx));
  const activeExample = examples[safeExampleIdx] ?? examples[0] ?? null;

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col justify-center overflow-hidden">
      <div
        className={`dh-fade-up flex h-full min-h-0 flex-col justify-center gap-3.5 pb-[6vh] ${
          showExampleDock ? "lg:pr-[380px]" : ""
        }`}
      >
        <p className="text-sm font-semibold text-[#a8a2a3]">
          {pos} · word {index + 1} of {total}
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 max-w-full flex-1">
            <InlineTextTypist
              targetText={word}
              resetKey={`${clean}-${typeResetNonce}`}
              focusSignal={typeFocusSignal}
              active={!sessionPaused}
              autoAdvanceDelayMs={0}
              align="left"
              ariaLabel={`Type the word ${word}`}
              textClassName="max-w-full break-words text-[clamp(48px,7vw,120px)] font-extrabold leading-[1.04] tracking-tight xl:text-[clamp(72px,10vw,150px)]"
              onDirtyChange={onTypingStateChange}
              onWrongKeyDetail={(ev) => setTypingErrors((prev) => [...prev, ev])}
              onComplete={() => {
                setTypeMatched(true);
                onPracticed();
              }}
              onEnterWhenComplete={onNextWord}
            />
          </div>
          <button
            type="button"
            onClick={() => audioManager.speakText(word)}
            aria-label={`Listen to ${word}`}
            className="flex size-14 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#1b1819] text-[#2fd37a] hover:bg-[#231f21]"
          >
            <Volume2 className="size-6" aria-hidden="true" />
          </button>
        </div>

        {resolvedMeaningAr && (
          <ArabicText
            text={resolvedMeaningAr.text}
            source={resolvedMeaningAr.source}
            fontSizePx={20}
            muted={true}
          />
        )}

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              if (speech.listening) {
                speech.stop();
              } else {
                speech.setTranscript("");
                void speech.start({ continuous: true });
              }
            }}
            aria-pressed={speech.listening}
            className={`dh-simple-btn min-h-[56px] px-7 text-base ${
              speech.listening
                ? "dh-mic-pulse border border-[#ff5d5d]/50 bg-[#2a1718] text-[#ffb4a8]"
                : "dh-simple-btn-primary"
            }`}
          >
            <Mic className="size-5" aria-hidden="true" />
            <span>{speech.listening ? "Stop" : "Say it"}</span>
          </button>
          <button
            type="button"
            onClick={handleActivateTyping}
            className="dh-simple-btn dh-simple-btn-surface min-h-[56px] px-7 text-base"
          >
            Type it
          </button>
        </div>

        {(speech.listening || speech.displayTranscript) && (
          <p className="text-sm leading-relaxed text-[#a8a2a3]">
            Heard:{" "}
            {speech.transcript && <span className="text-[#f4f1f0]">{speech.transcript}</span>}
            {speech.transcript && speech.interimTranscript ? " " : ""}
            {speech.interimTranscript && (
              <span className="text-[#a8a2a3] italic">{speech.interimTranscript}</span>
            )}
            {!speech.transcript && !speech.interimTranscript && "listening..."}
            {speech.restartCount > 0 && ` · Mic restarted ${speech.restartCount}x`}
          </p>
        )}

        {typeMatched && (
          <p className="text-sm font-semibold text-[#2fd37a]">
            Matched cleanly · press Enter or Next for the next word
          </p>
        )}

        {matchPct !== null &&
          (() => {
            const lowPron = analyzeLowPronunciation({
              expectedText: word,
              transcript: spokenTranscript,
              scorePct: matchPct,
            });
            if (!lowPron.isLowScore) {
              return (
                <p className="text-base font-semibold text-[#2fd37a]">
                  Pronunciation match {matchPct}%
                </p>
              );
            }
            return (
              <div
                data-testid="pronunciation-low-feedback"
                className="dh-simple-card flex flex-wrap items-center justify-between gap-3 border-[#ffb454]/45 px-4 py-3 text-sm"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-[#ffb454]">
                    Pronunciation match {matchPct}% — try again
                  </p>
                  <p className="text-xs text-[#f4f1f0]">
                    Unrecognised words: {lowPron.unrecognisedWords.join(", ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => audioManager.speakText(word)}
                  className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-3.5 text-xs text-[#2fd37a]"
                >
                  <Volume2 className="size-3.5" aria-hidden="true" />
                  <span>Play correct audio</span>
                </button>
              </div>
            );
          })()}

        {(() => {
          const typingSummary = analyzeTypingMistakes(typingErrors);
          if (!typingSummary.hasDetailedBreakdown) return null;
          return (
            <div
              data-testid="word-typing-errors-breakdown"
              className="dh-simple-card space-y-1 border-[#ff5d5d]/40 px-4 py-2.5 text-xs"
            >
              <p className="font-bold text-[#ff5d5d]">
                Typing errors ({typingSummary.totalErrors})
              </p>
              <p className="text-[#f4f1f0]">
                Mistaken keys:{" "}
                {typingSummary.mistakenChars
                  .map((c) => `${c.label} (×${c.count})`)
                  .join(", ")}
              </p>
              <p className="text-[#a8a2a3]">
                Most mistyped words:{" "}
                {typingSummary.mostMistypedWords
                  .map((w) => `${w.word} (×${w.count})`)
                  .join(", ")}
              </p>
            </div>
          );
        })()}

        {speech.errorMessage && (
          <div className="dh-simple-card flex w-full flex-col gap-3 border-[#ffb454]/40 p-4 text-sm text-[#ffb454]">
            <p className="leading-relaxed">{speech.errorMessage}</p>
            <div className="flex flex-wrap gap-2">
              {speech.supported && (
                <button
                  type="button"
                  onClick={() => void speech.retryPermission()}
                  className="dh-simple-btn dh-simple-btn-surface min-h-[44px] px-4 text-xs text-[#f4f1f0]"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleActivateTyping}
                className="dh-simple-btn dh-simple-btn-surface min-h-[44px] px-4 text-xs text-[#f4f1f0]"
              >
                Type instead
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex min-h-[40px] items-center gap-2 rounded-[14px] border border-[#2b2728] bg-[#1b1819] px-4 text-xs font-semibold text-[#2fd37a]">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span>Saved to My Words</span>
          </span>
          {!showExampleDock && (
            <button
              type="button"
              onClick={() => setShowExampleDock(true)}
              className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-3.5 text-xs"
            >
              Show example sentence
            </button>
          )}
        </div>
      </div>

      <HelperDock
        title="Example sentence"
        stepKey="step-4"
        open={showExampleDock}
        onOpenChange={setShowExampleDock}
      >
        {!activeExample ? (
          <p className="text-sm text-[#a8a2a3]">No additional example sentence in this unit.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <TapTranslate
                englishText={activeExample.text}
                verifiedArabic={activeExample.arabic}
                showArabic={showArabic}
                showDraftArabic={showDraftArabic}
                kind="sentence"
                className="flex-1"
                englishClassName="text-lg font-bold leading-snug text-[#f4f1f0]"
              />
              <button
                type="button"
                onClick={() => audioManager.speakText(activeExample.text)}
                aria-label={`Play example ${safeExampleIdx + 1}`}
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a] hover:bg-[#231f21]"
              >
                <Volume2 className="size-5" aria-hidden="true" />
              </button>
            </div>

            {examples.length > 1 && (
              <div className="flex items-center justify-between border-t border-[#2b2728] pt-2 text-xs text-[#a8a2a3]">
                <span>
                  Sentence {safeExampleIdx + 1} of {examples.length}
                </span>
                <div className="flex gap-1.5">
                  {examples.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setExampleIdx(i)}
                      aria-label={`Show example ${i + 1}`}
                      className={`min-h-[28px] rounded-md border px-2 font-semibold ${
                        i === safeExampleIdx
                          ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#2fd37a]"
                          : "border-[#2b2728] bg-[#0f0d0e] text-[#a8a2a3]"
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </HelperDock>
    </div>
  );
}
