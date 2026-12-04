import { useState } from "react";
import { Volume2, Mic, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { buildDerivedWord, decomposeWord, type AffixToken } from "@/lib/path/word-family";
import { previewPathFsrsIntervals, type FsrsRatingLabel } from "@/lib/path/fsrs";
import { MOCK_APPROVED_DICTIONARY } from "@/lib/path-mock";
import {
  evaluateStageTestPass,
  getLearningPathState,
  getStageById,
  reviewFsrsItem,
} from "@/services/learningPath";
import {
  getAiQuotaSnapshot,
  requestWritingCorrection,
  TUTOR_RESTING_MESSAGE,
} from "@/services/tutor";
import type { TutorWritingCorrectionResponse } from "@/services/tutor.schemas";
import type { AiQuotaState, StageUnit, TapWordEntry } from "@/services/learningPath.schemas";
import { localSimpleStore } from "@/lib/simple/store/local";
import {
  computePracticeItemScore,
  resolvePracticeFeedback,
  type PracticeFeedbackResolution,
} from "@/lib/simple/practice-feedback";
import { PracticeFeedbackPanel } from "@/components/simple/stage/PracticeFeedbackPanel";
import { groupSegmentsIntoParagraphs } from "@/lib/simple/paragraph-merge";

type UnitDoneFn = (scorePct?: number) => void;

interface PathPracticeAttempt {
  userAnswer: string;
  isCorrect: boolean;
  feedback: PracticeFeedbackResolution;
}

/* ---------------- 6. Blocks Unit (3 drill levels) ---------------- */

export function BlocksUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [blockIdx, setBlockIdx] = useState(0);
  const [levelIdx, setLevelIdx] = useState(0);
  const [orderedTokens, setOrderedTokens] = useState<string[]>([]);
  const [orderAttemptsByBlock, setOrderAttemptsByBlock] = useState<
    Record<string, PathPracticeAttempt>
  >({});
  const [slotWord, setSlotWord] = useState<string>("");
  const [freeText, setFreeText] = useState("");
  if (unit.payload.kind !== "blocks") return null;
  const payload = unit.payload;

  const block = payload.blocks[blockIdx] ?? payload.blocks[0];
  if (!block) return null;

  const scrambled = [...block.templateTokens].sort((a, b) => a.localeCompare(b));
  const targetStr = block.templateTokens.join(" ");
  const assembledStr = orderedTokens.join(" ");
  const orderAttempt = orderAttemptsByBlock[block.id];

  const currentLevel = payload.drillLevels[levelIdx] ?? "order_template";

  function handleCheckOrder() {
    if (!block || orderAttemptsByBlock[block.id] || orderedTokens.length === 0) return;
    const isCorrect = assembledStr === targetStr;
    const feedback = resolvePracticeFeedback({
      source: "path_blocks",
      itemId: block.id,
      prompt: `Order words to build: ${block.frame}`,
      isCorrect,
      userAnswer: assembledStr,
      correctAnswer: targetStr,
      moduleWhyRight: block.exampleSentence,
      moduleWhyWrong: null,
      isFirstAttempt: true,
    });
    setOrderAttemptsByBlock((cur) => ({
      ...cur,
      [block.id]: { userAnswer: assembledStr, isCorrect, feedback },
    }));
    if (!isCorrect) {
      void localSimpleStore.recordMistake({
        kind: "block",
        prompt: `Order words to build: ${block.frame}`,
        userAnswer: assembledStr,
        correctAnswer: targetStr,
        whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
        whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
        ruleId: null,
        wordId: null,
        stageId: unit.stageId,
        sourceLabel: `Path Blocks · ${block.frame}`,
      });
    }
  }

  const blockScorePct = (() => {
    const attempts = Object.values(orderAttemptsByBlock);
    if (attempts.length === 0) return 100;
    const right = attempts.filter((a) => a.isCorrect).length;
    return Math.round((right / payload.blocks.length) * 100);
  })();

  return (
    <section id="unit-block-frame" className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">
            Sentence Blocks · Block {blockIdx + 1} of {payload.blocks.length}
          </p>
          <h3 className="text-xl font-semibold">{block.frame}</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {payload.blocks.map((b, i) => (
            <Button
              key={b.id}
              variant="unstyled"
              size="content"
              onClick={() => {
                setBlockIdx(i);
                setOrderedTokens([]);
                setSlotWord("");
                setFreeText("");
              }}
              className={`min-h-8 rounded border px-2.5 text-xs font-semibold ${
                i === blockIdx ? "border-primary bg-primary-soft" : ""
              }`}
            >
              {i + 1}
            </Button>
          ))}
        </div>
      </div>

      {showArabicHints && block.arabicHint && (
        <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
          {block.arabicHint}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {payload.drillLevels.map((lvl, idx) => (
          <Button
            key={lvl}
            variant="unstyled"
            size="content"
            onClick={() => setLevelIdx(idx)}
            className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
              idx === levelIdx ? "border-primary bg-primary-soft" : "text-muted-foreground"
            }`}
          >
            Level {idx + 1}: {lvl.replaceAll("_", " ")}
          </Button>
        ))}
      </div>

      {currentLevel === "order_template" && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            Tap the words in order to build: <strong>"{block.exampleSentence}"</strong>
          </p>
          <div className="min-h-12 rounded-md border bg-surface p-3 text-sm font-medium">
            {assembledStr || "Tap words below..."}
          </div>
          <div className="flex flex-wrap gap-2">
            {scrambled.map((tok, i) => (
              <Button
                key={`${tok}-${i}`}
                variant="unstyled"
                size="content"
                disabled={Boolean(orderAttempt)}
                onClick={() => setOrderedTokens((cur) => [...cur, tok])}
                className="btn btn-secondary min-h-9 px-3 text-sm"
              >
                {tok}
              </Button>
            ))}
            <Button
              variant="unstyled"
              size="content"
              disabled={Boolean(orderAttempt)}
              onClick={() => setOrderedTokens([])}
              className="btn btn-ghost min-h-9 px-3 text-xs"
            >
              Clear
            </Button>
            <Button
              variant="unstyled"
              size="content"
              disabled={Boolean(orderAttempt) || orderedTokens.length === 0}
              onClick={handleCheckOrder}
              className="btn btn-primary min-h-9 px-4 text-xs"
            >
              Check order
            </Button>
          </div>

          <PracticeFeedbackPanel
            variant="path"
            status={orderAttempt ? (orderAttempt.isCorrect ? "correct" : "wrong") : "idle"}
            userAnswer={orderAttempt?.userAnswer ?? null}
            correctAnswer={targetStr}
            whyRight={orderAttempt?.feedback.whyRight ?? null}
            whyWrong={orderAttempt?.feedback.whyWrong ?? null}
            reviewLink={{ href: "#unit-block-frame", label: "Review the rule" }}
            nextLabel={
              blockIdx < payload.blocks.length - 1 ? "Next" : "Level 2: Fill with my words"
            }
            onNext={
              orderAttempt
                ? () => {
                    if (blockIdx < payload.blocks.length - 1) {
                      setBlockIdx((i) => i + 1);
                      setOrderedTokens([]);
                    } else {
                      setLevelIdx((l) => Math.min(payload.drillLevels.length - 1, l + 1));
                    }
                  }
                : null
            }
            showNextButton={Boolean(orderAttempt)}
            idlePrompt="Arrange the tokens and press Check order."
          />
        </div>
      )}

      {currentLevel === "fill_with_my_words" && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            Choose a stage word to fill the slot in <strong>{block.frame}</strong>:
          </p>
          <div className="flex flex-wrap gap-2">
            {(block.slots[0]?.allowedWords ?? []).map((w) => (
              <Button
                key={w}
                variant="unstyled"
                size="content"
                onClick={() => setSlotWord(w)}
                className={`min-h-9 rounded-md border px-3 text-sm ${
                  slotWord === w ? "border-primary bg-primary-soft font-semibold" : ""
                }`}
              >
                {w}
              </Button>
            ))}
          </div>
          {slotWord && (
            <div className="flex items-center justify-between gap-3 rounded-md border bg-surface p-3">
              <span className="text-sm font-medium">
                {block.frame.replace(/\[[^\]]+\]/, slotWord)}
              </span>
              <Button
                variant="unstyled"
                size="content"
                onClick={() => speak(block.frame.replace(/\[[^\]]+\]/, slotWord))}
                className="btn btn-ghost size-9 p-0"
                aria-label="Play filled block"
              >
                <Volume2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      {currentLevel === "free_sentence" && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            Write your own natural sentence using <strong>{block.frame}</strong>:
          </p>
          <input
            type="text"
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            placeholder={`Example: ${block.exampleSentence}`}
            aria-label="Free sentence using block"
            className="field"
          />
          {freeText.trim() && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(freeText)}
              className="btn btn-secondary min-h-9 px-3 text-xs"
            >
              <Volume2 className="size-3.5" aria-hidden="true" />
              Hear your sentence
            </Button>
          )}
        </div>
      )}

      <div className="flex justify-end border-t pt-4">
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(blockScorePct)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Complete blocks unit
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 7. Reading Unit (95-98% verified coverage) ---------------- */

export function ReadingUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [selectedWord, setSelectedWord] = useState<TapWordEntry | null>(null);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [attemptsById, setAttemptsById] = useState<Record<string, PathPracticeAttempt>>({});
  if (unit.payload.kind !== "reading") return null;
  const payload = unit.payload;

  const glossaryMap = new Map(payload.glossary.map((g) => [g.normalized, g]));
  const totalQs = payload.comprehensionQuestions.length;
  const safeQIdx = Math.max(0, Math.min(Math.max(0, totalQs - 1), questionIdx));
  const currentQ = payload.comprehensionQuestions[safeQIdx];
  const currentAttempt = currentQ ? attemptsById[currentQ.id] : undefined;
  const correctCount = payload.comprehensionQuestions.filter(
    (q) => attemptsById[q.id]?.isCorrect,
  ).length;
  const scorePct = totalQs > 0 ? Math.round((correctCount / totalQs) * 100) : 100;

  function handleSelectReadingAnswer(opt: string) {
    if (!currentQ || attemptsById[currentQ.id]) return;
    const isCorrect = opt === currentQ.correctAnswer;
    const feedback = resolvePracticeFeedback({
      source: "path_reading",
      itemId: currentQ.id,
      prompt: currentQ.prompt,
      isCorrect,
      userAnswer: opt,
      correctAnswer: currentQ.correctAnswer,
      moduleWhyRight: currentQ.explanation,
      moduleWhyWrong: null,
      isFirstAttempt: true,
    });
    setAttemptsById((cur) => ({
      ...cur,
      [currentQ.id]: { userAnswer: opt, isCorrect, feedback },
    }));
    if (!isCorrect) {
      void localSimpleStore.recordMistake({
        kind: "reading",
        prompt: currentQ.prompt,
        userAnswer: opt,
        correctAnswer: currentQ.correctAnswer,
        whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
        whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
        ruleId: null,
        wordId: null,
        stageId: unit.stageId,
        sourceLabel: `Path Reading · ${payload.title}`,
      });
    }
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="eyebrow">Reading · Code-Verified Vocabulary Coverage</p>
          <h3 className="text-xl font-semibold">{payload.title}</h3>
        </div>
        <p className="text-xs font-mono tabular-nums text-muted-foreground">
          Known words: {payload.coverageMetadata.verifiedPct}% (target{" "}
          {payload.coverageMetadata.targetMinPct}–{payload.coverageMetadata.targetMaxPct}%)
        </p>
      </div>

      <div id="unit-reading-text" className="space-y-4 py-1">
        {(() => {
          const explicitParas = payload.text
            .split(/\n\s*\n/)
            .map((p) => p.trim())
            .filter(Boolean);
          const sentenceChunks =
            explicitParas.length > 1
              ? explicitParas.map((p) => [p])
              : groupSegmentsIntoParagraphs(
                  payload.text.match(/[^.!?]+[.!?]+(?:\s|$)/g)?.map((s) => s.trim()) ?? [
                    payload.text,
                  ],
                );
          return sentenceChunks.map((para, pIdx) => (
            <p
              key={`read-para-${pIdx}`}
              data-testid="path-reading-paragraph"
              className="text-base leading-[1.75]"
            >
              {para.join(" ").split(/\s+/).map((tok, i, arr) => (
                <Button
                  key={i}
                  variant="unstyled"
                  size="content"
                  onClick={() => {
                    const clean = tok.toLowerCase().replace(/[^a-z]/g, "");
                    setSelectedWord(
                      glossaryMap.get(clean) ?? {
                        word: clean || tok,
                        normalized: clean || tok,
                        englishDefinition: "Already in your known-word vocabulary for this stage.",
                        synonyms: [],
                        arabicHint: null,
                        sentence: tok,
                        wordAudioRef: null,
                        sentenceAudioRef: null,
                      },
                    );
                  }}
                  className="inline rounded px-0.5 hover:bg-primary-soft hover:text-brand-text"
                >
                  {tok}
                  {i < arr.length - 1 ? " " : ""}
                </Button>
              ))}
            </p>
          ));
        })()}
      </div>

      {selectedWord && (
        <div className="rounded-lg border p-4 text-sm space-y-1.5">
          <div className="flex items-center justify-between">
            <strong className="text-base">{selectedWord.word}</strong>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(selectedWord.word)}
              className="btn btn-ghost size-8 p-0"
              aria-label={`Hear ${selectedWord.word}`}
            >
              <Volume2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <p>{selectedWord.englishDefinition}</p>
          {showArabicHints && selectedWord.arabicHint && (
            <p dir="rtl" lang="ar" className="text-muted-foreground">
              {selectedWord.arabicHint}
            </p>
          )}
        </div>
      )}

      {currentQ && (
        <div className="space-y-3 border-t pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {safeQIdx + 1}. {currentQ.prompt}
            </p>
            <span className="text-xs font-semibold tabular-nums text-muted-foreground">
              {safeQIdx + 1} / {totalQs}
            </span>
          </div>
          <div className="grid gap-1.5">
            {currentQ.options.map((opt) => {
              const isRightOpt = opt === currentQ.correctAnswer;
              const isPicked = currentAttempt?.userAnswer === opt;
              const showRight = Boolean(currentAttempt) && isRightOpt;
              const showWrong = Boolean(currentAttempt) && isPicked && !isRightOpt;
              return (
                <Button
                  key={opt}
                  variant="unstyled"
                  size="content"
                  disabled={Boolean(currentAttempt)}
                  onClick={() => handleSelectReadingAnswer(opt)}
                  className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                    showRight
                      ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                      : showWrong
                        ? "border-red-500 bg-red-500/15 font-semibold text-red-700 dark:text-red-300"
                        : ""
                  }`}
                >
                  {opt}
                </Button>
              );
            })}
          </div>

          <PracticeFeedbackPanel
            variant="path"
            status={currentAttempt ? (currentAttempt.isCorrect ? "correct" : "wrong") : "idle"}
            userAnswer={currentAttempt?.userAnswer ?? null}
            correctAnswer={currentQ.correctAnswer}
            whyRight={currentAttempt?.feedback.whyRight ?? null}
            whyWrong={currentAttempt?.feedback.whyWrong ?? null}
            reviewLink={{ href: "#unit-reading-text", label: "Review the rule" }}
            nextLabel={safeQIdx < totalQs - 1 ? "Next" : "Finish reading"}
            onNext={
              currentAttempt
                ? () => {
                    if (safeQIdx < totalQs - 1) {
                      setQuestionIdx((i) => i + 1);
                    } else {
                      onComplete(scorePct);
                    }
                  }
                : null
            }
            showNextButton={Boolean(currentAttempt)}
            idlePrompt="Choose an answer to see instant feedback."
          />
        </div>
      )}

      <div className="flex justify-between border-t pt-4">
        <Button
          variant="unstyled"
          size="content"
          disabled={safeQIdx <= 0}
          onClick={() => setQuestionIdx((i) => Math.max(0, i - 1))}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          Previous
        </Button>
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(scorePct)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Complete reading unit
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 8. Writing Unit (Write -> Correction w/ reason -> Rewrite) ---------------- */

export function WritingUnitView({
  unit,
  showArabicHints,
  stageCode,
  currentUnitText,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  stageCode?: string;
  currentUnitText?: string;
  onComplete: UnitDoneFn;
}) {
  const [draft, setDraft] = useState("");
  const [rewrite, setRewrite] = useState("");
  const [loading, setLoading] = useState(false);
  const [correction, setCorrection] = useState<TutorWritingCorrectionResponse | null>(null);
  const [restingMessage, setRestingMessage] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuotaSnapshot());
  if (unit.payload.kind !== "writing") return null;
  const payload = unit.payload;

  async function handleCheckDraft() {
    if (!draft.trim() || loading) return;
    setRestingMessage(null);
    setLoading(true);
    try {
      const res = await requestWritingCorrection({
        draft,
        targetBlocks: payload.targetBlocks,
        minWords: payload.minWords,
        stageCode: stageCode ?? unit.stageId,
        currentUnitText: currentUnitText ?? payload.prompt,
      });
      setQuota(res.quota);
      if (res.status === "resting") {
        setRestingMessage(res.fallbackMessage ?? TUTOR_RESTING_MESSAGE);
        return;
      }
      setCorrection(res.data);
      if (!rewrite) setRewrite(res.data.correctedText);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Writing · Draft, Correction & Rewrite</p>
          <h3 className="mt-1 text-lg font-semibold">{payload.prompt}</h3>
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          AI calls: {quota.callsUsed} / {quota.dailyLimit}
        </p>
      </div>

      {showArabicHints && payload.arabicHint && (
        <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
          {payload.arabicHint}
        </p>
      )}

      <ul className="space-y-1 text-xs text-muted-foreground">
        {payload.rubric.map((r, i) => (
          <li key={i}>• {r}</li>
        ))}
      </ul>

      <textarea
        rows={4}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Write your first draft..."
        aria-label="First writing draft"
        className="field min-h-28 py-3"
      />

      <div className="flex flex-wrap gap-3">
        <Button
          variant="unstyled"
          size="content"
          disabled={!draft.trim() || loading}
          onClick={() => void handleCheckDraft()}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          {loading ? "Checking..." : "Get correction & reasons"}
        </Button>
      </div>

      {restingMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border bg-surface p-3 text-sm"
        >
          <AlertCircle className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
          <span>
            {restingMessage} (Model example: "{payload.modelAnswer}")
          </span>
        </div>
      )}

      {correction && (
        <div className="space-y-4 rounded-lg border bg-surface p-4">
          <p className="text-sm font-semibold">{correction.praise}</p>
          {correction.errors.length > 0 && (
            <ul className="space-y-2 text-sm">
              {correction.errors.map((err, i) => (
                <li key={i} className="rounded border bg-background p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {err.original} → {err.fixed}
                    </p>
                    <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      {err.type}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{err.reason}</p>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">{correction.rewriteTask}</p>
            <label className="text-sm font-medium" htmlFor="rewrite-box">
              Rewrite cleanly before saving:
            </label>
            <textarea
              id="rewrite-box"
              rows={3}
              value={rewrite}
              onChange={(e) => setRewrite(e.target.value)}
              className="field min-h-24 py-2"
            />
          </div>
        </div>
      )}

      <div className="flex justify-end border-t pt-4">
        <Button
          variant="unstyled"
          size="content"
          disabled={!draft.trim()}
          onClick={() => onComplete(correction?.passedRubric ? 100 : 85)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Save writing & complete unit
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 9. Word Family Unit (A2+, hidden for A1) ---------------- */

export function WordFamilyUnitView({
  unit,
  onComplete,
}: {
  unit: StageUnit;
  onComplete: UnitDoneFn;
}) {
  const payload = unit.payload.kind === "word_family" ? unit.payload : null;
  const affixes = (payload?.affixes ?? ["-able", "-er", "-ful", "-less"]) as AffixToken[];
  const [baseInput, setBaseInput] = useState(() => payload?.items[0]?.baseWord ?? "use");
  const [affix, setAffix] = useState<AffixToken>(() => affixes[0] ?? "-able");
  const [buildAttempt, setBuildAttempt] = useState<PathPracticeAttempt | null>(null);
  const [buildHadWrong, setBuildHadWrong] = useState(false);
  const [decompInput, setDecompInput] = useState(
    () => payload?.items[0]?.derivedWord ?? "careless",
  );
  const [decompAttempt, setDecompAttempt] = useState<PathPracticeAttempt | null>(null);
  const [decompHadWrong, setDecompHadWrong] = useState(false);
  if (!payload) return null;

  const suggestedTarget =
    payload.items.find((it) => it.baseWord.toLowerCase() === baseInput.trim().toLowerCase())
      ?.derivedWord ??
    payload.items[0]?.derivedWord ??
    "Approved dictionary word";

  const finalScore = (() => {
    const scores: number[] = [];
    if (buildAttempt) {
      scores.push(
        computePracticeItemScore({
          isCorrect: buildAttempt.isCorrect,
          priorWrongAttempt: buildHadWrong,
        }),
      );
    }
    if (decompAttempt) {
      scores.push(
        computePracticeItemScore({
          isCorrect: decompAttempt.isCorrect,
          priorWrongAttempt: decompHadWrong,
        }),
      );
    }
    if (scores.length === 0) return 100;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  })();

  return (
    <section id="unit-word-family" className="surface-card space-y-5 p-5">
      <p className="eyebrow">Word Families ({payload.availableFromLevel}+ · Dictionary Verified)</p>
      <h3 className="text-lg font-semibold">Build & decompose affixes</h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3 rounded-lg border p-4">
          <p className="text-sm font-semibold">1. Build word (base + affix)</p>
          <input
            type="text"
            disabled={Boolean(buildAttempt)}
            value={baseInput}
            onChange={(e) => setBaseInput(e.target.value)}
            aria-label="Base word"
            className="field"
          />
          <div className="flex flex-wrap gap-1.5">
            {affixes.map((af) => (
              <Button
                key={af}
                variant="unstyled"
                size="content"
                disabled={Boolean(buildAttempt)}
                onClick={() => setAffix(af)}
                className={`min-h-8 rounded border px-2.5 text-xs font-semibold ${
                  affix === af ? "border-primary bg-primary-soft" : ""
                }`}
              >
                {af}
              </Button>
            ))}
          </div>
          <Button
            variant="unstyled"
            size="content"
            disabled={Boolean(buildAttempt)}
            onClick={() => {
              if (buildAttempt) return;
              const res = buildDerivedWord(baseInput, affix, MOCK_APPROVED_DICTIONARY);
              const userAns = `${baseInput.trim() || "(empty)"} + ${affix}`;
              const correctAns = res.accepted ? res.derivedWord : suggestedTarget;
              const feedback = resolvePracticeFeedback({
                source: "path_word_family_build",
                itemId: `wf-build-${unit.id}`,
                prompt: `Build a valid word from "${baseInput}" + "${affix}"`,
                isCorrect: res.accepted,
                userAnswer: userAns,
                correctAnswer: correctAns,
                moduleWhyRight: null,
                moduleWhyWrong: null,
                isFirstAttempt: !buildHadWrong,
              });
              setBuildAttempt({ userAnswer: userAns, isCorrect: res.accepted, feedback });
              if (!res.accepted) {
                setBuildHadWrong(true);
                void localSimpleStore.recordMistake({
                  kind: "word",
                  prompt: `Build a valid word from "${baseInput}" + "${affix}"`,
                  userAnswer: userAns,
                  correctAnswer: correctAns,
                  whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
                  whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
                  ruleId: null,
                  wordId: null,
                  stageId: unit.stageId,
                  sourceLabel: "Path Word Families · Build",
                });
              }
            }}
            className="btn btn-secondary min-h-9 px-3 text-xs"
          >
            Validate build
          </Button>
          <PracticeFeedbackPanel
            variant="path"
            status={buildAttempt ? (buildAttempt.isCorrect ? "correct" : "wrong") : "idle"}
            userAnswer={buildAttempt?.userAnswer ?? null}
            correctAnswer={buildAttempt?.feedback.correctAnswer ?? suggestedTarget}
            whyRight={buildAttempt?.feedback.whyRight ?? null}
            whyWrong={buildAttempt?.feedback.whyWrong ?? null}
            reviewLink={{ href: "#unit-word-family", label: "Review the rule" }}
            nextLabel="Next"
            onNext={buildAttempt ? () => setBuildAttempt(null) : null}
            showNextButton={Boolean(buildAttempt)}
            idlePrompt="Enter a base word, choose an affix, and validate."
          />
        </div>

        <div className="space-y-3 rounded-lg border p-4">
          <p className="text-sm font-semibold">2. Decompose word (word → base + affix)</p>
          <input
            type="text"
            disabled={Boolean(decompAttempt)}
            value={decompInput}
            onChange={(e) => setDecompInput(e.target.value)}
            aria-label="Word to decompose"
            className="field"
          />
          <Button
            variant="unstyled"
            size="content"
            disabled={Boolean(decompAttempt)}
            onClick={() => {
              if (decompAttempt) return;
              const res = decomposeWord(decompInput, MOCK_APPROVED_DICTIONARY, affixes);
              const userAns = decompInput.trim() || "(empty)";
              const fallbackItem = payload.items[0];
              const correctAns = res.accepted
                ? `${res.baseWord} + ${res.affix}`
                : fallbackItem
                  ? `${fallbackItem.baseWord} + ${fallbackItem.affix}`
                  : "base + affix";
              const feedback = resolvePracticeFeedback({
                source: "path_word_family_decompose",
                itemId: `wf-decomp-${unit.id}`,
                prompt: `Decompose "${decompInput}" into base + affix`,
                isCorrect: res.accepted,
                userAnswer: userAns,
                correctAnswer: correctAns,
                moduleWhyRight: null,
                moduleWhyWrong: null,
                isFirstAttempt: !decompHadWrong,
              });
              setDecompAttempt({ userAnswer: userAns, isCorrect: res.accepted, feedback });
              if (!res.accepted) {
                setDecompHadWrong(true);
                void localSimpleStore.recordMistake({
                  kind: "word",
                  prompt: `Decompose "${decompInput}" into base + affix`,
                  userAnswer: userAns,
                  correctAnswer: correctAns,
                  whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
                  whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
                  ruleId: null,
                  wordId: null,
                  stageId: unit.stageId,
                  sourceLabel: "Path Word Families · Decompose",
                });
              }
            }}
            className="btn btn-secondary min-h-9 px-3 text-xs"
          >
            Decompose
          </Button>
          <PracticeFeedbackPanel
            variant="path"
            status={decompAttempt ? (decompAttempt.isCorrect ? "correct" : "wrong") : "idle"}
            userAnswer={decompAttempt?.userAnswer ?? null}
            correctAnswer={
              decompAttempt?.feedback.correctAnswer ??
              (payload.items[0] ? `${payload.items[0].baseWord} + ${payload.items[0].affix}` : "base + affix")
            }
            whyRight={decompAttempt?.feedback.whyRight ?? null}
            whyWrong={decompAttempt?.feedback.whyWrong ?? null}
            reviewLink={{ href: "#unit-word-family", label: "Review the rule" }}
            nextLabel="Next"
            onNext={decompAttempt ? () => setDecompAttempt(null) : null}
            showNextButton={Boolean(decompAttempt)}
            idlePrompt="Enter a derived word to break into base + affix."
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(finalScore)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Complete word family unit
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 10. Stage Test Skill Part ---------------- */

export function StageTestUnitView({
  unit,
  onComplete,
}: {
  unit: StageUnit;
  onComplete: UnitDoneFn;
}) {
  const [useRetake, setUseRetake] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [productiveText, setProductiveText] = useState("");
  const [lastScore, setLastScore] = useState<number | null>(null);
  const speech = useSpeechRecognition("en-US");
  if (!unit.payload.kind.startsWith("stage_test_") || !("skillPart" in unit.payload)) return null;
  const payload = unit.payload;

  const activeQuestions =
    useRetake && payload.retakeQuestions.length > 0 ? payload.retakeQuestions : payload.questions;

  const state = getLearningPathState();
  const stage = getStageById(unit.stageId);
  const stageSummary = stage ? evaluateStageTestPass(state.unitScores, stage) : null;

  function gradeAndSave() {
    let score = 0;
    if (activeQuestions.length > 0) {
      const right = activeQuestions.filter((q) => answers[q.id] === q.correctAnswer).length;
      score = Math.round((right / activeQuestions.length) * 100);
    } else {
      const words = productiveText.trim().split(/\s+/).filter(Boolean).length;
      const minW = payload.minWords ?? 8;
      score = words >= minW ? 85 : Math.round((words / minW) * 70);
    }
    setLastScore(score);
    onComplete(score);
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">
            Stage Test · {payload.skillPart.replace("_", " ")} (Min {payload.minSkillPct}% part ·{" "}
            {payload.minOverallPct}% overall)
          </p>
          <h3 className="text-lg font-semibold">{unit.title}</h3>
        </div>
        {payload.retakeQuestions.length > 0 && (
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              setUseRetake((r) => !r);
              setAnswers({});
              setLastScore(null);
            }}
            className="btn btn-ghost min-h-9 px-3 text-xs"
          >
            {useRetake ? "Use primary questions" : "Switch to retake question set"}
          </Button>
        )}
      </div>

      {payload.skillPart === "listening" ? (
        <Button
          variant="unstyled"
          size="content"
          onClick={() => speak(payload.passageOrStimulus, 0.9)}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          <Volume2 className="size-4" aria-hidden="true" />
          Play test audio
        </Button>
      ) : (
        <blockquote className="rounded-md border bg-surface p-4 text-sm">
          {payload.passageOrStimulus}
        </blockquote>
      )}

      {activeQuestions.length > 0 ? (
        <div className="space-y-4">
          {activeQuestions.map((q, i) => (
            <div key={q.id} className="space-y-2 border-t pt-3">
              <p className="text-sm font-medium">
                {i + 1}. {q.prompt}
              </p>
              <div className="grid gap-1.5">
                {q.options.map((opt) => (
                  <Button
                    key={opt}
                    variant="unstyled"
                    size="content"
                    onClick={() => setAnswers((cur) => ({ ...cur, [q.id]: opt }))}
                    className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                      answers[q.id] === opt ? "border-primary bg-primary-soft font-semibold" : ""
                    }`}
                  >
                    {opt}
                  </Button>
                ))}
              </div>
              <div className="h-5">
                {answers[q.id] && (
                  <p data-testid="exam-answer-saved" className="text-xs text-muted-foreground">
                    Answer saved
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {payload.rubricPrompt && (
            <p className="text-xs text-muted-foreground">{payload.rubricPrompt}</p>
          )}
          {payload.skillPart === "speaking" && speech.supported && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => {
                if (speech.status === "listening") {
                  void speech.stopAndWait().then((txt) => setProductiveText(txt));
                } else {
                  speech.setText("");
                  speech.start();
                }
              }}
              className="btn btn-secondary min-h-10 px-4 text-sm"
            >
              <Mic className="size-4" aria-hidden="true" />
              {speech.status === "listening" ? "Stop mic" : "Speak answer"}
            </Button>
          )}
          <textarea
            rows={3}
            value={
              speech.status === "listening"
                ? `${speech.finalText} ${speech.interim}`.trim()
                : productiveText
            }
            onChange={(e) => setProductiveText(e.target.value)}
            placeholder="Write or speak your test response..."
            aria-label="Stage test response"
            className="field min-h-24 py-2"
          />
        </div>
      )}

      {lastScore !== null && (
        <p className="text-sm font-semibold tabular-nums">
          Part score saved: {lastScore}% (
          {lastScore >= 60 ? "Part minimum met" : "Below 60% — try retake set"})
        </p>
      )}

      {stageSummary && stageSummary.completedAll && (
        <div className="rounded-md border bg-surface p-3 text-xs tabular-nums">
          Stage Overall: <strong>{stageSummary.overallPct}%</strong> ·{" "}
          {stageSummary.passed ? "Stage Passed!" : "Need 80% overall & >=60% in every part."}
        </div>
      )}

      <div className="flex justify-end border-t pt-4">
        <Button
          variant="unstyled"
          size="content"
          onClick={gradeAndSave}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Submit & save part score
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 11. FSRS Due Review Unit (words, phrases, blocks) ---------------- */

export function FsrsReviewUnitView({ onComplete }: { onComplete: UnitDoneFn }) {
  const [state, setState] = useState(() => getLearningPathState());
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const cards = state.fsrsCards;
  const card = cards[idx];

  if (!card) {
    return (
      <section className="surface-card space-y-4 p-5">
        <h3 className="text-lg font-semibold">All FSRS reviews finished!</h3>
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(100)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Complete FSRS review
        </Button>
      </section>
    );
  }

  const preview = previewPathFsrsIntervals(card);

  function rate(rating: FsrsRatingLabel) {
    if (!card) return;
    const next = reviewFsrsItem(card.id, rating);
    setState(next);
    setRevealed(false);
    if (idx + 1 >= next.fsrsCards.length) {
      onComplete(100);
    } else {
      setIdx((i) => i + 1);
    }
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex items-center justify-between">
        <p className="eyebrow">
          FSRS Review ({card.itemType}) · Card {idx + 1} of {cards.length}
        </p>
        <Button
          variant="unstyled"
          size="content"
          onClick={() => speak(card.label)}
          className="btn btn-ghost min-h-9 px-3 text-xs"
        >
          <Volume2 className="size-4" aria-hidden="true" />
          Listen
        </Button>
      </div>

      <h3 className="text-2xl font-semibold">{card.label}</h3>

      {!revealed ? (
        <Button
          variant="unstyled"
          size="content"
          onClick={() => setRevealed(true)}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          Show meaning & intervals
        </Button>
      ) : (
        <div className="space-y-4 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {card.promptHint ?? "Recall meaning and build a sentence aloud."}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["Again", "Hard", "Good", "Easy"] as FsrsRatingLabel[]).map((r) => (
              <Button
                key={r}
                variant="unstyled"
                size="content"
                onClick={() => rate(r)}
                className="btn btn-secondary flex-col py-2 text-xs tabular-nums"
              >
                <span className="font-semibold">{r}</span>
                <span className="text-[11px] text-muted-foreground">
                  {preview[r].scheduledDays === 0 ? "Today" : `${preview[r].scheduledDays}d`}
                </span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
