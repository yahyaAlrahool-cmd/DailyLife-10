import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PathDashboard } from "@/components/path/PathDashboard";
import {
  completeStageUnit,
  resetMockLearningPath,
  savePlacementAttempt,
  setActiveStage,
} from "@/services/learningPath";
import type { PlacementAttempt } from "@/services/learningPath.schemas";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    onClick,
  }: {
    to: string;
    children: ReactNode;
    className?: string;
    onClick?: () => void;
  }) => (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  ),
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function renderPathDashboard() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <PathDashboard />
    </QueryClientProvider>,
  );
}

function makePlacementAttempt(startStage: "A1-1" | "A2-1"): PlacementAttempt {
  const now = new Date().toISOString();
  return {
    id: "attempt-1",
    completedAt: now,
    overallStartStage: startStage,
    reinforcementSkill: "listening",
    advisoryNotes: ["Advisory writing and speaking notes"],
    skillProfile: {
      reading: { band: "A2", scorePct: 80, confidence: 0.8, advisoryOnly: false, updatedAt: now },
      listening: {
        band: "A1",
        scorePct: 60,
        confidence: 0.75,
        advisoryOnly: false,
        updatedAt: now,
      },
      grammar: { band: "A2", scorePct: 85, confidence: 0.82, advisoryOnly: false, updatedAt: now },
      vocabulary: {
        band: "A2",
        scorePct: 75,
        confidence: 0.78,
        advisoryOnly: false,
        updatedAt: now,
      },
      speaking: { band: "A1", scorePct: 65, confidence: 0.5, advisoryOnly: true, updatedAt: now },
      writing: { band: "A1", scorePct: 70, confidence: 0.5, advisoryOnly: true, updatedAt: now },
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  resetMockLearningPath();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PathDashboard UI", () => {
  it("shows placement invite before placement, Continue strip, and A1-B2 tabs with locked states", async () => {
    renderPathDashboard();

    expect(
      await screen.findByText("Take the placement test to find out where to start"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start placement test" })).toHaveAttribute(
      "href",
      "/placement",
    );

    // Continue strip with one primary action (first core unit, not FSRS Review for a new learner)
    const continueSection = screen.getByRole("region", { name: "Continue learning" });
    expect(continueSection).toHaveTextContent(/min/);
    expect(continueSection).toHaveTextContent("Continue");
    expect(continueSection).not.toHaveTextContent(/FSRS Review/);

    // Budget bar with completion forecast
    expect(screen.getByText(/Stage completes in/)).toBeInTheDocument();

    // A1 is selected by default; B1/B2 are locked tabs
    expect(screen.getByRole("tab", { name: "Level A1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Level B1 (Locked)" })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    // A1-1 is current first-touch ("Get started"), A1-2 is locked with reason
    expect(screen.getByText("Get started")).toBeInTheDocument();
    expect(screen.getByText("Everyday Needs")).toBeInTheDocument();
    expect(screen.getByText("Pass stage 01 first")).toBeInTheDocument();

    // Clicking B1 tab switches visible panel and shows locked status
    fireEvent.click(screen.getByRole("tab", { name: "Level B1 (Locked)" }));
    expect(screen.getByRole("tab", { name: "Level B1 (Locked)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Present Perfect vs Past Simple")).toBeInTheDocument();
  });

  it("replaces placement card with compact skill profile and shows completed, in_progress, available, and locked states", async () => {
    savePlacementAttempt(makePlacementAttempt("A2-1"));
    completeStageUnit("a1-1-t1-reading", 5, 90);
    completeStageUnit("a1-1-t2-listening", 5, 85);
    completeStageUnit("a1-1-t3-grammar-vocab", 5, 88);
    completeStageUnit("a1-1-t4-writing", 5, 82);
    completeStageUnit("a1-1-t5-speaking", 5, 85);

    renderPathDashboard();

    expect(
      screen.queryByText("Take the placement test to find out where to start"),
    ).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Skill profile summary")).toBeInTheDocument();
    expect(screen.getByText(/Start at A2-1/)).toBeInTheDocument();

    // Placed at A2-1 -> A2 tab selected by default; A2-1 is in_progress ("Get started") and A2-2 is locked
    expect(screen.getByRole("tab", { name: "Level A2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Past Simple (regular)")).toBeInTheDocument();
    expect(screen.getByText("Get started")).toBeInTheDocument();
    expect(screen.getByText("Pass stage 01 first")).toBeInTheDocument();

    // Switch back to A1 tab -> A1-1 shows completed with pass %
    fireEvent.click(screen.getByRole("tab", { name: "Level A1" }));
    expect(screen.getByText("86% passed")).toBeInTheDocument();

    // If active stage returns to A1-1 while A2-1 is unlocked, A2-1 becomes "available"
    setActiveStage("A1-1");
    cleanup();
    renderPathDashboard();
    fireEvent.click(await screen.findByRole("tab", { name: "Level A2" }));
    expect(screen.getByText("Available")).toBeInTheDocument();
  });

  it("exposes DEV-ONLY mock controls on /path for reset, unlock all, complete unit, and minutes override", async () => {
    renderPathDashboard();

    expect(await screen.findByLabelText("DEV ONLY mock controls")).toBeInTheDocument();

    // Complete current unit
    fireEvent.click(screen.getByRole("button", { name: "Complete current unit" }));
    expect(await screen.findByText(/1 units done/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Continue learning" })).toHaveTextContent(/FSRS Review/);

    // Unlock all stages
    fireEvent.click(screen.getByRole("button", { name: "Unlock all stages" }));
    expect(await screen.findByRole("tab", { name: "Level B2" })).toBeInTheDocument();

    // Daily minutes override
    const input = screen.getByLabelText("Daily minutes override");
    fireEvent.change(input, { target: { value: "180" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("180 min/day")).toBeInTheDocument();

    // Reset mock progress clears dh-learning-path-mock-v1 progress
    fireEvent.click(screen.getByRole("button", { name: "Reset mock progress" }));
    expect(await screen.findByText(/0 units done/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Level B2 (Locked)" })).toBeInTheDocument();
  });
});

