import { useState } from "react";
import { Volume2, Mic, CheckCircle2, Plus, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { evaluateShadowingAttempt, type ShadowingEvaluation } from "@/lib/path/shadowing";
import {
  addPersonalWord,
  getLearningPathState,
  queueWordForPractice,
} from "@/services/learningPath";
import { getAiQuotaSnapshot, requestSpeakingFeedback } from "@/services/tutor";
import type { AiQuotaState, StageUnit, TapWordEntry } from "@/services/learningPath.schemas";
import { MediaPlayer } from "@/components/listening/MediaPlayer";
import { WhiteboardDeck } from "./WhiteboardDeck";
import { localSimpleStore } from "@/lib/simple/store/local";
import {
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

/* ---------------- 1. Grammar Unit ---------------- */

export function GrammarUnitView({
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
  const [quizIdx, setQuizIdx] = useState(0);
  const [attemptsById, setAttemptsById] = useState<Record<string, PathPracticeAttempt>>({});
  if (unit.payload.kind !== "grammar_rule") return null;
  const payload = unit.payload;

  const totalQuestions = payload.quizItems.length;
  const safeIdx = Math.max(0, Math.min(Math.max(0, totalQuestions - 1), quizIdx));
  const currentQ = payload.quizItems[safeIdx];
  const currentAttempt = currentQ ? attemptsById[currentQ.id] : undefined;

  const correctCount = payload.quizItems.filter((q) => attemptsById[q.id]?.isCorrect).length;
  const answeredCount = Object.keys(attemptsById).length;
  const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 100;

  function handleSelectOption(opt: string) {
    if (!currentQ || attemptsById[currentQ.id]) return;
    const isCorrect = opt === currentQ.correctAnswer;
    const feedback = resolvePracticeFeedback({
      source: "path_grammar",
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
        kind: "grammar",
        prompt: currentQ.prompt,
        userAnswer: opt,
        correctAnswer: currentQ.correctAnswer,
        whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
        whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
        ruleId: null,
        wordId: null,
        stageId: unit.stageId,
        sourceLabel: `Path Grammar · ${payload.grammarTopic}`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div id="unit-rule-board">
        <WhiteboardDeck
          cards={payload.boardCards}
          showArabicHints={showArabicHints}
          stageCode={stageCode ?? unit.stageId}
          currentUnitText={currentUnitText ?? payload.grammarTopic}
        />
      </div>

      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow">Prepared Grammar Quiz (0 AI calls)</p>
            <h3 className="text-lg font-semibold">{payload.grammarTopic}</h3>
          </div>
          {totalQuestions > 0 && (
            <span className="text-xs font-semibold tabular-nums text-muted-foreground">
              Question {safeIdx + 1} of {totalQuestions} · {answeredCount}/{totalQuestions} answered
            </span>
          )}
        </div>

        {currentQ && (
          <div className="space-y-3 border-t pt-4">
            <p className="font-medium">
              {safeIdx + 1}. {currentQ.prompt}
            </p>
            <div className="grid gap-2">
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
                    onClick={() => handleSelectOption(opt)}
                    className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                      showRight
                        ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                        : showWrong
                          ? "border-red-500 bg-red-500/15 font-semibold text-red-700 dark:text-red-300"
                          : "hover:bg-surface"
                    }`}
                  >
                    {opt}
                  </Button>
                );
              })}
            </div>

            <PracticeFeedbackPanel
              variant="path"
              status={
                currentAttempt ? (currentAttempt.isCorrect ? "correct" : "wrong") : "idle"
              }
              userAnswer={currentAttempt?.userAnswer ?? null}
              correctAnswer={currentQ.correctAnswer}
              whyRight={currentAttempt?.feedback.whyRight ?? null}
              whyWrong={currentAttempt?.feedback.whyWrong ?? null}
              reviewLink={{ href: "#unit-rule-board", label: "Review the rule" }}
              nextLabel={safeIdx < totalQuestions - 1 ? "Next" : "Finish practice"}
              onNext={
                currentAttempt
                  ? () => {
                      if (safeIdx < totalQuestions - 1) {
                        setQuizIdx((i) => i + 1);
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Button
            variant="unstyled"
            size="content"
            disabled={safeIdx <= 0}
            onClick={() => setQuizIdx((i) => Math.max(0, i - 1))}
            className="btn btn-secondary min-h-10 px-4 text-sm"
          >
            Previous
          </Button>
          {answeredCount === totalQuestions && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => onComplete(scorePct)}
              className="btn btn-primary min-h-10 px-5 text-sm"
            >
              Complete unit ({scorePct}%)
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------------- 2. Personal Words Unit (max 3 + 5 steps) ---------------- */

export function WordsUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [state, setState] = useState(() => getLearningPathState());
  const [activeIdx, setActiveIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [spellInput, setSpellInput] = useState("");
  const [spellAttempt, setSpellAttempt] = useState<PathPracticeAttempt | null>(null);
  const [spokenMatch, setSpokenMatch] = useState<string | null>(null);
  const [testAttempt, setTestAttempt] = useState<PathPracticeAttempt | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const speech = useSpeechRecognition("en-US");
  if (unit.payload.kind !== "personal_words") return null;
  const payload = unit.payload;

  const chosenWords = payload.coreStageWords.filter((w) => state.personalWordIds.includes(w.id));
  const activeWord = chosenWords[activeIdx] ?? chosenWords[0] ?? payload.coreStageWords[0];
  const currentStep = activeWord?.practiceSteps[stepIdx] ?? "listen";

  function handleToggleWord(wordId: string) {
    setLimitNotice(null);
    const res = addPersonalWord(wordId, true);
    if (!res.ok) {
      setLimitNotice(
        `You already selected the maximum ${payload.maxWords} personal words for this stage.`,
      );
    } else {
      setState(res.state);
    }
  }

  return (
    <div className="space-y-6">
      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="eyebrow">Stage Vocabulary · Max {payload.maxWords} Personal Words</p>
            <h3 className="text-lg font-semibold">
              Selected: {state.personalWordIds.length} / {payload.maxWords}
            </h3>
          </div>
          {limitNotice && <p className="text-xs text-brand-text">{limitNotice}</p>}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {payload.coreStageWords.map((w) => {
            const added = state.personalWordIds.includes(w.id);
            return (
              <div
                key={w.id}
                className={`flex flex-col justify-between gap-2 rounded-lg border p-3 ${
                  added ? "border-primary bg-primary-soft/50" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{w.word}</span>
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(w.word)}
                      aria-label={`Hear ${w.word}`}
                      className="btn btn-ghost size-8 p-0"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{w.definition}</p>
                </div>
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => handleToggleWord(w.id)}
                  disabled={added}
                  className="btn btn-secondary min-h-8 px-2.5 text-xs"
                >
                  {added ? "Added to personal 3" : "Add (max 3)"}
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      {activeWord && (
        <section className="surface-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">
                5-Step Word Practice · Word {activeIdx + 1} of {Math.max(1, chosenWords.length)}
              </p>
              <h3 className="text-2xl font-semibold">{activeWord.word}</h3>
              <p className="text-xs text-muted-foreground">
                {activeWord.partOfSpeech} · Similar: {activeWord.synonyms.join(", ") || "—"}
              </p>
            </div>
            {chosenWords.length > 1 && (
              <div className="flex gap-1.5">
                {chosenWords.map((cw, idx) => (
                  <Button
                    key={cw.id}
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      setActiveIdx(idx);
                      setStepIdx(0);
                      setSpellInput("");
                      setSpellAttempt(null);
                      setTestAttempt(null);
                    }}
                    className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                      idx === activeIdx ? "border-primary bg-primary-soft" : ""
                    }`}
                  >
                    {cw.word}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeWord.practiceSteps.map((s, idx) => (
              <Button
                key={s}
                variant="unstyled"
                size="content"
                onClick={() => setStepIdx(idx)}
                className={`min-h-9 rounded-md border px-3 text-xs font-semibold capitalize ${
                  idx === stepIdx ? "border-primary bg-primary-soft" : "text-muted-foreground"
                }`}
              >
                {idx + 1}. {s}
              </Button>
            ))}
          </div>

          {currentStep === "listen" && (
            <div id="unit-word-definition" className="space-y-3 border-t pt-4">
              <p className="text-sm">{activeWord.definition}</p>
              {showArabicHints && activeWord.arabicHint && (
                <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
                  {activeWord.arabicHint}
                </p>
              )}
              <Button
                variant="unstyled"
                size="content"
                onClick={() => speak(activeWord.word, 0.85)}
                className="btn btn-primary min-h-10 px-4 text-sm"
              >
                <Volume2 className="size-4" aria-hidden="true" />
                Play word pronunciation
              </Button>
            </div>
          )}

          {currentStep === "spell" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Listen and type the spelling of <strong>{activeWord.definition}</strong>
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  disabled={Boolean(spellAttempt)}
                  value={spellInput}
                  onChange={(e) => setSpellInput(e.target.value)}
                  placeholder="Type the word..."
                  aria-label="Spell the word"
                  className="field"
                />
                <Button
                  variant="unstyled"
                  size="content"
                  disabled={Boolean(spellAttempt) || !spellInput.trim()}
                  onClick={() => {
                    if (spellAttempt) return;
                    const trimmed = spellInput.trim() || "(empty)";
                    const isCorrect = trimmed.toLowerCase() === activeWord.word.toLowerCase();
                    const feedback = resolvePracticeFeedback({
                      source: "path_word_spell",
                      itemId: `spell-${activeWord.id}`,
                      prompt: `Spell: ${activeWord.definition}`,
                      isCorrect,
                      userAnswer: trimmed,
                      correctAnswer: activeWord.word,
                      moduleWhyRight: activeWord.definition,
                      moduleWhyWrong: null,
                      isFirstAttempt: true,
                    });
                    setSpellAttempt({ userAnswer: trimmed, isCorrect, feedback });
                    if (!isCorrect) {
                      void localSimpleStore.recordMistake({
                        kind: "word",
                        prompt: `Spell: ${activeWord.definition}`,
                        userAnswer: trimmed,
                        correctAnswer: activeWord.word,
                        whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
                        whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
                        ruleId: null,
                        wordId: activeWord.id,
                        stageId: unit.stageId,
                        sourceLabel: `Path Words · Spelling (${activeWord.word})`,
                      });
                    }
                  }}
                  className="btn btn-secondary min-h-11 px-4"
                >
                  Check
                </Button>
              </div>
              <PracticeFeedbackPanel
                variant="path"
                status={spellAttempt ? (spellAttempt.isCorrect ? "correct" : "wrong") : "idle"}
                userAnswer={spellAttempt?.userAnswer ?? null}
                correctAnswer={activeWord.word}
                whyRight={spellAttempt?.feedback.whyRight ?? null}
                whyWrong={spellAttempt?.feedback.whyWrong ?? null}
                reviewLink={{ to: "/words", label: "Review the rule" }}
                nextLabel="Next step"
                onNext={spellAttempt ? () => setStepIdx((s) => Math.min(4, s + 1)) : null}
                showNextButton={Boolean(spellAttempt)}
                idlePrompt="Type the spelling and press Check."
              />
            </div>
          )}

          {currentStep === "speak" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Say "{activeWord.word}" clearly aloud.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => speak(activeWord.word, 0.85)}
                  className="btn btn-secondary min-h-10 px-4 text-sm"
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  Hear model
                </Button>
                {speech.supported && (
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      if (speech.status === "listening") {
                        void speech
                          .stopAndWait()
                          .then((txt) => setSpokenMatch(txt || "(no speech detected)"));
                      } else {
                        speech.setText("");
                        speech.start();
                      }
                    }}
                    className="btn btn-primary min-h-10 px-4 text-sm"
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    {speech.status === "listening" ? "Stop mic" : "Speak word"}
                  </Button>
                )}
              </div>
              {spokenMatch && (
                <p className="text-sm">
                  Heard: <strong>{spokenMatch}</strong>
                </p>
              )}
            </div>
          )}

          {currentStep === "sentences" && (
            <ul className="space-y-2 border-t pt-4">
              {activeWord.exampleSentences.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-3 text-sm">
                  <span>{s}</span>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => speak(s)}
                    aria-label={`Play sentence: ${s}`}
                    className="btn btn-ghost size-9 shrink-0 p-0"
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {currentStep === "test" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">
                Which definition matches <strong>{activeWord.word}</strong>?
              </p>
              <div className="grid gap-2">
                {[
                  activeWord.definition,
                  "A musical instrument with strings.",
                  "To sleep late on weekends.",
                ].map((opt) => {
                  const isRightOpt = opt === activeWord.definition;
                  const isPicked = testAttempt?.userAnswer === opt;
                  const showRight = Boolean(testAttempt) && isRightOpt;
                  const showWrong = Boolean(testAttempt) && isPicked && !isRightOpt;
                  return (
                    <Button
                      key={opt}
                      variant="unstyled"
                      size="content"
                      disabled={Boolean(testAttempt)}
                      onClick={() => {
                        if (testAttempt) return;
                        const feedback = resolvePracticeFeedback({
                          source: "path_word_test",
                          itemId: `word-test-${activeWord.id}`,
                          prompt: `Which definition matches "${activeWord.word}"?`,
                          isCorrect: isRightOpt,
                          userAnswer: opt,
                          correctAnswer: activeWord.definition,
                          moduleWhyRight: activeWord.definition,
                          moduleWhyWrong: null,
                          isFirstAttempt: true,
                        });
                        setTestAttempt({ userAnswer: opt, isCorrect: isRightOpt, feedback });
                        if (!isRightOpt) {
                          void localSimpleStore.recordMistake({
                            kind: "word",
                            prompt: `Which definition matches "${activeWord.word}"?`,
                            userAnswer: opt,
                            correctAnswer: activeWord.definition,
                            whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
                            whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
                            ruleId: null,
                            wordId: activeWord.id,
                            stageId: unit.stageId,
                            sourceLabel: `Path Words · ${activeWord.word}`,
                          });
                        }
                      }}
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
                status={testAttempt ? (testAttempt.isCorrect ? "correct" : "wrong") : "idle"}
                userAnswer={testAttempt?.userAnswer ?? null}
                correctAnswer={activeWord.definition}
                whyRight={testAttempt?.feedback.whyRight ?? null}
                whyWrong={testAttempt?.feedback.whyWrong ?? null}
                reviewLink={{ to: "/words", label: "Review the rule" }}
                nextLabel="Complete words unit"
                onNext={
                  testAttempt ? () => onComplete(testAttempt.isCorrect ? 100 : 0) : null
                }
                showNextButton={Boolean(testAttempt)}
                idlePrompt="Choose a definition to check immediately."
              />
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setStepIdx((s) => Math.min(4, s + 1))}
              disabled={stepIdx >= 4}
              className="btn btn-secondary min-h-10 px-4 text-sm"
            >
              Next step
            </Button>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => onComplete(testAttempt ? (testAttempt.isCorrect ? 100 : 0) : 100)}
              className="btn btn-primary min-h-10 px-5 text-sm"
            >
              Save words & complete unit
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- 3. Listening Guided Unit (No subtitles -> Subtitles + Tap-a-word) ---------------- */

export function ListeningUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [pass, setPass] = useState<1 | 2>(1);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [attemptsById, setAttemptsById] = useState<Record<string, PathPracticeAttempt>>({});
  const [activeTapWord, setActiveTapWord] = useState<TapWordEntry | null>(null);
  const [state, setState] = useState(() => getLearningPathState());
  const [notice, setNotice] = useState<string | null>(null);
  const [dictationInput, setDictationInput] = useState("");
  const [dictationAttempt, setDictationAttempt] = useState<PathPracticeAttempt | null>(null);
  const [ttsSpeed, setTtsSpeed] = useState<0.75 | 1 | 1.25>(1);
  if (unit.payload.kind !== "listening_guided") return null;
  const payload = unit.payload;

  const fullText = payload.segments.map((s) => s.text).join(" ");
  const durationSeconds = Math.max(
    1,
    Math.ceil((payload.segments[payload.segments.length - 1]?.end_ms ?? 15000) / 1000),
  );
  const glossaryMap = new Map<string, TapWordEntry>();
  for (const g of payload.glossary) {
    glossaryMap.set(g.normalized, g);
    for (const part of g.normalized.split(/\s+/)) {
      if (!glossaryMap.has(part)) glossaryMap.set(part, g);
    }
  }

  function handleWordTap(rawToken: string) {
    const clean = rawToken.toLowerCase().replace(/[^a-z]/g, "");
    const found = glossaryMap.get(clean) ?? {
      word: clean || rawToken,
      normalized: clean || rawToken,
      englishDefinition: "Stage story word — add to your practice list if unfamiliar.",
      synonyms: [],
      arabicHint: null,
      sentence: fullText.split(/[.!?]/)[0] ?? rawToken,
      wordAudioRef: null,
      sentenceAudioRef: null,
    };
    setActiveTapWord(found);
    setNotice(null);
  }

  const totalQs = payload.comprehensionQuestions.length;
  const safeQIdx = Math.max(0, Math.min(Math.max(0, totalQs - 1), questionIdx));
  const currentQ = payload.comprehensionQuestions[safeQIdx];
  const currentAttempt = currentQ ? attemptsById[currentQ.id] : undefined;
  const answeredCount = Object.keys(attemptsById).length;
  const allAnswered = answeredCount === totalQs;
  const correctCount = payload.comprehensionQuestions.filter(
    (q) => attemptsById[q.id]?.isCorrect,
  ).length;

  function handleSelectListeningAnswer(opt: string) {
    if (!currentQ || attemptsById[currentQ.id]) return;
    const isCorrect = opt === currentQ.correctAnswer;
    const feedback = resolvePracticeFeedback({
      source: "path_listening",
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
        sourceLabel: `Path Listening · ${payload.storyTitle}`,
      });
    }
  }

  return (
    <div id="unit-listening-player" className="space-y-6">
      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">
              Source: {payload.source} ·{" "}
              {payload.isMockTiming ? "Mock segment timings" : "Aligned story"}
            </p>
            <h3 className="text-lg font-semibold">{payload.storyTitle}</h3>
          </div>
          <div className="flex gap-1.5">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPass(1)}
              className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                pass === 1 ? "border-primary bg-primary-soft" : ""
              }`}
            >
              Pass 1 · No subtitles
            </Button>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPass(2)}
              className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                pass === 2 ? "border-primary bg-primary-soft" : ""
              }`}
            >
              Pass 2 · Subtitles + Tap-a-word
            </Button>
          </div>
        </div>

        {payload.audioRef ? (
          <MediaPlayer
            clip={{
              id: payload.storyId,
              title: payload.storyTitle,
              topic: "Stage Story",
              description: "Aligned stage story audio",
              media_type: "audio",
              media_url: payload.audioRef,
              thumbnail_url: null,
              duration_seconds: durationSeconds,
              difficulty_level: "A1",
              transcript: fullText,
              source: "Daily Hour Stories",
              is_sample: false,
              vocabulary_references: payload.glossary.map((g) => g.word),
            }}
            position={0}
            {...(pass === 2 ? { segments: payload.segments } : {})}
            glossary={payload.glossary}
            onTapWord={(word) => handleWordTap(word)}
            onProgress={() => {}}
            onEnded={() => {}}
            onPersistence={() => {}}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(fullText, ttsSpeed)}
              className="btn btn-primary min-h-10 px-4 text-sm"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Play full story audio ({ttsSpeed}×)
            </Button>
            <div className="flex gap-1" role="group" aria-label="Story playback speed">
              {([0.75, 1, 1.25] as const).map((sp) => (
                <Button
                  key={sp}
                  variant="unstyled"
                  size="content"
                  onClick={() => setTtsSpeed(sp)}
                  className={`min-h-9 rounded-md border px-2.5 text-xs font-semibold tabular-nums ${
                    ttsSpeed === sp ? "border-primary bg-primary-soft" : ""
                  }`}
                >
                  {sp}×
                </Button>
              ))}
            </div>
          </div>
        )}

        {pass === 1 ? (
          <div className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                Listen without reading first, then answer the comprehension questions below.
              </p>
              {totalQs > 0 && (
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  Question {safeQIdx + 1} of {totalQs}
                </span>
              )}
            </div>

            {currentQ && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm font-medium">
                  {safeQIdx + 1}. {currentQ.prompt}
                </p>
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
                        onClick={() => handleSelectListeningAnswer(opt)}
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
                  status={
                    currentAttempt ? (currentAttempt.isCorrect ? "correct" : "wrong") : "idle"
                  }
                  userAnswer={currentAttempt?.userAnswer ?? null}
                  correctAnswer={currentQ.correctAnswer}
                  whyRight={currentAttempt?.feedback.whyRight ?? null}
                  whyWrong={currentAttempt?.feedback.whyWrong ?? null}
                  reviewLink={{ href: "#unit-listening-player", label: "Review the rule" }}
                  nextLabel={safeQIdx < totalQs - 1 ? "Next" : "Unlock Pass 2 (Subtitles)"}
                  onNext={
                    currentAttempt
                      ? () => {
                          if (safeQIdx < totalQs - 1) {
                            setQuestionIdx((i) => i + 1);
                          } else {
                            setPass(2);
                          }
                        }
                      : null
                  }
                  showNextButton={Boolean(currentAttempt)}
                  idlePrompt="Choose an answer to see instant feedback."
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs tabular-nums text-muted-foreground">
                Answered: {answeredCount} / {totalQs}
                {allAnswered ? ` · Score: ${correctCount}/${totalQs}` : ""}
              </p>
              <Button
                variant="unstyled"
                size="content"
                onClick={() => setPass(2)}
                className="btn btn-secondary min-h-10 px-4 text-sm"
              >
                Unlock Pass 2 (Subtitles)
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              Tap any word to open its card (definition, synonyms, pronunciation, Add / Practice),
              or play an individual segment.
            </p>
            <div
              data-testid="path-listening-text-surface"
              className="space-y-4 py-1 text-base leading-[1.75]"
            >
              {groupSegmentsIntoParagraphs(payload.segments).map((para, pIdx) => (
                <p key={`listen-para-${pIdx}`} data-testid="path-listening-paragraph">
                  {para.map((seg) => (
                    <span key={seg.id} className="mr-1.5 inline">
                      {seg.text.split(/\s+/).map((tok, ti, arr) => (
                        <Button
                          key={`${seg.id}-${ti}`}
                          variant="unstyled"
                          size="content"
                          onClick={() => handleWordTap(tok)}
                          className="inline rounded px-0.5 text-left hover:bg-primary-soft hover:text-brand-text"
                        >
                          {tok}
                          {ti < arr.length - 1 ? " " : ""}
                        </Button>
                      ))}
                      <Button
                        variant="unstyled"
                        size="content"
                        onClick={() => speak(seg.text)}
                        aria-label={`Play segment: ${seg.text}`}
                        className="ml-0.5 inline-flex size-6 items-center justify-center rounded align-middle text-muted-foreground hover:bg-primary-soft hover:text-foreground"
                      >
                        <Volume2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </span>
                  ))}
                </p>
              ))}
            </div>

            {activeTapWord && (
              <div className="rounded-lg border bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Tap-a-word Card</p>
                    <h4 className="text-xl font-semibold">{activeTapWord.word}</h4>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(activeTapWord.word, 0.85)}
                      className="btn btn-ghost min-h-9 px-3 text-xs"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Word
                    </Button>
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(activeTapWord.sentence)}
                      className="btn btn-ghost min-h-9 px-3 text-xs"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Sentence
                    </Button>
                  </div>
                </div>
                <p className="text-sm">{activeTapWord.englishDefinition}</p>
                {activeTapWord.synonyms.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Synonyms: {activeTapWord.synonyms.join(", ")}
                  </p>
                )}
                <p className="text-xs italic text-muted-foreground">"{activeTapWord.sentence}"</p>
                {showArabicHints && activeTapWord.arabicHint && (
                  <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
                    {activeTapWord.arabicHint}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      const res = addPersonalWord(wid, false);
                      setState(res.state);
                      setNotice(
                        res.ok
                          ? `Added "${activeTapWord.word}" (${res.state.personalWordIds.length}/3 personal words).`
                          : "Max 3 personal words reached for this stage.",
                      );
                    }}
                    className="btn btn-secondary min-h-9 px-3 text-xs"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Add ({state.personalWordIds.length}/3)
                  </Button>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      setState(queueWordForPractice(wid));
                      setNotice(`Added "${activeTapWord.word}" to Practice queue.`);
                    }}
                    className="btn btn-secondary min-h-9 px-3 text-xs"
                  >
                    <BookmarkCheck className="size-3.5" aria-hidden="true" />
                    Practice
                  </Button>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      const res = addPersonalWord(wid, true);
                      setState(res.state);
                      setNotice(
                        res.ok
                          ? `Added "${activeTapWord.word}" and queued for Practice.`
                          : "Personal word cap (3) reached — queued for Practice only.",
                      );
                      if (!res.ok) setState(queueWordForPractice(wid));
                    }}
                    className="btn btn-primary min-h-9 px-3 text-xs"
                  >
                    Add & Practice
                  </Button>
                </div>
                {notice && <p className="text-xs font-medium text-brand-text">{notice}</p>}
              </div>
            )}

            {payload.dictationSentences.length > 0 && (() => {
              const dictationTarget = payload.dictationSentences[0] ?? "";
              const normalizeLine = (s: string) =>
                s
                  .toLowerCase()
                  .replace(/[^a-z0-9'\s]/g, "")
                  .replace(/\s+/g, " ")
                  .trim();

              return (
                <div className="space-y-3 border-t pt-4">
                  <p className="eyebrow">Optional Short Dictation</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(dictationTarget, 0.8)}
                      className="btn btn-secondary min-h-9 px-3 text-xs"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Hear dictation line
                    </Button>
                    <input
                      type="text"
                      disabled={Boolean(dictationAttempt)}
                      value={dictationInput}
                      onChange={(e) => setDictationInput(e.target.value)}
                      placeholder="Type what you hear..."
                      aria-label="Dictation sentence"
                      className="field max-w-md"
                    />
                    <Button
                      variant="unstyled"
                      size="content"
                      disabled={Boolean(dictationAttempt) || !dictationInput.trim()}
                      onClick={() => {
                        if (dictationAttempt) return;
                        const trimmed = dictationInput.trim() || "(empty)";
                        const isCorrect =
                          normalizeLine(trimmed) === normalizeLine(dictationTarget);
                        const feedback = resolvePracticeFeedback({
                          source: "path_listening_dictation",
                          itemId: `dictation-${unit.id}`,
                          prompt: "Listen and write the dictation sentence.",
                          isCorrect,
                          userAnswer: trimmed,
                          correctAnswer: dictationTarget,
                          moduleWhyRight: null,
                          moduleWhyWrong: null,
                          isFirstAttempt: true,
                        });
                        setDictationAttempt({ userAnswer: trimmed, isCorrect, feedback });
                        if (!isCorrect) {
                          void localSimpleStore.recordMistake({
                            kind: "reading",
                            prompt: "Listen and write the dictation sentence.",
                            userAnswer: trimmed,
                            correctAnswer: dictationTarget,
                            whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
                            whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
                            ruleId: null,
                            wordId: null,
                            stageId: unit.stageId,
                            sourceLabel: `Path Listening · ${payload.storyTitle} (Dictation)`,
                          });
                        }
                      }}
                      className="btn btn-ghost min-h-9 px-3 text-xs"
                    >
                      Check
                    </Button>
                  </div>

                  <PracticeFeedbackPanel
                    variant="path"
                    status={
                      dictationAttempt
                        ? dictationAttempt.isCorrect
                          ? "correct"
                          : "wrong"
                        : "idle"
                    }
                    userAnswer={dictationAttempt?.userAnswer ?? null}
                    correctAnswer={dictationTarget}
                    whyRight={dictationAttempt?.feedback.whyRight ?? null}
                    whyWrong={dictationAttempt?.feedback.whyWrong ?? null}
                    reviewLink={{ href: "#unit-listening-player", label: "Review the rule" }}
                    nextLabel="Retry dictation"
                    onNext={
                      dictationAttempt
                        ? () => {
                            setDictationAttempt(null);
                            setDictationInput("");
                          }
                        : null
                    }
                    showNextButton={Boolean(dictationAttempt)}
                    idlePrompt="Type the sentence you heard and press Check."
                  />
                </div>
              );
            })()}
          </div>
        )}

        <div className="flex justify-end border-t pt-4">
          <Button
            variant="unstyled"
            size="content"
            onClick={() =>
              onComplete(Math.round((correctCount / payload.comprehensionQuestions.length) * 100))
            }
            className="btn btn-primary min-h-10 px-5 text-sm"
          >
            Complete listening & continue to shadowing
          </Button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- 4. Shadowing Unit ---------------- */

export function ShadowingUnitView({
  unit,
  stageCode,
  currentUnitText,
  onComplete,
}: {
  unit: StageUnit;
  stageCode?: string;
  currentUnitText?: string;
  onComplete: UnitDoneFn;
}) {
  const [idx, setIdx] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [spoken, setSpoken] = useState("");
  const [evalRes, setEvalRes] = useState<ShadowingEvaluation | null>(null);
  const [speakingTips, setSpeakingTips] = useState<string[]>([]);
  const [tutorNote, setTutorNote] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuotaSnapshot());
  const speech = useSpeechRecognition("en-US");
  if (unit.payload.kind !== "shadowing") return null;
  const payload = unit.payload;

  const current = payload.sentences[idx] ?? payload.sentences[0];
  if (!current) return null;

  function runCheck(transcript: string) {
    if (!current) return;
    const evaluation = evaluateShadowingAttempt({
      targetSentence: current.text,
      spokenTranscript: transcript,
      attemptNumber: attempt,
      maxAttempts: payload.maxAttempts,
      passThresholdPct: payload.passThresholdPct,
    });
    setEvalRes(evaluation);
    setTutorNote(null);

    void requestSpeakingFeedback({
      targetSentence: current.text,
      spokenTranscript: transcript,
      attemptNumber: attempt,
      maxAttempts: payload.maxAttempts,
      passThresholdPct: payload.passThresholdPct,
      stageCode: stageCode ?? unit.stageId,
      currentUnitText: currentUnitText ?? current.text,
    }).then((res) => {
      setQuota(res.quota);
      setSpeakingTips(res.data.tips);
      if (res.status === "resting" && res.fallbackMessage) {
        setTutorNote(res.fallbackMessage);
      } else if (!res.usedMock) {
        setEvalRes((prev) =>
          prev
            ? {
                ...prev,
                similarityPct: Math.round(res.data.score),
                passed: res.data.score >= payload.passThresholdPct,
                wordDiffs: res.data.wordDiffs,
              }
            : prev,
        );
      }
    });
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="eyebrow">
          Shadowing · Sentence {idx + 1} of {payload.sentences.length}
        </p>
        <p className="text-xs tabular-nums text-muted-foreground">
          Attempt {attempt} / {payload.maxAttempts} · Target {payload.passThresholdPct}%+ · AI{" "}
          {quota.callsUsed}/{quota.dailyLimit}
        </p>
      </div>

      <h3 className="text-xl font-semibold leading-snug">{current.text}</h3>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="unstyled"
          size="content"
          onClick={() => speak(current.text, 0.85)}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          <Volume2 className="size-4" aria-hidden="true" />
          Listen
        </Button>
        {speech.supported && (
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              if (speech.status === "listening") {
                void speech.stopAndWait().then((txt) => {
                  setSpoken(txt);
                  runCheck(txt);
                });
              } else {
                speech.setText("");
                speech.start();
              }
            }}
            className="btn btn-primary min-h-10 px-4 text-sm"
          >
            <Mic className="size-4" aria-hidden="true" />
            {speech.status === "listening" ? "Stop & compare" : "Repeat aloud"}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <input
          type="text"
          value={
            speech.status === "listening" ? `${speech.finalText} ${speech.interim}`.trim() : spoken
          }
          onChange={(e) => setSpoken(e.target.value)}
          placeholder="Transcript appears here (or type what you said)..."
          aria-label="Shadowing spoken text"
          className="field"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="unstyled"
            size="content"
            onClick={() => runCheck(spoken)}
            disabled={!spoken.trim()}
            className="btn btn-secondary min-h-9 px-4 text-xs"
          >
            Compare transcript
          </Button>
          {evalRes && !evalRes.passed && evalRes.attemptsRemaining > 0 && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => {
                setAttempt((a) => a + 1);
                setSpoken("");
                setEvalRes(null);
                setSpeakingTips([]);
                setTutorNote(null);
              }}
              className="btn btn-ghost min-h-9 px-3 text-xs"
            >
              Try again ({evalRes.attemptsRemaining} left)
            </Button>
          )}
        </div>
      </div>

      {evalRes && (
        <div className="space-y-2 rounded-lg border bg-surface p-4">
          <p className="text-sm font-semibold tabular-nums">
            Match: {evalRes.similarityPct}% — {evalRes.passed ? "Passed" : "Needs another pass"}
          </p>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {evalRes.wordDiffs.map((d, di) => (
              <span
                key={di}
                className={`rounded border px-2 py-0.5 ${
                  d.status === "matched"
                    ? "border-border bg-background"
                    : "border-primary/50 bg-primary-soft"
                }`}
              >
                {d.expected ?? d.spoken} ({d.status})
              </span>
            ))}
          </div>
          {speakingTips.length > 0 && (
            <ul className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
              {speakingTips.map((tip, ti) => (
                <li key={ti}>• {tip}</li>
              ))}
            </ul>
          )}
          {tutorNote && <p className="text-xs text-muted-foreground">{tutorNote}</p>}
        </div>
      )}

      <div className="flex justify-between border-t pt-4">
        {idx < payload.sentences.length - 1 ? (
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              setIdx((i) => i + 1);
              setAttempt(1);
              setSpoken("");
              setEvalRes(null);
              setSpeakingTips([]);
              setTutorNote(null);
            }}
            className="btn btn-secondary min-h-10 px-4 text-sm"
          >
            Next sentence
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(evalRes?.similarityPct ?? 85)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Complete shadowing
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 5. Final Listening Unit ---------------- */

export function ListeningFinalUnitView({
  unit,
  onComplete,
}: {
  unit: StageUnit;
  onComplete: UnitDoneFn;
}) {
  const [attempt, setAttempt] = useState<PathPracticeAttempt | null>(null);
  if (unit.payload.kind !== "listening_final") return null;
  const payload = unit.payload;
  const fullText = payload.segments.map((s) => s.text).join(" ");

  function handleSelectFinalAnswer(opt: string) {
    if (attempt) return;
    const isCorrect = opt === payload.checkQuestion.correctAnswer;
    const feedback = resolvePracticeFeedback({
      source: "path_listening_final",
      itemId: `final-${unit.id}`,
      prompt: payload.checkQuestion.prompt,
      isCorrect,
      userAnswer: opt,
      correctAnswer: payload.checkQuestion.correctAnswer,
      moduleWhyRight: payload.checkQuestion.explanation,
      moduleWhyWrong: null,
      isFirstAttempt: true,
    });
    setAttempt({ userAnswer: opt, isCorrect, feedback });
    if (!isCorrect) {
      void localSimpleStore.recordMistake({
        kind: "reading",
        prompt: payload.checkQuestion.prompt,
        userAnswer: opt,
        correctAnswer: payload.checkQuestion.correctAnswer,
        whyWrong: feedback.hasModuleWhyWrong ? feedback.whyWrong : null,
        whyRight: feedback.hasModuleWhyRight ? feedback.whyRight : null,
        ruleId: null,
        wordId: null,
        stageId: unit.stageId,
        sourceLabel: `Path Final Listen · ${payload.storyTitle}`,
      });
    }
  }

  return (
    <section id="unit-final-listening-audio" className="surface-card space-y-4 p-5">
      <p className="eyebrow">Final Listen · {payload.source}</p>
      <h3 className="text-lg font-semibold">{payload.storyTitle}</h3>
      <p className="text-sm text-muted-foreground">{payload.summaryPrompt}</p>
      <Button
        variant="unstyled"
        size="content"
        onClick={() => speak(fullText, 0.95)}
        className="btn btn-primary min-h-10 px-4 text-sm"
      >
        <Volume2 className="size-4" aria-hidden="true" />
        Play full story once more
      </Button>

      <div className="space-y-3 border-t pt-4">
        <p className="font-medium">{payload.checkQuestion.prompt}</p>
        <div className="grid gap-2">
          {payload.checkQuestion.options.map((opt) => {
            const isRightOpt = opt === payload.checkQuestion.correctAnswer;
            const isPicked = attempt?.userAnswer === opt;
            const showRight = Boolean(attempt) && isRightOpt;
            const showWrong = Boolean(attempt) && isPicked && !isRightOpt;
            return (
              <Button
                key={opt}
                variant="unstyled"
                size="content"
                disabled={Boolean(attempt)}
                onClick={() => handleSelectFinalAnswer(opt)}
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
          status={attempt ? (attempt.isCorrect ? "correct" : "wrong") : "idle"}
          userAnswer={attempt?.userAnswer ?? null}
          correctAnswer={payload.checkQuestion.correctAnswer}
          whyRight={attempt?.feedback.whyRight ?? null}
          whyWrong={attempt?.feedback.whyWrong ?? null}
          reviewLink={{ href: "#unit-final-listening-audio", label: "Review the rule" }}
          nextLabel="Complete final listen"
          onNext={attempt ? () => onComplete(attempt.isCorrect ? 100 : 0) : null}
          showNextButton={Boolean(attempt)}
          idlePrompt="Choose an answer to see instant feedback."
        />
      </div>
    </section>
  );
}
