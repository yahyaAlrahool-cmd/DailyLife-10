import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

function PlacementPathEmblem() {
  return (
    <svg viewBox="0 0 64 64" className="size-12 shrink-0" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="12"
        className="fill-background stroke-border"
        strokeWidth="1.5"
      />
      <path
        d="M16 44L26 32L36 36L48 20"
        className="stroke-primary"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="44" r="3" className="fill-muted-foreground" />
      <circle cx="26" cy="32" r="3" className="fill-primary" />
      <circle cx="36" cy="36" r="3" className="fill-primary" />
      <circle cx="48" cy="20" r="4" className="fill-primary-glow" />
    </svg>
  );
}

export function PlacementInviteBanner() {
  return (
    <section
      aria-label="Placement test invitation"
      className="surface-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6"
    >
      <div className="flex min-w-0 items-center gap-4">
        <PlacementPathEmblem />
        <div className="min-w-0 space-y-1">
          <h2 className="text-lg font-semibold text-balance sm:text-xl">
            Take the placement test to find out where to start
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            Short adaptive check across reading, listening, grammar, vocabulary, writing, and
            speaking.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center">
        <Link to="/placement" className="btn btn-primary min-h-11 px-5 text-sm whitespace-nowrap">
          Start placement test
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
