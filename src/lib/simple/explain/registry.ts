import { AR_DRAFT } from "@/content/simple/mock/ar-draft";
import { logPerfEvent } from "@/lib/simple/perf-logger";
import type { GrammarRule } from "@/lib/simple/schemas";
import type { ExamQuestionItem } from "@/lib/simple/exam-builder";
import {
  explainRule1PartsOfSpeech,
  explainRule2SubjectPronouns,
  explainRule4SingularPlural,
  explainRule5Articles,
} from "@/lib/simple/explain/group1-words-nouns";
import {
  explainRule3Prepositions,
  explainRule6Adjectives,
  explainRule7Adverbs,
} from "@/lib/simple/explain/group2-prepositions-modifiers";
import {
  explainRule8SentenceStructure,
  explainRule9PresentSimple,
  explainRule10PastSimple,
  explainRule11FutureSimple,
} from "@/lib/simple/explain/group3-structure-simple-tenses";
import {
  explainRule12PresentContinuous,
  explainRule13PastContinuous,
  explainRule14FutureContinuous,
  explainRule15HelpingVerbs,
} from "@/lib/simple/explain/group4-continuous-helping";
import {
  explainRule16QuestionWords,
  explainRule17MakingQuestions,
} from "@/lib/simple/explain/group5-questions";
import { explainScrambleWrong } from "@/lib/simple/explain/scramble";
import { explainWordQuizChoice } from "@/lib/simple/explain/word-quiz";
import type {
  ExplainContext,
  ExplanationResult,
  RuleExplainerFn,
} from "@/lib/simple/explain/types";

export const CHECK_THE_RULE_FALLBACK_TEXT = "Check the rule";

export const SUPPORTED_GRAMMAR_ITEM_TYPES = new Set([
  "fill_gap",
  "fix_error",
  "word_order",
  "scramble",
  "grammar",
]);

export const RULE_EXPLAINER_REGISTRY: Record<number, RuleExplainerFn> = {
  1: explainRule1PartsOfSpeech,
  2: explainRule2SubjectPronouns,
  3: explainRule3Prepositions,
  4: explainRule4SingularPlural,
  5: explainRule5Articles,
  6: explainRule6Adjectives,
  7: explainRule7Adverbs,
  8: explainRule8SentenceStructure,
  9: explainRule9PresentSimple,
  10: explainRule10PastSimple,
  11: explainRule11FutureSimple,
  12: explainRule12PresentContinuous,
  13: explainRule13PastContinuous,
  14: explainRule14FutureContinuous,
  15: explainRule15HelpingVerbs,
  16: explainRule16QuestionWords,
  17: explainRule17MakingQuestions,
};

const loggedNoMatchKeys = new Set<string>();

export function clearExplainerDevWarningsForTest(): void {
  loggedNoMatchKeys.clear();
}

function logExplainerFallbackWarning(ruleId: number | null, itemType: string): void {
  const key = `${String(ruleId)}:${itemType}`;
  logPerfEvent("explain:noMatch", `ruleId=${String(ruleId)} itemType=${itemType}`);
  if (import.meta.env.DEV && !loggedNoMatchKeys.has(key)) {
    loggedNoMatchKeys.add(key);
    console.warn("[explain] No explainer matched; showing 'Check the rule' fallback:", {
      ruleId,
      itemType,
    });
  }
}

function attachVerifiedOrDraftSentenceArabic(
  result: ExplanationResult,
  correctAnswer: string,
): ExplanationResult {
  if (result.arWhy) return result;
  const clean = correctAnswer.trim();
  const draftSentenceAr = AR_DRAFT.sentences[clean] ?? AR_DRAFT.sentences[`${clean}.`] ?? null;
  if (draftSentenceAr) {
    return {
      ...result,
      arWhy: draftSentenceAr,
      arWhySource: "draft",
    };
  }
  const lower = clean.toLowerCase();
  const draftWordAr = AR_DRAFT.words[lower] ?? null;
  if (draftWordAr) {
    return {
      ...result,
      arWhy: `${clean} = ${draftWordAr}`,
      arWhySource: "draft",
    };
  }
  return result;
}

/**
 * Central PART 3A wrong-answer explainer registry.
 * - Authored distractors use their own validated `whyWrong`.
 * - Scramble & Word Quiz route to their specialized explainers.
 * - Rules 1..17 dispatch through RULE_EXPLAINER_REGISTRY.
 * - Unmatched ruleId + itemType NEVER dump generic `rule.usage`: returns "Check the rule" + DEV warning.
 */
export function explainWrongAnswer(ctx: ExplainContext): ExplanationResult {
  // 1. Authored distractor-specific whyWrong always wins when supplied
  const authoredReason = ctx.context?.distractorReasons?.[ctx.userAnswer]?.trim();
  if (authoredReason) {
    return attachVerifiedOrDraftSentenceArabic(
      {
        why: authoredReason,
        tip: ctx.context?.ruleTitle
          ? `Pattern: ${ctx.context.ruleTitle}.`
          : "Compare your option with the correct form above.",
        patternTag: ctx.ruleId ? `authored-rule-${ctx.ruleId}` : "authored-item",
      },
      ctx.correctAnswer,
    );
  }

  // 2. Specialized item types
  if (ctx.itemType === "scramble") {
    return explainScrambleWrong(ctx);
  }

  if (ctx.itemType === "word_quiz") {
    return explainWordQuizChoice(ctx);
  }

  // 3. Grammar rule explainers (Rules 1..17)
  if (
    ctx.ruleId !== null &&
    SUPPORTED_GRAMMAR_ITEM_TYPES.has(ctx.itemType) &&
    RULE_EXPLAINER_REGISTRY[ctx.ruleId]
  ) {
    const fn = RULE_EXPLAINER_REGISTRY[ctx.ruleId]!;
    const out = fn(ctx);
    if (out) {
      return attachVerifiedOrDraftSentenceArabic(out, ctx.correctAnswer);
    }
  }

  // 4. Fallback: NEVER show generic rule summary; show "Check the rule" + DEV warning
  logExplainerFallbackWarning(ctx.ruleId, ctx.itemType);
  return {
    why: CHECK_THE_RULE_FALLBACK_TEXT,
    tip: "Open Review the rule to check this pattern.",
    patternTag: "check-the-rule",
    arWhy: null,
    isFallback: true,
  };
}

/**
 * Plain-English 4-part explainer for Final Exam Result wrong questions.
 */
export function explainExamWrongQuestion(input: {
  question: ExamQuestionItem;
  userAnswer: string;
  grammarRule: GrammarRule;
  words350?: ExplainContext["context"] extends infer C
    ? C extends { words350?: infer W }
      ? W
      : undefined
    : never;
  oxford?: ExplainContext["context"] extends infer C
    ? C extends { oxford?: infer O }
      ? O
      : undefined
    : never;
}): ExplanationResult {
  const { question, userAnswer, grammarRule } = input;
  const correctAnswer = question.options[question.correctIndex] ?? "";

  if (question.skill === "grammar") {
    return explainWrongAnswer({
      ruleId: question.ruleId ?? grammarRule.id,
      prompt: question.prompt,
      userAnswer,
      correctAnswer,
      itemType: "fix_error",
      context: {
        ruleTitle: grammarRule.titleEn,
        formula: grammarRule.formula,
      },
    });
  }

  if (question.skill === "words") {
    return explainWrongAnswer({
      ruleId: null,
      prompt: question.prompt,
      userAnswer,
      correctAnswer,
      itemType: "word_quiz",
      context: {
        sentence: question.storySentence ?? question.prompt,
        ...(input.words350 ? { words350: input.words350 } : {}),
        ...(input.oxford ? { oxford: input.oxford } : {}),
      },
    });
  }

  if (question.skill === "listening") {
    return attachVerifiedOrDraftSentenceArabic(
      {
        why: `You picked "${userAnswer}", which is a different sentence from what was spoken in the audio. The sentence you heard is "${correctAnswer}".`,
        tip: "Listen for key nouns and verbs at the start and end of the sentence.",
        patternTag: "exam-listening-match",
      },
      correctAnswer,
    );
  }

  if (question.skill === "reading") {
    return attachVerifiedOrDraftSentenceArabic(
      {
        why: `"${userAnswer}" does not match what happened in the story. The true sentence from the story is "${correctAnswer}".`,
        tip: "Check who did the action and the exact details in the story text.",
        patternTag: "exam-reading-detail",
      },
      correctAnswer,
    );
  }

  if (question.skill === "writing") {
    return attachVerifiedOrDraftSentenceArabic(
      {
        why: `"${userAnswer}" is missing a clear Subject + Verb structure or proper capitalization and end punctuation. "${correctAnswer}" is a complete, clear sentence.`,
        tip: "Start with a capital letter, use Subject + Verb + Object, and end with a period.",
        patternTag: "exam-writing-sentence",
      },
      correctAnswer,
    );
  }

  if (question.skill === "speaking") {
    return attachVerifiedOrDraftSentenceArabic(
      {
        why: `"${userAnswer}" sounds unnatural or unclear in conversation. "${correctAnswer}" is a complete, polite spoken response.`,
        tip: "Use a full, polite sentence instead of isolated words.",
        patternTag: "exam-speaking-response",
      },
      correctAnswer,
    );
  }

  logExplainerFallbackWarning(question.ruleId ?? null, question.skill);
  return {
    why: CHECK_THE_RULE_FALLBACK_TEXT,
    tip: "Review the stage material for this skill.",
    patternTag: "check-the-rule",
    arWhy: null,
    isFallback: true,
  };
}
