import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { A1_STAGE_CONTENTS, A1_STAGES } from "@/content/a1";
import { FIXTURE_STORY_PACKAGE } from "@/content/stories";
import { MediaPlayer } from "@/components/listening/MediaPlayer";
import {
  applyStoryPackageToStage,
  checkStoryCefrLevel,
  convertStoryToListeningUnitsData,
  storyManifestSchema,
  storyPackageSchema,
} from "@/lib/path/stories-pipeline";

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Stories pipeline TS loader, CEFR check, and MediaPlayer sync", () => {
  it("validates fixture story JSON and converts it into listening_guided, shadowing, and listening_final units", () => {
    const parsed = storyPackageSchema.parse(FIXTURE_STORY_PACKAGE);
    expect(parsed.slug).toBe("morning-bread-walk");
    expect(parsed.segments).toHaveLength(4);

    const unitsData = convertStoryToListeningUnitsData(parsed);
    expect(unitsData.listeningGuided.source).toBe("story_segments");
    expect(unitsData.listeningGuided.isMockTiming).toBe(false);
    expect(unitsData.listeningGuided.audioRef).toBe("/stories/morning-bread-walk.mp3");
    expect(unitsData.listeningGuided.segments).toHaveLength(4);
    expect(unitsData.shadowing.sentences.length).toBeGreaterThan(0);
    expect(unitsData.listeningFinal.audioRef).toBe("/stories/morning-bread-walk.mp3");

    const manifestOk = storyManifestSchema.safeParse({
      version: 1,
      generatedAt: "2026-12-01T10:00:00Z",
      stories: [
        {
          title: parsed.title,
          slug: parsed.slug,
          cefrGuess: parsed.cefrGuess,
          wordCount: parsed.wordCount,
          duration: 14.4,
          audioUrl: parsed.audioUrl,
          cover400: parsed.cover400,
          cover1200: parsed.cover1200,
          segments: parsed.segments,
        },
      ],
    });
    expect(manifestOk.success).toBe(true);
  });

  it("checks story readability against A1 and A2 word lists accurately", () => {
    const a1Words = A1_STAGE_CONTENTS.flatMap((s) => s.coreWords.map((w) => w.word));
    const storyText = FIXTURE_STORY_PACKAGE.segments.map((s) => s.text).join(" ");

    const a1Res = checkStoryCefrLevel(storyText, a1Words, []);
    expect(a1Res.cefrGuess).toBe("A1");
    expect(a1Res.a1CoveragePct).toBeGreaterThanOrEqual(95);

    const b1Res = checkStoryCefrLevel(
      "Neuroplasticity requires deliberate metacognitive regulation during complex synthesis.",
      a1Words,
      ["travel", "ticket"],
    );
    expect(b1Res.cefrGuess).toBe("B1+");
    expect(b1Res.a2CoveragePct).toBeLessThan(95);
  });

  it("overlays real story audio & timings onto a stage while preserving fallback on mock stages", () => {
    const stage1 = A1_STAGES[0]!;
    const guidedMock = stage1.units.find((u) => u.kind === "listening_guided");
    expect(guidedMock?.payload.kind).toBe("listening_guided");
    if (guidedMock?.payload.kind === "listening_guided") {
      expect(guidedMock.payload.isMockTiming).toBe(true);
      expect(guidedMock.payload.audioRef).toBeNull();
    }

    const overlaid = applyStoryPackageToStage(stage1, {
      ...FIXTURE_STORY_PACKAGE,
      stageId: "A1-1",
    });
    const guidedReal = overlaid.units.find((u) => u.kind === "listening_guided");
    expect(guidedReal?.payload.kind).toBe("listening_guided");
    if (guidedReal?.payload.kind === "listening_guided") {
      expect(guidedReal.payload.source).toBe("story_segments");
      expect(guidedReal.payload.isMockTiming).toBe(false);
      expect(guidedReal.payload.audioRef).toBe("/stories/morning-bread-walk.mp3");
      expect(guidedReal.payload.glossary.length).toBeGreaterThan(0);
    }
  });

  it("syncs highlighted sentence in MediaPlayer with start_ms/end_ms, opens tap-a-word card, and sets 0.75/1/1.25 speeds", async () => {
    const { container } = render(
      <MediaPlayer
        clip={{
          id: FIXTURE_STORY_PACKAGE.slug,
          title: FIXTURE_STORY_PACKAGE.title,
          topic: "Market",
          description: "Synced fixture story",
          media_type: "audio",
          media_url: FIXTURE_STORY_PACKAGE.audioUrl,
          thumbnail_url: FIXTURE_STORY_PACKAGE.cover400,
          duration_seconds: 15,
          difficulty_level: "A1",
          transcript: FIXTURE_STORY_PACKAGE.segments.map((s) => s.text).join(" "),
          source: "Daily Hour Stories",
          is_sample: false,
          vocabulary_references: [],
        }}
        position={0}
        segments={FIXTURE_STORY_PACKAGE.segments}
        glossary={[
          {
            word: "market",
            normalized: "market",
            englishDefinition: "A place where people buy fresh food.",
            synonyms: ["shop", "store"],
            arabicHint: null,
            sentence: "I walk to the small market.",
            wordAudioRef: null,
            sentenceAudioRef: null,
          },
        ]}
        onProgress={() => {}}
        onEnded={() => {}}
        onPersistence={() => {}}
      />,
    );

    const audio = container.querySelector("audio")!;
    Object.defineProperty(audio, "duration", { value: 15, configurable: true });
    fireEvent.loadedMetadata(audio);

    // Seek to 8s -> falls inside segment 3 (7000..10600 ms)
    fireEvent.change(screen.getByLabelText("Playback progress"), { target: { value: "8" } });
    const segs = screen.getByLabelText("Synced transcript segments").children;
    expect(segs[2]).toHaveAttribute("data-active", "true");
    expect(segs[0]).toHaveAttribute("data-active", "false");

    // Quick speed buttons 0.75x / 1x / 1.25x
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "0.75×" }));
    });
    expect(audio.playbackRate).toBe(0.75);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "1.25×" }));
    });
    expect(audio.playbackRate).toBe(1.25);

    // Tap a word -> shows definition card
    fireEvent.click(screen.getByRole("button", { name: "market." }));
    const card = screen.getByLabelText("Tap-a-word card");
    expect(card).toHaveTextContent("A place where people buy fresh food.");
  });
});
