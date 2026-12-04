import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
  rootRouteId,
} from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function createTestRouter(initialPath = "/learn") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

function filterUnexpectedErrors(calls: unknown[][]): unknown[][] {
  return calls.filter((args) => {
    const first = String(args[0] ?? "");
    // React 19 in jsdom warns when RootShell renders <html> inside RTL's container <div>.
    if (first.includes("cannot be a child of") || first.includes("validateDOMNesting")) {
      return false;
    }
    return true;
  });
}

const ALL_APP_ROUTES = [
  "/",
  "/learn",
  "/learn/level",
  "/learn/session/my-first-day-p1",
  "/learn/report/test-1",
  "/words",
  "/words/my/hello",
  "/grammar",
  "/grammar/path",
  "/grammar/rule/1",
  "/grammar/stage/1",
  "/library",
  "/library/my-first-day",
  "/progress",
  "/plan",
  "/settings",
  "/auth",
  "/forgot-password",
  "/reset-password",
  "/dev/review",
  "/path",
  "/path/stage/A1-1",
  "/path/unit/a1-1-listen",
  "/placement",
  "/tutor",
  "/dictionary",
  "/notes",
  "/phrases",
  "/review",
  "/session",
  "/today",
] as const;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Navigation smoke suite", () => {
  it("matches every wired route to a concrete route entry", () => {
    const router = createTestRouter("/");
    for (const path of ALL_APP_ROUTES) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId, `Expected match for ${path}`).not.toBe(rootRouteId);
    }
  });

  it("navigates across all primary SimpleShell links cleanly without console errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const router = createTestRouter("/learn");
    await router.load();

    render(<RouterProvider router={router} />);

    // Landing on /learn
    await waitFor(() => expect(router.state.location.pathname).toBe("/learn"));
    expect(await screen.findByRole("button", { name: /Continue/i })).toBeInTheDocument();

    const navTargets: Array<{ linkName: RegExp; expectedPath: string; marker: RegExp }> = [
      { linkName: /^Words$/i, expectedPath: "/words", marker: /350/i },
      { linkName: /^Grammar$/i, expectedPath: "/grammar", marker: /Grammar/i },
      { linkName: /^Library$/i, expectedPath: "/library", marker: /Library/i },
      { linkName: /^Progress$/i, expectedPath: "/progress", marker: /Progress/i },
      { linkName: /^Plan$/i, expectedPath: "/plan", marker: /Plan|Week/i },
      { linkName: /^Settings$/i, expectedPath: "/settings", marker: /Settings/i },
      { linkName: /^Learn$/i, expectedPath: "/learn", marker: /Continue/i },
    ];

    for (const target of navTargets) {
      const links = screen.getAllByRole("link", { name: target.linkName });
      fireEvent.click(links[0]!);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(target.expectedPath);
      });
      await waitFor(() => {
        expect(screen.getAllByText(target.marker).length).toBeGreaterThan(0);
      });
    }

    expect(filterUnexpectedErrors(errorSpy.mock.calls)).toEqual([]);
  });

  it("renders dynamic Simple routes and 404 fallback cleanly", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    for (const path of [
      "/learn/level",
      "/learn/session/my-first-day-p1",
      "/grammar/path",
      "/grammar/rule/1",
      "/library/my-first-day",
    ]) {
      const router = createTestRouter(path);
      await router.load();
      const { unmount } = render(<RouterProvider router={router} />);
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      unmount();
    }

    cleanup();
    const notFoundRouter = createTestRouter("/does-not-exist-xyz");
    await notFoundRouter.load();
    render(<RouterProvider router={notFoundRouter} />);
    expect(await screen.findByText(/Page not found/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go home|Back to Learn/i })).toBeInTheDocument();

    expect(filterUnexpectedErrors(errorSpy.mock.calls)).toEqual([]);
  });
});
