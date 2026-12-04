import { forwardRef, useEffect, type ReactNode } from "react";

interface StageRootProps {
  children: ReactNode;
  reduceMotion?: boolean;
  className?: string;
}

export const StageRoot = forwardRef<HTMLDivElement, StageRootProps>(function StageRoot(
  { children, reduceMotion = false, className = "" },
  ref,
) {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncVisibility = () => {
      document.documentElement.toggleAttribute("data-tab-hidden", document.hidden);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      document.documentElement.removeAttribute("data-tab-hidden");
    };
  }, []);

  return (
    <div
      ref={ref}
      data-reduce-motion={reduceMotion ? "true" : "false"}
      style={{ colorScheme: "dark" }}
      className={`dh-simple dh-stage-root fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-[#0f0d0e] text-[#f4f1f0] ${className}`}
    >
      {children}
    </div>
  );
});
