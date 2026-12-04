import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/path")({
  component: PathLayout,
});

function PathLayout() {
  return <Outlet />;
}
