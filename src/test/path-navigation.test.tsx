import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";
import { resetMockLearningPath, unlockAllMockStages } from "@/services/learningPath";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function createTestRouter(initialPath = "/path") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  resetMockLearningPath();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Learning Path router navigation", () => {
  it("navigates to /path/stage/A1-1 and renders stage syllabus when clicking stage tile 01", async () => {
    const router = createTestRouter("/path");
    await router.load();
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(screen.queryByText("Everyday Needs")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("link", { name: /Everyday Needs/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/path/stage/A1-1");
    });
    expect(await screen.findByText("Stage Test Pass Rule")).toBeInTheDocument();
  });

  it("navigates to /path/unit/<id> and renders the unit player when clicking Continue", async () => {
    const router = createTestRouter("/path");
    await router.load();
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(screen.queryByRole("link", { name: /^Continue$/i })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("link", { name: /^Continue$/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/path\/unit\/a1-1-/);
    });
    expect(await screen.findByRole("link", { name: /Stage/i })).toBeInTheDocument();
  });

  it("navigates to /placement and renders placement runner when clicking Start placement test", async () => {
    const router = createTestRouter("/path");
    await router.load();
    render(<RouterProvider router={router} />);

    await waitFor(() =>
      expect(screen.queryByRole("link", { name: /Start placement test/i })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("link", { name: /Start placement test/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/placement");
    });
    expect(await screen.findByText("Per-skill level check")).toBeInTheDocument();
  });

  it("navigates to unlocked stage tiles (e.g. stage 02) and shows lock notice on locked tiles", async () => {
    const router = createTestRouter("/path");
    await router.load();
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(screen.queryByText("Me and My Family")).toBeInTheDocument());

    // Locked tile 02 shows inline status notice
    fireEvent.click(screen.getByRole("button", { name: /Me and My Family/i }));
    expect(await screen.findByText(/Stage 02 \(Me and My Family\) is locked/i)).toBeInTheDocument();

    // Unlock all stages and verify tile 02 navigates to /path/stage/A1-2
    cleanup();
    unlockAllMockStages();
    const unlockedRouter = createTestRouter("/path");
    await unlockedRouter.load();
    render(<RouterProvider router={unlockedRouter} />);

    await waitFor(() => expect(screen.queryByText("Me and My Family")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("link", { name: /Me and My Family/i }));

    await waitFor(() => {
      expect(unlockedRouter.state.location.pathname).toBe("/path/stage/A1-2");
    });
    expect(await screen.findByText("Stage Test Pass Rule")).toBeInTheDocument();
  });
});
