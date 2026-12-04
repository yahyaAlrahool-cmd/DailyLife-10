import { Button } from "@/components/ui/button";
import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  BookOpen,
  ChevronDown,
  Compass,
  FileText,
  Layers,
  Menu,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Search,
  Settings,
  Sun,
  TrendingUp,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { usePrefs } from "@/lib/app";

function isPathNavigationEnabled(): boolean {
  return (
    import.meta.env.DEV === true || import.meta.env["VITE_ENABLE_LEARNING_PATH_MOCK"] === "true"
  );
}

const SIDEBAR_STORAGE_KEY = "dh-sidebar-collapsed";

type NavItem = {
  to: string;
  label: string;
  icon: typeof Compass;
};

const PRIMARY_NAV: readonly NavItem[] = [
  { to: "/path", label: "Path", icon: Compass },
  { to: "/review", label: "Review", icon: RotateCw },
  { to: "/words", label: "Words", icon: BookOpen },
  { to: "/dictionary", label: "Dictionary", icon: Search },
  { to: "/progress", label: "Progress", icon: TrendingUp },
];

const MORE_NAV: readonly NavItem[] = [
  { to: "/learn", label: "Simple mode", icon: Compass },
  { to: "/tutor", label: "Tutor", icon: MessageSquare },
  { to: "/phrases", label: "Phrases", icon: Layers },
  { to: "/notes", label: "Notes", icon: FileText },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/today", label: "Today", icon: Sun },
];

export function Icon({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  const homeTarget = isPathNavigationEnabled() ? "/path" : "/";
  return (
    <Link
      to={homeTarget}
      aria-label="Daily Hour home"
      className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
    >
      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-glow">
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      </div>
      {!compact && (
        <span className="font-display text-lg font-semibold">
          Daily<span className="text-brand-text">Hour</span>
        </span>
      )}
    </Link>
  );
}

function ThemeButton({ compact = false }: { compact?: boolean }) {
  const { prefs, set } = usePrefs();
  const label = prefs.dark ? "Light mode" : "Dark mode";
  return (
    <Button
      variant="unstyled"
      size="content"
      onClick={() => set({ dark: !prefs.dark })}
      aria-label={prefs.dark ? "Switch to light mode" : "Switch to dark mode"}
      title={compact ? label : undefined}
      className={`btn btn-ghost min-h-11 text-sm text-muted-foreground ${
        compact ? "w-full justify-center px-0" : "w-full justify-start px-3"
      }`}
    >
      <Icon
        d={
          prefs.dark
            ? "M12 4V2M12 22v-2M4 12H2M22 12h-2M12 7a5 5 0 100 10 5 5 0 000-10z"
            : "M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"
        }
      />
      {!compact && <span className="whitespace-nowrap">{label}</span>}
    </Button>
  );
}

function readInitialCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSheetOpen, setDesktopSheetOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState<boolean>(() =>
    MORE_NAV.some((item) => pathname.startsWith(item.to)),
  );

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
        } catch {
          // ignore localStorage write errors
        }
      }
      return next;
    });
  }

  const pathEnabled = isPathNavigationEnabled();
  const primaryNav = pathEnabled ? PRIMARY_NAV : PRIMARY_NAV.filter((item) => item.to !== "/path");
  const mobileMain = primaryNav.slice(0, 4); // Path (if enabled), Review, Words, Dictionary(, Progress)
  const mobileMore = [...primaryNav.slice(4), ...MORE_NAV]; // Progress (when Path enabled), Phrases, Notes, Settings, Today

  return (
    <div
      className={`min-h-screen bg-background text-foreground ${
        collapsed ? "lg:grid lg:grid-cols-[72px_1fr]" : "lg:grid lg:grid-cols-[232px_1fr]"
      }`}
    >
      {/* Desktop collapsible sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen flex-col overflow-y-auto border-r bg-surface/60 lg:flex ${
          collapsed ? "items-center px-2 py-4" : "p-4"
        }`}
      >
        <div
          className={`flex w-full items-center ${
            collapsed ? "flex-col gap-3" : "justify-between px-2 py-1"
          }`}
        >
          <Logo compact={collapsed} />
          <Button
            variant="unstyled"
            size="content"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="btn btn-ghost size-9 shrink-0 p-0 text-muted-foreground"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <nav className="mt-7 flex w-full flex-col gap-1" aria-label="Primary">
          {primaryNav.map((item) => {
            const NavIcon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                className={`flex min-h-11 items-center rounded-md text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground data-[status=active]:bg-elevated data-[status=active]:text-foreground data-[status=active]:shadow-soft [&[data-status=active]_svg]:text-brand-text ${
                  collapsed ? "justify-center px-0" : "gap-3 px-3 whitespace-nowrap"
                }`}
              >
                <NavIcon className="size-5 shrink-0" aria-hidden="true" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}

          {collapsed ? (
            <Sheet open={desktopSheetOpen} onOpenChange={setDesktopSheetOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="unstyled"
                  size="content"
                  aria-label="More destinations"
                  title="More"
                  className="flex min-h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground"
                >
                  <MoreHorizontal className="size-5 shrink-0" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" aria-describedby={undefined} className="w-72">
                <SheetTitle>More</SheetTitle>
                <nav aria-label="More destinations" className="mt-4 flex flex-col gap-1">
                  {MORE_NAV.map((item) => {
                    const NavIcon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setDesktopSheetOpen(false)}
                        className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-surface hover:text-foreground data-[status=active]:bg-surface data-[status=active]:text-foreground"
                      >
                        <NavIcon className="size-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </SheetContent>
            </Sheet>
          ) : (
            <div className="pt-1">
              <Button
                variant="unstyled"
                size="content"
                onClick={() => setDesktopMoreOpen((v) => !v)}
                aria-expanded={desktopMoreOpen}
                aria-controls="desktop-more-nav"
                className="flex min-h-11 w-full items-center justify-between rounded-md px-3 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground"
              >
                <span className="flex items-center gap-3">
                  <Menu className="size-5 shrink-0" aria-hidden="true" />
                  <span>More</span>
                </span>
                <ChevronDown
                  className={`size-4 shrink-0 transition-transform duration-150 ${
                    desktopMoreOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </Button>
              {desktopMoreOpen && (
                <div id="desktop-more-nav" className="mt-1 flex flex-col gap-1 pl-3">
                  {MORE_NAV.map((item) => {
                    const NavIcon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground data-[status=active]:bg-elevated data-[status=active]:text-foreground [&[data-status=active]_svg]:text-brand-text"
                      >
                        <NavIcon className="size-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        <div className="mt-auto w-full pt-4">
          <ThemeButton compact={collapsed} />
        </div>
      </aside>

      {/* Mobile header */}
      <header className="glass sticky top-0 z-30 flex min-h-14 items-center justify-between border-b px-4 lg:hidden">
        <Logo />
      </header>

      {/* Main viewport */}
      <main className="min-w-0 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-8">
        <div className="mx-auto max-w-6xl animate-rise">{children}</div>
      </main>

      {/* Mobile bottom bar: Path, Review, Words, Dictionary, More */}
      <nav
        className="glass fixed inset-x-0 bottom-0 z-30 border-t lg:hidden"
        aria-label="Primary mobile"
      >
        <div className="mobile-nav-grid grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
          {mobileMain.map((item) => {
            const NavIcon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground data-[status=active]:text-foreground [&[data-status=active]_svg]:text-primary"
              >
                <NavIcon className="size-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="unstyled"
                size="content"
                aria-label="More navigation"
                className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground"
              >
                <MoreHorizontal className="size-5 shrink-0" aria-hidden="true" />
                <span>More</span>
              </Button>
            </SheetTrigger>
            <SheetContent
              side="bottom"
              aria-describedby={undefined}
              className="max-h-[85dvh] overflow-y-auto rounded-t-lg pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            >
              <SheetTitle>More in Daily Hour</SheetTitle>
              <nav aria-label="More destinations" className="mt-4 grid grid-cols-2 gap-2">
                {mobileMore.map((item) => {
                  const NavIcon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-12 items-center gap-3 rounded-md px-3 text-sm font-semibold hover:bg-surface data-[status=active]:bg-surface"
                    >
                      <NavIcon className="size-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="mt-4 border-t pt-3">
                <ThemeButton />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </div>
  );
}
