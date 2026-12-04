import coffee from "@/assets/word-coffee.jpg";
import wait from "@/assets/word-wait.jpg";
import plan from "@/assets/word-plan.jpg";
import meet from "@/assets/word-meet.jpg";

export const STEPS = [
  { key: "Listening", min: 20 },
  { key: "Reading", min: 15 },
  { key: "Words", min: 15 },
  { key: "Speaking", min: 10 },
  { key: "Writing", min: 5 },
] as const;
export const CYCLE_MIN = STEPS.reduce((a, s) => a + s.min, 0); // 65

export type Word = { word: string; type: string; explain: string; phrase: string; ar: string; img: string; level: string };
export const WORDS: Word[] = [
  { word: "grab", type: "verb", explain: "To take something quickly.", phrase: "Let's grab a coffee before the meeting.", ar: "يأخذ بسرعة", img: coffee, level: "A1" },
  { word: "wait", type: "verb", explain: "To stay in one place until something happens.", phrase: "I'm waiting for the next train.", ar: "ينتظر", img: wait, level: "A0" },
  { word: "plan", type: "noun", explain: "A list of things you want to do.", phrase: "What's the plan for today?", ar: "خطة", img: plan, level: "A1" },
  { word: "catch up", type: "phrasal verb", explain: "To talk with someone about recent news.", phrase: "We should catch up this week.", ar: "يتبادل الأخبار", img: meet, level: "A1" },
];

export type Phrase = { text: string; meaning: string; ar: string; status: "New" | "Learning" | "Review" | "Mastered"; due?: string; topic: string };
export const PHRASES: Phrase[] = [
  { text: "Let's circle back on that.", meaning: "Let's talk about this again later.", ar: "لنعد إلى هذا لاحقاً", status: "New", topic: "Work" },
  { text: "I'm running a bit late.", meaning: "I will arrive after the planned time.", ar: "سأتأخر قليلاً", status: "New", topic: "Daily life" },
  { text: "Could you say that again?", meaning: "Please repeat what you said.", ar: "هل يمكنك إعادة ذلك؟", status: "Learning", topic: "Conversation" },
  { text: "It's up to you.", meaning: "You can decide.", ar: "القرار لك", status: "Review", due: "Today", topic: "Conversation" },
  { text: "I'll get back to you.", meaning: "I will answer you later.", ar: "سأرد عليك لاحقاً", status: "Review", due: "Tomorrow", topic: "Work" },
  { text: "That makes sense.", meaning: "I understand, and I agree.", ar: "هذا منطقي", status: "Mastered", topic: "Conversation" },
  { text: "No worries at all.", meaning: "It's not a problem.", ar: "لا مشكلة إطلاقاً", status: "Mastered", topic: "Daily life" },
  { text: "Let me think about it.", meaning: "I need time before I decide.", ar: "دعني أفكر في الأمر", status: "Review", due: "Sun", topic: "Daily life" },
];

export const TRANSCRIPT = [
  { t: 0, en: "Good morning. Today we're going to talk about small habits." },
  { t: 6, en: "Most people think change needs a big plan." },
  { t: 11, en: "But in reality, tiny daily actions add up over time." },
  { t: 17, en: "If you read for ten minutes every day, that's sixty hours a year." },
  { t: 24, en: "So the question is: what can you do today, in just one hour?" },
];

export const READING = {
  title: "The Morning Café",
  level: "A1–A2",
  body: [
    "Every morning, Sara walks to a small café near her office. She orders the same thing: a hot coffee and a piece of bread.",
    "The café is quiet before eight o'clock. Sara likes to sit by the window and plan her day in a small notebook.",
    "One day, the owner asks her, \"Why do you always come so early?\" Sara smiles. \"This is my quiet hour,\" she says. \"It helps me think.\"",
  ],
  vocab: { orders: "asks to buy (food or drink)", quiet: "with very little noise", owner: "the person who has the shop", plan: "decide what to do", notebook: "a small book for writing" } as Record<string, string>,
  ar: { orders: "يطلب", quiet: "هادئ", owner: "المالك", plan: "يخطط", notebook: "دفتر" } as Record<string, string>,
};

export const DICTIONARY = [
  { word: "habit", ipa: "/ˈhæb.ɪt/", type: "noun", explain: "Something you do often, almost without thinking.", examples: ["Reading before bed is a good habit.", "I'm trying to break the habit of checking my phone."], ar: "عادة" },
  { word: "improve", ipa: "/ɪmˈpruːv/", type: "verb", explain: "To become better, or make something better.", examples: ["My English is improving every week.", "How can I improve my speaking?"], ar: "يحسّن" },
  { word: "schedule", ipa: "/ˈskedʒ.uːl/", type: "noun", explain: "A plan that shows when things will happen.", examples: ["What's your schedule like tomorrow?", "We are behind schedule."], ar: "جدول" },
  { word: "confident", ipa: "/ˈkɑːn.fə.dənt/", type: "adjective", explain: "Feeling sure about yourself and your ability.", examples: ["She feels confident when she speaks.", "I'm not confident about the test."], ar: "واثق" },
  { word: "afford", ipa: "/əˈfɔːrd/", type: "verb", explain: "To have enough money or time for something.", examples: ["I can't afford a new car.", "We can't afford to wait."], ar: "يستطيع تحمّل" },
];

export const HISTORY = [
  { date: "Thu, Oct 29", cycles: 1, min: 65, words: 12, phrases: 6, note: "Listening felt easier today." },
  { date: "Wed, Oct 28", cycles: 2, min: 130, words: 20, phrases: 10, note: "Struggled with 'th' sounds." },
  { date: "Tue, Oct 27", cycles: 1, min: 58, words: 9, phrases: 5, note: "" },
  { date: "Mon, Oct 26", cycles: 1, min: 65, words: 11, phrases: 6, note: "Great reading text about travel." },
  { date: "Sun, Oct 25", cycles: 1, min: 65, words: 10, phrases: 4, note: "" },
];

/** Deterministic 18 weeks of activity (0–4 intensity). */
export const CALENDAR = Array.from({ length: 18 * 7 }, (_, i) => {
  const v = (i * 37 + 11) % 10;
  return i > 120 ? 0 : v < 2 ? 0 : v < 4 ? 1 : v < 7 ? 2 : v < 9 ? 3 : 4;
});
