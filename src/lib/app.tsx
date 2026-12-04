import { Button } from "@/components/ui/button";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/lib/auth";
import { isDevAuthBypassEnabled } from "@/lib/dev-auth";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

type Prefs = {
  dark: boolean;
  cycles: number;
  showTimer: boolean;
  timerSound: boolean;
  name: string;
};

type AccountPrefsSnapshot = {
  profile: { display_name?: string | null };
  settings: { theme: string; daily_cycles: number };
};

const defaults: Prefs = { dark: true, cycles: 1, showTimer: false, timerSound: true, name: "" };

const Ctx = createContext<{ prefs: Prefs; set: (p: Partial<Prefs>) => void }>({
  prefs: defaults,
  set: () => {},
});

/** Account preferences remain in Cloud; only theme is cached for first paint. */
export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const syncEnabled = Boolean(user) && !isDevAuthBypassEnabled();

  const account = useQuery<AccountPrefsSnapshot | null>({
    queryKey: ["account", user?.id ?? ""],
    queryFn: async (ctx) => {
      if (!user) return null;
      const { accountOptions } = await import("@/services/queries");
      const opts = accountOptions(user.id);
      if (typeof opts.queryFn === "function") {
        return (await opts.queryFn(ctx as never)) as AccountPrefsSnapshot;
      }
      return null;
    },
    enabled: syncEnabled,
  });

  const [local, setLocal] = useState(defaults);

  const mutation = useMutation({
    mutationFn: async (p: Partial<Prefs>) => {
      if (!user) return;
      const patch: { theme?: string; daily_cycles?: number } = {};
      if (p.dark !== undefined) patch.theme = p.dark ? "dark" : "light";
      if (p.cycles !== undefined) patch.daily_cycles = p.cycles;
      if (Object.keys(patch).length) {
        const { updateSettings } = await import("@/services/account");
        await updateSettings(user.id, patch);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["account"] });
    },
    onError: () => toast.error("Your preferences weren’t saved. Please try again."),
  });

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("dh-prefs") || "{}") as { dark?: boolean };
      setLocal({ ...defaults, dark: stored.dark !== false });
    } catch {
      /* Ignore malformed localStorage prefs and keep defaults. */
    }
  }, []);

  const saved = account.data;
  const prefs: Prefs = useMemo(
    () => ({
      ...local,
      ...(saved
        ? {
            name: saved.profile.display_name ?? "",
            dark: saved.settings.theme === "dark",
            cycles: saved.settings.daily_cycles,
          }
        : {}),
    }),
    [local, saved],
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", prefs.dark);
    localStorage.setItem("dh-prefs", JSON.stringify({ dark: prefs.dark }));
  }, [prefs.dark]);

  const set = useCallback(
    (p: Partial<Prefs>) => {
      if (!user) {
        setLocal((cur) => ({ ...cur, ...p }));
        return;
      }
      if (p.name !== undefined) {
        qc.setQueryData<AccountPrefsSnapshot | undefined>(["account", user.id], (old) =>
          old ? { ...old, profile: { ...old.profile, display_name: p.name ?? null } } : old,
        );
      }
      if (p.showTimer !== undefined || p.timerSound !== undefined || isDevAuthBypassEnabled()) {
        setLocal((cur) => ({ ...cur, ...p }));
      }
      if ((p.dark !== undefined || p.cycles !== undefined) && !isDevAuthBypassEnabled()) {
        mutation.mutate(p);
      }
    },
    [user, qc, mutation],
  );

  const contextValue = useMemo(() => ({ prefs, set }), [prefs, set]);

  return <Ctx.Provider value={contextValue}>{children}</Ctx.Provider>;
}

export const usePrefs = () => useContext(Ctx);

/** Speak English text aloud with the browser's built-in voice. */
export function speak(text: string, rate = 0.9) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

export function PageHeader({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 grid grid-cols-1 items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-semibold md:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-xl text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Bar({ value, className = "" }: { value: number; className?: string }) {
  const ratio = Math.min(1, Math.max(0, value));
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-border ${className}`}>
      <div
        className="h-2 w-full origin-left rounded-full bg-primary transition-transform duration-500"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}

export function Ring({
  value,
  size = 112,
  children,
}: {
  value: number;
  size?: number;
  children?: ReactNode;
}) {
  const c = 2 * Math.PI * 42;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r="42" className="fill-none stroke-border" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r="42"
          className="fill-none stroke-primary transition-[stroke-dashoffset] duration-700"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Chip({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "soft" | "solid";
}) {
  const t =
    tone === "solid"
      ? "bg-primary text-primary-foreground"
      : tone === "soft"
        ? "bg-primary-soft text-brand-text"
        : "border text-muted-foreground";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${t}`}
    >
      {children}
    </span>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly T[];
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="inline-flex flex-wrap rounded-md border bg-surface p-1"
    >
      {items.map((i) => (
        <Button
          variant="unstyled"
          size="content"
          key={i}
          aria-pressed={value === i}
          onClick={() => onChange(i)}
          className={`min-h-11 rounded-sm px-3.5 text-sm font-semibold transition ${
            value === i
              ? "bg-elevated text-foreground shadow-soft"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {i}
        </Button>
      ))}
    </div>
  );
}

/** Small hover/press translation reveal. Arabic hidden until requested. */
export function QuickTranslate({ ar }: { ar: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Button
      variant="unstyled"
      size="content"
      aria-label="Quick translate"
      aria-pressed={open}
      onClick={() => setOpen((o) => !o)}
      className="btn btn-ghost min-h-11 max-w-full px-3 text-sm"
    >
      {open ? (
        <span dir="rtl" className="font-semibold text-brand-text">
          {ar}
        </span>
      ) : (
        "Quick translate"
      )}
    </Button>
  );
}
