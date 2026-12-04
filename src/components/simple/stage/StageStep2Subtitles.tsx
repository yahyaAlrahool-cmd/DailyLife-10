import { useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { toast } from "sonner";
import type { StoryPart } from "@/lib/simple/schemas";
import {
  useSubtitleElapsed,
  useSubtitlePlayer,
  type SubtitlePlayerController,
} from "@/lib/simple/subtitle-player";
import { formatMmSs } from "@/lib/simple/session-timer";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";
import { FitText, type FitParagraph } from "@/components/simple/stage/FitText";
import { groupSegmentsIntoParagraphs } from "@/lib/simple/paragraph-merge";
import type { TimedSentence } from "@/lib/simple/subtitle-timing";

interface StageStep2SubtitlesProps {
  story: StoryPart;
  audioSpeed: 0.75 | 1 | 1.25;
  showArabic?: boolean;
  initialSentenceIndex?: number;
  sessionPaused?: boolean;
  onChangeSpeed: (speed: 0.75 | 1 | 1.25) => void;
  onProgressReport?: (sentenceIndex: number, totalSentences: number) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

function SubtitleSentenceProgressText({
  controller,
  totalSentences,
}: {
  controller: SubtitlePlayerController;
  totalSentences: number;
}) {
  const { activeIndex, elapsedMs, totalDurationSec } = useSubtitleElapsed(controller);
  return (
    <>
      Sentence {activeIndex + 1} of {totalSentences} · {formatMmSs(elapsedMs / 1000)} /{" "}
      {formatMmSs(totalDurationSec)}
    </>
  );
}

export function StageStep2Subtitles({
  story,
  audioSpeed,
  initialSentenceIndex = 0,
  sessionPaused = false,
  onChangeSpeed,
  onProgressReport,
  onBackStep,
  onCompleteStep,
}: StageStep2SubtitlesProps) {
  const player = useSubtitlePlayer({
    sentences: story.sentences,
    audioUrl: story.audioUrl,
    explicitDurationSec: story.durationSec ?? null,
    rate: audioSpeed,
    initialIndex: initialSentenceIndex,
    paused: sessionPaused,
    trackElapsed: false,
    onSentenceChange: (idx, total) => onProgressReport?.(idx + 1, total),
    onAudioUnavailable: () => toast.info("Audio unavailable"),
  });

  useEffect(() => {
    onProgressReport?.(player.activeIndex + 1, player.timedSentences.length);
  }, []);

  const totalSentences = player.timedSentences.length;
  const footerCenterNode = useMemo(
    () => (
      <SubtitleSentenceProgressText
        controller={player.controller}
        totalSentences={totalSentences}
      />
    ),
    [player.controller, totalSentences],
  );

  const sentenceParagraphs = useMemo(
    () => groupSegmentsIntoParagraphs(player.timedSentences),
    [player.timedSentences],
  );

  const fitParagraphs: FitParagraph[] = useMemo(
    () =>
      sentenceParagraphs.map((para, pIdx) => ({
        id: `para-${pIdx}`,
        text: para.map((s) => s.text).join(" "),
        render: () => (
          <p className="text-left font-bold">
            {para.map((s) => {
              const isActive = s.index === player.activeIndex;
              return (
                <span key={s.index}>
                  <button
                    type="button"
                    onClick={() => player.jumpToSentence(s.index)}
                    aria-current={isActive ? "true" : undefined}
                    className={`inline cursor-pointer px-1.5 py-0.5 text-left font-bold ${
                      isActive
                        ? "dh-subtitle-active text-[#f4f1f0]"
                        : "dh-subtitle-idle text-[#a39d9a] hover:text-[#f4f1f0]"
                    }`}
                  >
                    {s.text}
                  </button>{" "}
                </span>
              );
            })}
          </p>
        ),
      })),
    [sentenceParagraphs, player.activeIndex, player.jumpToSentence],
  );

  const isAtLast = player.activeIndex >= totalSentences - 1;
  const isFinished = player.status === "finished";

  useRegisterSessionFooter(
    {
      backLabel: "Back",
      backDisabled: player.activeIndex <= 0 && !onBackStep,
      onBack: () => {
        if (player.activeIndex > 0) {
          player.jumpToSentence(player.activeIndex - 1);
        } else {
          player.pause();
          onBackStep?.();
        }
      },
      primaryLabel: "Next",
      onPrimary: () => {
        player.pause();
        onCompleteStep();
      },
      pageIndex: player.activeIndex,
      totalPages: totalSentences,
      onJumpPage: (idx) => player.jumpToSentence(idx),
      centerStatNode: footerCenterNode,
    },
    [
      player.activeIndex,
      player.status,
      totalSentences,
      footerCenterNode,
      onBackStep,
      onCompleteStep,
    ],
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => player.togglePlayPause()}
            aria-pressed={player.status === "playing"}
            className="dh-simple-btn dh-simple-btn-primary"
          >
            {player.status === "playing" ? (
              <Pause className="size-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="size-4 fill-current" aria-hidden="true" />
            )}
            <span>
              {player.status === "playing"
                ? "Pause"
                : player.status === "paused"
                  ? "Resume"
                  : player.status === "finished"
                    ? "Play again"
                    : "Play story"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => player.playSingleSentence()}
            className="dh-simple-btn dh-simple-btn-surface"
          >
            <Volume2 className="size-4" aria-hidden="true" />
            <span>Play sentence</span>
          </button>

          <button
            type="button"
            disabled={player.activeIndex <= 0}
            onClick={() => player.jumpToSentence(player.activeIndex - 1)}
            className="dh-simple-btn dh-simple-btn-surface"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            disabled={isAtLast}
            onClick={() => player.jumpToSentence(player.activeIndex + 1)}
            className="dh-simple-btn dh-simple-btn-surface"
          >
            <span>Next sentence</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const nextRate = audioSpeed === 0.75 ? 1 : audioSpeed === 1 ? 1.25 : 0.75;
              onChangeSpeed(nextRate);
            }}
            className="dh-simple-btn dh-simple-btn-surface"
          >
            {audioSpeed}x
          </button>

          <span className="dh-simple-tabular rounded-full border border-[#2b2728] bg-[#1b1819] px-4 py-2 text-xs font-semibold text-[#f4f1f0]">
            {footerCenterNode}
          </span>
        </div>
      </div>

      {player.warning && (
        <p
          role="status"
          className="shrink-0 rounded-xl border border-[#ffb454]/40 bg-[#ffb454]/10 px-3 py-2 text-xs text-[#ffb454]"
        >
          {player.warning}
        </p>
      )}

      {isFinished && (
        <div className="dh-simple-card dh-fade-up flex shrink-0 flex-wrap items-center justify-between gap-3 border-[#2fd37a]/50 px-4 py-2.5">
          <span className="text-sm font-bold text-[#2fd37a]">Story finished</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => player.replay()}
              className="dh-simple-btn dh-simple-btn-surface min-h-[44px] px-4 text-sm"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={() => onCompleteStep()}
              className="dh-simple-btn dh-simple-btn-primary min-h-[44px] px-4 text-sm"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      <div
        data-testid="subtitles-text-surface"
        className="flex min-h-0 flex-1 flex-col overflow-hidden py-2"
      >
        <FitText
          minFontPx={24}
          maxFontPx={56}
          paragraphs={fitParagraphs}
          textKey={story.id}
          maxWidthCh={false}
        />
      </div>
    </div>
  );
}
