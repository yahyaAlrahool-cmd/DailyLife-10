import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Volume2 } from "lucide-react";
import type { GrammarRule, SkillAccuracy, StoryPart, Word350Entry } from "@/lib/simple/schemas";
import { buildStageFinalExam, gradeFinalExam, type ExamSkillKey } from "@/lib/simple/exam-builder";
import { explainExamWrongQuestion } from "@/lib/simple/explain/registry";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { useSimpleStoreActions } from "@/lib/simple/store/useSimpleStore";
import type { RecordMistakeInput } from "@/lib/simple/store/types";
import { UI_STRINGS, pickUi, type UiLang } from "@/content/simple/ui-strings";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";
import { StageColumns } from "@/components/simple/stage/StageColumns";
import { PracticeFeedbackPanel } from "@/components/simple/stage/PracticeFeedbackPanel";

interface StageStep9FinalExamProps {
  story: StoryPart;
  pickedWords: readonly string[];
  words350: readonly Word350Entry[];
  grammarRule: GrammarRule;
  uiLang?: UiLang;
  showArabic?: boolean;
  showDraftArabic?: boolean;
  hasNextPart?: boolean;
  initialQuestionIndex?: number;
  initialAnswers?: Record<string, number>;
  onProgressReport?: (idx: number, total: number, answers: Record<string, number>) => void;
  onRecordMistake?: (input: RecordMistakeInput) => Promise<unknown>;
  onBackStep?: () => void;
  onFinishExam: (
    result: { overallPct: number; bySkill: SkillAccuracy },
    afterAction?: "report" | "next",
  ) => void;
}

const SKILL_TABS: Array<{ key: ExamSkillKey; label: string }> = [
  { key: "listening", label: "Listening" },
  { key: "words", label: "Words" },
  { key: "reading", label: "Reading" },
  { key: "grammar", label: "Grammar" },
  { key: "writing", label: "Writing" },
  { key: "speaking", label: "Speaking" },
];

export function StageStep9FinalExam({
  story,
  pickedWords,
  words350,
  grammarRule,
  uiLang = "en",
  showArabic = true,
  showDraftArabic = true,
  hasNextPart = false,
  initialQuestionIndex = 0,
  initialAnswers = {},
  onProgressReport,
  onRecordMistake,
  onBackStep,
  onFinishExam,
}: StageStep9FinalExamProps) {
  const { recordMistake: storeRecordMistake } = useSimpleStoreActions();
  const saveMistake = onRecordMistake ?? storeRecordMistake;
  const recordedSubmissionSigRef = useRef<string | null>(null);
  const questions = useMemo(
    () =>
      buildStageFinalExam({
        story,
        pickedWords,
        words350,
        grammarRule,
      }),
    [story, pickedWords, words350, grammarRule],
  );

  const [currentIdx, setCurrentIdx] = useState(() =>
    Math.max(0, Math.min(Math.max(0, questions.length - 1), initialQuestionIndex)),
  );
  const [answers, setAnswers] = useState<Record<string, number>>(initialAnswers);
  const [submittedResult, setSubmittedResult] = useState<{
    overallPct: number;
    bySkill: SkillAccuracy;
  } | null>(null);
  const [wrongReviewIdx, setWrongReviewIdx] = useState(0);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioManager.stop();
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    onProgressReport?.(currentIdx + 1, questions.length, answers);
  }, [currentIdx, questions.length, answers]);

  const currentQ = questions[currentIdx] ?? questions[0]!;

  const selectOption = (optIdx: number) => {
    const nextAnswers = { ...answers, [currentQ.id]: optIdx };
    setAnswers(nextAnswers);

    if (currentIdx < questions.length - 1) {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
      }, 160);
    }
  };

  const submitExam = () => {
    audioManager.stop();
    const graded = gradeFinalExam(questions, answers);
    setWrongReviewIdx(0);
    setSubmittedResult(graded);

    const wrongSig = questions
      .filter((q) => answers[q.id] !== q.correctIndex)
      .map((q) => `${q.id}:${answers[q.id] ?? "x"}`)
      .join("|");

    if (wrongSig && recordedSubmissionSigRef.current !== wrongSig) {
      recordedSubmissionSigRef.current = wrongSig;
      for (const q of questions) {
        if (answers[q.id] === q.correctIndex) continue;
        const chosenIdx = answers[q.id];
        const userAnswer =
          chosenIdx !== undefined ? (q.options[chosenIdx] ?? "(no answer)") : "(not answered)";
        const correctAnswer = q.options[q.correctIndex] ?? "";
        const explained = explainExamWrongQuestion({
          question: q,
          userAnswer,
          grammarRule,
          words350,
        });
        void saveMistake({
          kind: q.skill === "listening" ? "listening" : "exam",
          prompt: q.prompt,
          userAnswer,
          correctAnswer,
          whyWrong: explained.why,
          whyRight: explained.tip,
          why: explained.why,
          tip: explained.tip,
          patternTag: explained.patternTag,
          arWhy: explained.arWhy ?? null,
          ruleId: q.ruleId ?? null,
          wordId: null,
          word: q.targetWord ?? null,
          stageId: story.id,
          sourceLabel: `Stage ${story.partNumber} · Step 9 · Final exam (${q.skillLabel})`,
          itemSnapshot: {
            exerciseType: "exam_mcq",
            prompt: q.prompt,
            options: q.options,
            correctAnswer,
            ...(q.storySentence ? { sentence: q.storySentence } : {}),
            ...(q.audioText ? { audioText: q.audioText } : {}),
            ...(q.targetWord ? { word: q.targetWord } : {}),
          },
        });
      }
    }
  };

  const wrongQuestionsReview = useMemo(() => {
    if (!submittedResult) return [];
    return questions
      .filter((q) => answers[q.id] !== q.correctIndex)
      .map((q) => {
        const chosenIdx = answers[q.id];
        const userAnswer =
          chosenIdx !== undefined ? (q.options[chosenIdx] ?? "(no answer)") : "(not answered)";
        const correctAnswer = q.options[q.correctIndex] ?? "";
        const explained = explainExamWrongQuestion({
          question: q,
          userAnswer,
          grammarRule,
          words350,
        });
        return {
          question: q,
          userAnswer,
          correctAnswer,
          explained,
        };
      });
  }, [submittedResult, questions, answers, grammarRule, words350]);

  const answeredCount = Object.keys(answers).length;

  useRegisterSessionFooter(
    submittedResult
      ? {
          backLabel: pickUi(UI_STRINGS.session.back, uiLang),
          onBack: () => setSubmittedResult(null),
          primaryLabel: hasNextPart
            ? pickUi(UI_STRINGS.session.startNextPart, uiLang)
            : pickUi(UI_STRINGS.session.viewReport, uiLang),
          onPrimary: () => onFinishExam(submittedResult, hasNextPart ? "next" : "report"),
          centerStat: `Score ${submittedResult.overallPct}%`,
        }
      : {
          backLabel: "Back",
          backDisabled: currentIdx === 0 && !onBackStep,
          onBack: () => {
            audioManager.stop();
            if (currentIdx > 0) {
              setCurrentIdx((i) => Math.max(0, i - 1));
            } else {
              onBackStep?.();
            }
          },
          primaryLabel: currentIdx < questions.length - 1 ? "Next" : "Finish exam",
          onPrimary: () => {
            audioManager.stop();
            if (currentIdx < questions.length - 1) {
              setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
            } else {
              submitExam();
            }
          },
          pageIndex: currentIdx,
          totalPages: questions.length,
          onJumpPage: (idx) => setCurrentIdx(idx),
          centerStat: `${currentIdx + 1} of ${questions.length} · ${answeredCount} answered`,
        },
    [submittedResult, hasNextPart, uiLang, currentIdx, questions.length, answeredCount, onBackStep],
  );

  /* ---------------- EXAM RESULT SCREEN ---------------- */
  if (submittedResult) {
    const rows: Array<{ label: string; pct: number }> = [
      { label: "Listening", pct: submittedResult.bySkill.listening },
      { label: "Words", pct: submittedResult.bySkill.words },
      { label: "Reading", pct: submittedResult.bySkill.reading },
      { label: "Grammar", pct: submittedResult.bySkill.grammar },
      { label: "Writing", pct: submittedResult.bySkill.writing },
      { label: "Speaking", pct: submittedResult.bySkill.speaking },
    ];

    const weakSkills = rows.filter((r) => r.pct < 75).map((r) => r.label);
    const safeWrongIdx = Math.max(
      0,
      Math.min(Math.max(0, wrongQuestionsReview.length - 1), wrongReviewIdx),
    );
    const activeWrong = wrongQuestionsReview[safeWrongIdx];

    return (
      <div className="dh-fade-up mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col justify-center gap-4 pb-[4vh]">
        <div className="shrink-0">
          <p className="text-xs font-semibold text-[#2fd37a]">{story.title} complete</p>
          <h2 className="mt-1 text-2xl font-extrabold text-[#f4f1f0] sm:text-3xl">
            Exam result: {submittedResult.overallPct}%
          </h2>
        </div>

        <StageColumns
          layout="equal"
          main={
            <div className="dh-simple-card flex flex-col gap-3 p-5">
              {rows.map((r) => {
                const high = r.pct >= 75;
                return (
                  <div key={r.label} className="grid grid-cols-[90px_1fr_44px] items-center gap-3">
                    <span className="text-sm font-semibold text-[#a8a2a3]">{r.label}</span>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#231f21]">
                      <div
                        className="dh-progress-fill h-full w-full rounded-full"
                        style={{
                          transform: `scaleX(${Math.max(0.05, r.pct / 100)})`,
                          backgroundColor: high ? "var(--dh-green)" : "var(--dh-warm)",
                        }}
                      />
                    </div>
                    <span className="dh-simple-tabular text-right text-sm font-bold text-[#f4f1f0]">
                      {r.pct}%
                    </span>
                  </div>
                );
              })}

              <div className="mt-1 space-y-2 border-t border-[#2b2728] pt-3">
                <p className="text-xs font-semibold text-[#a8a2a3]">
                  {weakSkills.length > 0
                    ? `Focus next: ${weakSkills.join(", ")} · Rule ${grammarRule.id} (${grammarRule.titleEn})`
                    : "Strong score across all 6 skills!"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/words"
                    dir={uiLang === "ar" ? "rtl" : "ltr"}
                    className="dh-simple-btn dh-simple-btn-surface min-h-[42px] px-4 text-xs"
                  >
                    {pickUi(UI_STRINGS.report.reviewWords, uiLang)}
                  </Link>
                  <button
                    type="button"
                    dir={uiLang === "ar" ? "rtl" : "ltr"}
                    onClick={() => onFinishExam(submittedResult, "report")}
                    className="dh-simple-btn dh-simple-btn-surface min-h-[42px] px-4 text-xs"
                  >
                    {pickUi(UI_STRINGS.session.viewReport, uiLang)}
                  </button>
                </div>
              </div>
            </div>
          }
          side={
            wrongQuestionsReview.length > 0 && activeWrong ? (
              <div
                data-testid="exam-wrong-review"
                className="dh-simple-card flex flex-col gap-3 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-[#ff5d5d]">
                      Wrong answers ({wrongQuestionsReview.length})
                    </p>
                    <p className="text-xs text-[#a8a2a3]">
                      {activeWrong.question.skillLabel} · {safeWrongIdx + 1} of{" "}
                      {wrongQuestionsReview.length}
                    </p>
                  </div>
                  {wrongQuestionsReview.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous wrong question"
                        disabled={safeWrongIdx === 0}
                        onClick={() => setWrongReviewIdx((i) => Math.max(0, i - 1))}
                        className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-2.5 text-xs"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next wrong question"
                        disabled={safeWrongIdx >= wrongQuestionsReview.length - 1}
                        onClick={() =>
                          setWrongReviewIdx((i) =>
                            Math.min(wrongQuestionsReview.length - 1, i + 1),
                          )
                        }
                        className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-2.5 text-xs"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <p className="line-clamp-2 text-sm font-bold text-[#f4f1f0]">
                  {activeWrong.question.prompt}
                </p>

                <PracticeFeedbackPanel
                  status="wrong"
                  userAnswer={activeWrong.userAnswer}
                  correctAnswer={activeWrong.correctAnswer}
                  why={activeWrong.explained.why}
                  tip={activeWrong.explained.tip}
                  patternTag={activeWrong.explained.patternTag}
                  arWhy={activeWrong.explained.arWhy ?? null}
                  {...(activeWrong.explained.arWhySource
                    ? { arWhySource: activeWrong.explained.arWhySource }
                    : {})}
                  showArabic={showArabic}
                  showDraftArabic={showDraftArabic}
                  reviewLink={
                    activeWrong.question.ruleId
                      ? {
                          to: "/grammar/rule/$id",
                          params: { id: String(activeWrong.question.ruleId) },
                          label: "Review the rule",
                        }
                      : activeWrong.question.skill === "words"
                        ? { to: "/words", label: "Review the rule" }
                        : {
                            to: "/grammar/rule/$id",
                            params: { id: String(grammarRule.id) },
                            label: "Review the rule",
                          }
                  }
                  showNextButton={false}
                />
              </div>
            ) : (
              <div className="dh-simple-card flex flex-col gap-3 p-5 sm:p-6">
                <p className="text-base font-bold text-[#2fd37a]">All answers correct</p>
                <p className="text-sm leading-relaxed text-[#a8a2a3]">
                  Zero wrong answers in this exam. Review your words or continue to your stage
                  report.
                </p>
              </div>
            )
          }
        />
      </div>
    );
  }

  /* ---------------- ACTIVE EXAM QUESTION ---------------- */
  const chosenForCurrent = answers[currentQ.id];

  return (
    <div className="dh-fade-up mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col gap-4 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {SKILL_TABS.map((tab) => {
            const isCurrentSkill = currentQ.skill === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-active={isCurrentSkill}
                onClick={() => {
                  const firstForSkill = questions.findIndex((q) => q.skill === tab.key);
                  if (firstForSkill >= 0) setCurrentIdx(firstForSkill);
                }}
                className="dh-simple-pill min-h-[40px] px-4 text-xs"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={submitExam}
          className="dh-simple-btn dh-simple-btn-surface min-h-[44px] px-4 text-xs text-[#2fd37a]"
        >
          Finish exam ({answeredCount}/{questions.length})
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-6 pb-[6vh]">
        <div className="flex items-center gap-4">
          {currentQ.audioText && (
            <button
              type="button"
              onClick={() => audioManager.speakText(currentQ.audioText!)}
              aria-label="Play audio prompt"
              className="flex size-14 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#1b1819] text-[#2fd37a] hover:bg-[#231f21]"
            >
              <Volume2 className="size-6" aria-hidden="true" />
            </button>
          )}
          <h2 className="max-w-[65ch] text-[clamp(24px,2.8vw,44px)] font-extrabold leading-snug text-[#f4f1f0]">
            {currentQ.prompt}
          </h2>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {currentQ.options.map((opt, idx) => {
            const selected = chosenForCurrent === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => selectOption(idx)}
                className={`dh-option-row flex items-center gap-4 rounded-[16px] border text-left transition-colors ${
                  selected
                    ? "border-[#2fd37a] bg-[#2fd37a]/10 text-[#f4f1f0]"
                    : "border-[#2b2728] bg-[#1b1819] text-[#f4f1f0] hover:bg-[#231f21]"
                }`}
              >
                <span
                  className={`dh-simple-tabular flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-bold ${
                    selected ? "bg-[#2fd37a] text-[#072213]" : "bg-[#231f21] text-[#a8a2a3]"
                  }`}
                >
                  {idx + 1}
                </span>
                <span className="font-bold">{opt}</span>
              </button>
            );
          })}
        </div>

        <div className="flex h-6 items-center" aria-live="polite">
          {chosenForCurrent !== undefined && (
            <span data-testid="exam-answer-saved" className="text-xs font-semibold text-[#a8a2a3]">
              Answer saved
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
