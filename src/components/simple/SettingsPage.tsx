import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";
import { DAILY_GOAL_PRESETS, clampDailyGoalMinutes, formatGoalLabel } from "@/lib/simple/plan";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";

export function SettingsPage() {
  const { settings, updateSettings, resetAll } = useSimpleStore();
  const [customMinutes, setCustomMinutes] = useState(String(settings.dailyGoalMinutes));
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const lang = settings.uiLang;
  const isCustomPreset = !DAILY_GOAL_PRESETS.includes(
    settings.dailyGoalMinutes as (typeof DAILY_GOAL_PRESETS)[number],
  );

  function selectGoal(mins: number) {
    const clamped = clampDailyGoalMinutes(mins);
    setCustomMinutes(String(clamped));
    void updateSettings({ dailyGoalMinutes: clamped });
  }

  return (
    <div className="max-w-2xl space-y-8">
      <h1
        className="text-3xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl"
        dir={lang === "ar" ? "rtl" : "ltr"}
      >
        {pickUi(UI_STRINGS.settings.title, lang)}
      </h1>

      {/* Daily goal chips 30m..6h + custom */}
      <section className="space-y-3">
        <p className="text-sm font-medium text-[#a8a2a3]" dir={lang === "ar" ? "rtl" : "ltr"}>
          {pickUi(UI_STRINGS.settings.dailyGoal, lang)}
        </p>
        <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Daily goal">
          {DAILY_GOAL_PRESETS.map((mins) => {
            const active = settings.dailyGoalMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                data-active={active ? "true" : "false"}
                aria-pressed={active}
                onClick={() => selectGoal(mins)}
                className="dh-simple-pill dh-simple-tabular"
              >
                {formatGoalLabel(mins)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <label htmlFor="settings-custom-minutes" className="text-xs text-[#a8a2a3]">
            Custom minutes (30–360)
            {isCustomPreset ? ` · active: ${settings.dailyGoalMinutes}m` : ""}:
          </label>
          <input
            id="settings-custom-minutes"
            type="number"
            min={30}
            max={360}
            step={15}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            className="dh-simple-tabular h-11 w-24 rounded-[12px] border border-[#2b2728] bg-[#1b1819] px-3 font-semibold text-[#f4f1f0]"
          />
          <button
            type="button"
            onClick={() => selectGoal(Number(customMinutes))}
            className="dh-simple-btn dh-simple-btn-surface"
          >
            Apply
          </button>
        </div>
      </section>

      {/* Clean horizontal toggle rows matching Settings screenshot */}
      <section className="divide-y divide-[#2b2728] border-y border-[#2b2728]">
        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-arabic-ui"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {pickUi(UI_STRINGS.settings.arabicUi, lang)}
          </label>
          <Switch
            id="toggle-arabic-ui"
            checked={settings.uiLang === "ar"}
            onCheckedChange={(checked) => void updateSettings({ uiLang: checked ? "ar" : "en" })}
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-verified-arabic"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {pickUi(UI_STRINGS.settings.showArabic, lang)}
          </label>
          <Switch
            id="toggle-verified-arabic"
            checked={settings.showArabic}
            onCheckedChange={(checked) =>
              void updateSettings({ showArabic: checked, showVerifiedArabic: checked })
            }
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-draft-arabic"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {lang === "ar" ? "عرض العربية التجريبية" : "Show draft Arabic"}
          </label>
          <Switch
            id="toggle-draft-arabic"
            checked={settings.showDraftArabic}
            onCheckedChange={(checked) => void updateSettings({ showDraftArabic: checked })}
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-auto-advance"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {pickUi(UI_STRINGS.settings.autoAdvance, lang)}
          </label>
          <Switch
            id="toggle-auto-advance"
            checked={settings.autoAdvance}
            onCheckedChange={(checked) => void updateSettings({ autoAdvance: checked })}
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-fullscreen"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {pickUi(UI_STRINGS.settings.fullscreenSessions, lang)}
          </label>
          <Switch
            id="toggle-fullscreen"
            checked={settings.fullscreenSessions}
            onCheckedChange={(checked) => void updateSettings({ fullscreenSessions: checked })}
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-4 py-3">
          <label
            htmlFor="toggle-reduce-motion"
            className="text-sm font-semibold text-[#f4f1f0] sm:text-base"
            dir={lang === "ar" ? "rtl" : "ltr"}
          >
            {pickUi(UI_STRINGS.settings.reduceMotion, lang)}
          </label>
          <Switch
            id="toggle-reduce-motion"
            checked={settings.reduceMotion}
            onCheckedChange={(checked) => void updateSettings({ reduceMotion: checked })}
            className="data-[state=checked]:bg-[#2fd37a] data-[state=unchecked]:bg-[#2b2728]"
          />
        </div>
      </section>

      {/* Default Audio Speed */}
      <section className="space-y-3">
        <p className="text-sm font-medium text-[#a8a2a3]" dir={lang === "ar" ? "rtl" : "ltr"}>
          {pickUi(UI_STRINGS.settings.audioSpeed, lang)}
        </p>
        <div className="flex flex-wrap gap-2.5" role="group" aria-label="Default audio speed">
          {([0.75, 1, 1.25] as const).map((rate) => (
            <button
              key={rate}
              type="button"
              data-active={settings.audioSpeed === rate ? "true" : "false"}
              aria-pressed={settings.audioSpeed === rate}
              onClick={() => void updateSettings({ audioSpeed: rate })}
              className="dh-simple-pill dh-simple-tabular"
            >
              {rate}x
            </button>
          ))}
        </div>
      </section>

      {/* Reset Local Data with confirmation */}
      <section className="space-y-4 pt-2">
        {!confirmResetOpen ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="dh-simple-btn dh-simple-btn-surface text-[#ff5d5d]"
            >
              {pickUi(UI_STRINGS.settings.resetData, lang)}
            </button>
          </div>
        ) : (
          <div className="dh-simple-card space-y-3 border-[#ff5d5d]/50 p-4">
            <p className="text-sm font-semibold text-[#f4f1f0]">
              {pickUi(UI_STRINGS.settings.resetConfirmTitle, lang)}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  await resetAll();
                  setConfirmResetOpen(false);
                  setResetMessage("Local Simple Mode data reset.");
                }}
                className="dh-simple-btn bg-[#ff5d5d] text-[#0f0d0e]"
              >
                {pickUi(UI_STRINGS.settings.confirmReset, lang)}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="dh-simple-btn dh-simple-btn-surface"
              >
                {pickUi(UI_STRINGS.settings.cancel, lang)}
              </button>
            </div>
          </div>
        )}

        {resetMessage && (
          <p role="status" className="text-sm text-[#2fd37a]">
            {resetMessage}
          </p>
        )}
      </section>
    </div>
  );
}
