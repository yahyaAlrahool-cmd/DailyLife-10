import type { GrammarRule, SkillAccuracy, StoryPart, Word350Entry } from "@/lib/simple/schemas";

export type ExamSkillKey = keyof SkillAccuracy;

export interface ExamQuestionItem {
  id: string;
  skill: ExamSkillKey;
  skillLabel: string;
  prompt: string;
  audioText?: string;
  options: string[];
  correctIndex: number;
  ruleId?: number;
  targetWord?: string;
  storySentence?: string;
}

const SKILL_LABELS: Record<ExamSkillKey, string> = {
  listening: "Listening",
  words: "Words",
  reading: "Reading",
  grammar: "Grammar",
  writing: "Writing",
  speaking: "Speaking",
};

/**
 * Generates an ~20-item final exam spanning all 6 skill areas in plain code.
 */
export function buildStageFinalExam(input: {
  story: StoryPart;
  pickedWords: readonly string[];
  words350: readonly Word350Entry[];
  grammarRule: GrammarRule;
}): ExamQuestionItem[] {
  const items: ExamQuestionItem[] = [];
  const sentences = input.story.sentences;
  const wordPool = Array.from(
    new Set([
      ...input.pickedWords,
      ...sentences.flatMap((s) => s.newWords),
      ...input.words350.slice(0, 10).map((w) => w.word),
    ]),
  ).filter((w) => w.length >= 3);

  // 1. Listening (4 items)
  for (let i = 0; i < 4; i++) {
    const s = sentences[i % sentences.length]!;
    const otherA = sentences[(i + 2) % sentences.length]?.text ?? "It rained all afternoon.";
    const otherB = sentences[(i + 4) % sentences.length]?.text ?? "He forgot his red bicycle.";
    const otherC = "We waited at the train station until sunset.";
    const correctIndex = i % 4;
    const options = [otherA, otherB, otherC];
    options.splice(correctIndex, 0, s.text);

    items.push({
      id: `exam-listen-${i}`,
      skill: "listening",
      skillLabel: SKILL_LABELS.listening,
      prompt: "Listen and pick the sentence you hear:",
      audioText: s.text,
      options,
      correctIndex,
      storySentence: s.text,
    });
  }

  // 2. Words (4 items)
  for (let i = 0; i < 4; i++) {
    const targetWord = wordPool[i % wordPool.length] ?? "story";
    const ctxSentence =
      sentences.find((s) => new RegExp(`\\b${targetWord}\\b`, "i").test(s.text))?.text ??
      sentences[i % sentences.length]!.text;
    const blanked = ctxSentence.replace(new RegExp(`\\b${targetWord}\\b`, "i"), "____");
    const distractors = wordPool.filter((w) => w !== targetWord).slice(0, 3);
    while (distractors.length < 3) {
      distractors.push(["window", "paper", "music"][distractors.length] ?? "table");
    }
    const correctIndex = (i + 1) % 4;
    const options = [...distractors];
    options.splice(correctIndex, 0, targetWord);

    items.push({
      id: `exam-words-${i}`,
      skill: "words",
      skillLabel: SKILL_LABELS.words,
      prompt: blanked.includes("____")
        ? `Choose the missing word: "${blanked}"`
        : `Which word appeared in this part of "${input.story.title}"?`,
      options,
      correctIndex,
      targetWord,
      storySentence: ctxSentence,
    });
  }

  // 3. Reading (4 items)
  for (let i = 0; i < 4; i++) {
    const s = sentences[(i + 3) % sentences.length]!;
    const correctIndex = (i + 2) % 4;
    const d1 = "Everyone left the building before morning.";
    const d2 = "Nobody brought a notebook or a pen.";
    const d3 = "The class went to a museum far away.";
    const options = [d1, d2, d3];
    options.splice(correctIndex, 0, s.text);

    items.push({
      id: `exam-reading-${i}`,
      skill: "reading",
      skillLabel: SKILL_LABELS.reading,
      prompt: `According to ${input.story.title}, which statement is true?`,
      options,
      correctIndex,
      storySentence: s.text,
    });
  }

  // 4. Grammar (4 items)
  for (let i = 0; i < 4; i++) {
    const ex =
      input.grammarRule.examples[i % input.grammarRule.examples.length]?.en ??
      "My teacher reads a short story.";
    const words = ex.replace(/[.!?]+$/, "").split(/\s+/);
    const wrong1 =
      words.length > 1 ? `${words[0]} ${words[1]}s ${words.slice(2).join(" ")}.` : "He going now.";
    const wrong2 = "They was sit in room.";
    const wrong3 = "Yesterday she will reads tomorrow.";
    const correctIndex = (i + 3) % 4;
    const options = [wrong1 === ex ? "He don't likes reading." : wrong1, wrong2, wrong3];
    options.splice(correctIndex, 0, ex);

    items.push({
      id: `exam-grammar-${i}`,
      skill: "grammar",
      skillLabel: SKILL_LABELS.grammar,
      prompt: `${input.grammarRule.titleEn}: Choose the grammatically correct sentence.`,
      options,
      correctIndex,
      ruleId: input.grammarRule.id,
      storySentence: ex,
    });
  }

  // 5. Writing (2 items)
  const wq = input.story.writingQuestions[0] ?? "Describe the main event in this stage.";
  items.push({
    id: "exam-writing-0",
    skill: "writing",
    skillLabel: SKILL_LABELS.writing,
    prompt: `Pick the clearest written answer for: "${wq}"`,
    options: [
      sentences[1]?.text ?? "Sam lives in a small town.",
      "yes town small live.",
      "because morning school not.",
      "story teacher maybe.",
    ],
    correctIndex: 0,
  });
  items.push({
    id: "exam-writing-1",
    skill: "writing",
    skillLabel: SKILL_LABELS.writing,
    prompt: "Which closing sentence is punctuated and structured cleanly?",
    options: [
      "feel ready learn.",
      sentences.at(-1)?.text ?? "I feel ready to learn every single day.",
      "ready to learning day every",
      "i feeling ready",
    ],
    correctIndex: 1,
  });

  // 6. Speaking (2 items)
  items.push({
    id: "exam-speaking-0",
    skill: "speaking",
    skillLabel: SKILL_LABELS.speaking,
    prompt: "Which spoken response naturally continues a conversation about class?",
    audioText: sentences[3]?.text ?? "My teacher reads a short story to the class.",
    options: [
      "What did you enjoy most about the story?",
      "Window table morning chair.",
      "Yesterday tomorrow blue.",
      "No words please wait.",
    ],
    correctIndex: 0,
  });
  items.push({
    id: "exam-speaking-1",
    skill: "speaking",
    skillLabel: SKILL_LABELS.speaking,
    prompt: "How should you politely ask the speaker to repeat a sentence?",
    options: [
      "Fast more!",
      "Stop talking now.",
      "Could you say that sentence again slowly?",
      "Repeat word only.",
    ],
    correctIndex: 2,
  });

  return items;
}

export function gradeFinalExam(
  questions: readonly ExamQuestionItem[],
  selectedByQuestionId: Record<string, number>,
): {
  overallPct: number;
  bySkill: SkillAccuracy;
} {
  const totals: Record<ExamSkillKey, { right: number; total: number }> = {
    listening: { right: 0, total: 0 },
    words: { right: 0, total: 0 },
    reading: { right: 0, total: 0 },
    grammar: { right: 0, total: 0 },
    writing: { right: 0, total: 0 },
    speaking: { right: 0, total: 0 },
  };

  let allRight = 0;
  for (const q of questions) {
    totals[q.skill].total += 1;
    if (selectedByQuestionId[q.id] === q.correctIndex) {
      totals[q.skill].right += 1;
      allRight += 1;
    }
  }

  const pct = (b: { right: number; total: number }) =>
    b.total === 0 ? 100 : Math.round((b.right / b.total) * 100);

  return {
    overallPct: questions.length === 0 ? 100 : Math.round((allRight / questions.length) * 100),
    bySkill: {
      listening: pct(totals.listening),
      words: pct(totals.words),
      reading: pct(totals.reading),
      grammar: pct(totals.grammar),
      writing: pct(totals.writing),
      speaking: pct(totals.speaking),
    },
  };
}
