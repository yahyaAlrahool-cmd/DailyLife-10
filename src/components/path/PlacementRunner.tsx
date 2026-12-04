import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Mic, Volume2, CheckCircle2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Bar, PageHeader, speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { B_EXTENDED_PLACEMENT_BANK } from "@/content/b2/placement-bank";
import { finalizeBPlacementAttempt } from "@/lib/path/b-placement";
import {
  createInitialPlacementState,
  recordPlacementAnswer,
  selectNextPlacementItem,
} from "@/lib/path/placement";
import {
  MOCK_PLACEMENT_SPEAKING_TASK,
  MOCK_PLACEMENT_WRITING_TASK,
} from "@/lib/path-mock";
import { savePlacementAttempt, syncLearningPathCache } from "@/services/learningPath";
import type { PlacementAttempt } from "@/services/learningPath.schemas";

type Phase = "objective" | "writing" | "speaking" | "result";

export function PlacementRunner() {
  const qc = useQueryClient();
  const [adaptive, setAdaptive] = useState(() => createInitialPlacementState(12));
  const [phase, setPhase] = useState<Phase>("objective");
  const [selected, setSelected] = useState<string | null>(null);
  const [writingText, setWritingText] = useState("");
  const [speakingText, setSpeakingText] = useState("");
  const [result, setResult] = useState<PlacementAttempt | null>(null);
  const speech = useSpeechRecognition("en-US");

  const currentItem =
    phase === "objective" ? selectNextPlacementItem(adaptive, B_EXTENDED_PLACEMENT_BANK) : null;

  function handleNextObjective() {
    if (!currentItem || !selected) return;
    const next = recordPlacementAnswer(adaptive, currentItem, selected);
    setAdaptive(next);
    setSelected(null);
    if (next.completed || !selectNextPlacementItem(next, B_EXTENDED_PLACEMENT_BANK)) {
      setPhase("writing");
    }
  }

  function handleFinishPlacement() {
    const attempt = finalizeBPlacementAttempt(adaptive, {
      writingText,
      speakingText,
    });
    const next = savePlacementAttempt(attempt);
    syncLearningPathCache(qc, next);
    setResult(attempt);
    setPhase("result");
  }

  const progressRatio =
    phase === "objective"
      ? adaptive.answeredIds.length / adaptive.stopRule.maxItems
      : phase === "writing"
        ? 0.85
        : phase === "speaking"
          ? 0.95
          : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Adaptive Placement · pre-A1 to B2+"
        title="Per-skill level check"
        sub="Objective tasks auto-score reading, listening, grammar, and vocabulary. Writing and speaking tasks use an advisory fixed rubric."
        action={
          <Link to="/path" className="btn btn-secondary min-h-10 px-4 text-sm">
            Back to Learning Path
          </Link>
        }
      />

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
          <span>
            {phase === "objective"
              ? `Item ${adaptive.answeredIds.length + 1} of up to ${adaptive.stopRule.maxItems} · Current band: ${adaptive.currentBand}`
              : phase === "writing"
                ? "Short writing task (advisory)"
                : phase === "speaking"
                  ? "Short speaking task (advisory)"
                  : "Placement profile saved"}
          </span>
          <span>{Math.round(progressRatio * 100)}%</span>
        </div>
        <Bar value={progressRatio} />
      </div>

      {phase === "objective" && currentItem && (
        <section className="surface-card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">
              {currentItem.skill} · {currentItem.cefrBand}
            </p>
            {currentItem.skill === "listening" && (
              <Button
                variant="unstyled"
                size="content"
                onClick={() => speak(currentItem.stimulus)}
                className="btn btn-secondary min-h-10 px-4 text-sm"
              >
                <Volume2 className="size-4" aria-hidden="true" />
                Play audio prompt
              </Button>
            )}
          </div>

          {currentItem.passage && (
            <blockquote className="rounded-md border bg-surface p-4 text-sm leading-relaxed">
              {currentItem.passage}
            </blockquote>
          )}

          {currentItem.skill !== "listening" ? (
            <h2 className="text-xl font-semibold">{currentItem.stimulus}</h2>
          ) : (
            <p className="text-sm text-muted-foreground">
              Tap "Play audio prompt" above and choose the matching meaning.
            </p>
          )}

          <div className="grid gap-2.5">
            {currentItem.options.map((opt) => (
              <Button
                key={opt}
                variant="unstyled"
                size="content"
                onClick={() => setSelected(opt)}
                className={`min-h-12 justify-start rounded-md border px-4 py-2.5 text-left text-sm transition ${
                  selected === opt
                    ? "border-primary bg-primary-soft font-semibold"
                    : "hover:bg-surface"
                }`}
              >
                {opt}
              </Button>
            ))}
          </div>

          <div className="flex justify-end">
            <Button
              variant="unstyled"
              size="content"
              disabled={!selected}
              onClick={handleNextObjective}
              className="btn btn-primary min-h-11 px-6"
            >
              Next question
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </section>
      )}

      {phase === "writing" && (
        <section className="surface-card space-y-4 p-5 sm:p-6">
          <p className="eyebrow">Advisory Writing Task</p>
          <h2 className="text-xl font-semibold">{MOCK_PLACEMENT_WRITING_TASK.prompt}</h2>
          <p className="text-xs text-muted-foreground">
            Scored locally by a fixed rubric (length, sentences, vocabulary variety) — advisory
            only.
          </p>
          <textarea
            rows={4}
            value={writingText}
            onChange={(e) => setWritingText(e.target.value)}
            placeholder="Write 2-4 sentences here..."
            aria-label="Placement writing response"
            className="field min-h-28 py-3"
          />
          <div className="flex flex-wrap justify-between gap-3">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPhase("speaking")}
              className="btn btn-ghost min-h-10 px-4 text-sm"
            >
              Skip writing
            </Button>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPhase("speaking")}
              className="btn btn-primary min-h-11 px-6"
            >
              Continue to speaking
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </section>
      )}

      {phase === "speaking" && (
        <section className="surface-card space-y-4 p-5 sm:p-6">
          <p className="eyebrow">Advisory Speaking Task</p>
          <h2 className="text-xl font-semibold">{MOCK_PLACEMENT_SPEAKING_TASK.prompt}</h2>
          <p className="text-xs text-muted-foreground">
            Example: "{MOCK_PLACEMENT_SPEAKING_TASK.sampleResponse}"
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {speech.supported && (
              <Button
                variant="unstyled"
                size="content"
                onClick={() => {
                  if (speech.status === "listening") {
                    void speech.stopAndWait().then((txt) => {
                      if (txt) setSpeakingText(txt);
                    });
                  } else {
                    speech.setText("");
                    speech.start();
                  }
                }}
                className="btn btn-secondary min-h-11 px-4"
              >
                <Mic className="size-4" aria-hidden="true" />
                {speech.status === "listening" ? "Stop recording" : "Speak answer"}
              </Button>
            )}
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(MOCK_PLACEMENT_SPEAKING_TASK.sampleResponse)}
              className="btn btn-ghost min-h-10 px-3 text-sm"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Hear sample
            </Button>
          </div>

          <textarea
            rows={3}
            value={
              speech.status === "listening"
                ? `${speech.finalText} ${speech.interim}`.trim()
                : speakingText
            }
            onChange={(e) => setSpeakingText(e.target.value)}
            placeholder="Recognized speech appears here (or type your spoken response)..."
            aria-label="Placement speaking transcript"
            className="field min-h-24 py-3"
          />

          <div className="flex justify-end gap-3">
            <Button
              variant="unstyled"
              size="content"
              onClick={handleFinishPlacement}
              className="btn btn-primary min-h-11 px-6"
            >
              Finish & compute skill profile
            </Button>
          </div>
        </section>
      )}

      {phase === "result" && result && (
        <section className="surface-card space-y-5 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-brand-text">
            <CheckCircle2 className="size-5" aria-hidden="true" />
            <p className="eyebrow text-brand-text">Skill Profile Ready</p>
          </div>
          <h2 className="text-2xl font-semibold">
            Recommended start stage: {result.overallStartStage} · Priority skill:{" "}
            {result.reinforcementSkill}
          </h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(result.skillProfile).map(([skill, est]) =>
              est ? (
                <div key={skill} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground capitalize">
                    {skill} {est.advisoryOnly ? "· Advisory rubric" : "· Auto-scored"}
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {est.band} ({est.scorePct}%)
                  </p>
                </div>
              ) : null,
            )}
          </div>

          {result.advisoryNotes.length > 0 && (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {result.advisoryNotes.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-3">
            <Link to="/path" className="btn btn-primary min-h-11 px-6">
              Go to Learning Path
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
