import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { AuthProvider } from "@/features/auth/auth-provider";
import { ProtectedLayout } from "@/layouts/app-layout";
import ErrorPage from "@/pages/error-page";
const page = (name: string) => async () => ({
  Component: (await pages[name]()).default,
});
const pages: Record<string, () => Promise<{ default: React.ComponentType }>> = {
  projects: () => import("@/pages/projects-page"),
  auth: () => import("@/pages/auth-page"),
  configurator: () => import("@/pages/configurator-page"),
  pallet: () => import("@/pages/pallet-page"),
  systemConfigurator: () => import("@/pages/system-configurator-page"),
  analysis: () => import("@/pages/analysis-page"),
  users: () => import("@/pages/users-page"),
  settings: () => import("@/pages/settings-page"),
  help: () => import("@/pages/help-page"),
  chat: () => import("@/pages/chat-page"),
  connections: () => import("@/pages/connections-page"),
  geoview: () => import("@/pages/geoview-page"),
  jobs: () => import("@/features/jobs/list/jobs-page"),
  job: () => import("@/features/jobs/page/job-page"),
  inbox: () => import("@/features/jobs/inbox/inbox-page"),
  activity: () => import("@/features/activity/activity-page"),
  accounts: () => import("@/features/accounts/accounts-page"),
  scan: () => import("@/features/client-area/scan-page"),
  clientArea: () => import("@/features/client-area/layout/client-layout"),
  myHome: () => import("@/features/client-area/home/home-page"),
  myProjects: () => import("@/features/client-area/projects/projects-page"),
  myProject: () => import("@/features/client-area/projects/project-page"),
  myDocuments: () => import("@/features/client-area/documents/documents-page"),
  myVideos: () => import("@/features/client-area/videos/videos-page"),
  myModels: () => import("@/features/client-area/models/models-page"),
  myHistory: () => import("@/features/client-area/history/history-page"),
  myIssues: () => import("@/features/client-area/issues/issues-page"),
  myOrders: () => import("@/features/client-area/orders/orders-page"),
  myTeam: () => import("@/features/client-area/team/team-page"),
  welcome: () => import("@/features/welcome/welcome-page"),
  forgotten: () => import("@/features/welcome/forgotten-page"),
  myAccount: () => import("@/features/client-area/account/account-page"),
  clientPortal: () => import("@/pages/client-portal-page"),
  soon: () => import("@/pages/coming-soon-page"),
  solution: () => import("@/features/catalog/solution-layout"),
  solutionBrowse: () => import("@/features/catalog/browse-page"),
  solutionProduct: () => import("@/features/catalog/product-page"),
  solutionManage: () => import("@/features/catalog/manage-page"),
  solutionEditor: () => import("@/features/catalog/editor-page"),
  solutionSpecs: () => import("@/features/catalog/specs-page"),
  wizardLite: () => import("@/pages/wizard-lite-page"),
  notFound: () => import("@/pages/not-found-page"),
};
/** Shown while the first page downloads: the same as in index.html, so a slow line never shows a blank screen. */
const Loading = () => (
  <div className="boot" role="status">
    <i />
    <p>Loading CPG Studio…</p>
  </div>
);
export const router = createBrowserRouter([
  // Warehouse Wizard Lite stands outside the sign-in: it keeps the study in the browser or in an encrypted link.
  { path: "/wizard-lite", lazy: page("wizardLite"), errorElement: <ErrorPage />, HydrateFallback: Loading },
  { path: "/welcome", lazy: page("welcome"), errorElement: <ErrorPage />, HydrateFallback: Loading },
  { path: "/forgotten", lazy: page("forgotten"), errorElement: <ErrorPage />, HydrateFallback: Loading },
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    errorElement: <ErrorPage />,
    HydrateFallback: Loading,
    children: [
      { path: "/login", lazy: page("auth") },
      { path: "/setup", lazy: page("auth") },
      { path: "/q/:code", lazy: page("scan") },
      {
        element: <ProtectedLayout />,
        errorElement: <ErrorPage />,
        children: [
          {
            index: true,
            element: (
              <Navigate
                to={
                  window.location.hash === "#pallet"
                    ? "/pallet-calculator"
                    : "/workspaces"
                }
                replace
              />
            ),
          },
          { path: "/configurator", lazy: page("configurator") },
          {
            path: "/workspaces/:workspaceId/configurator",
            lazy: page("configurator"),
          },
          { path: "/data-analysis", lazy: page("analysis") },
          {
            path: "/workspaces/:workspaceId/data-analysis",
            lazy: page("analysis"),
          },
          { path: "/chat", lazy: page("chat") },
          { path: "/geoview", lazy: page("geoview") },
          { path: "/projects", lazy: page("jobs") },
          { path: "/projects/:jobId", lazy: page("job") },
          { path: "/inbox", lazy: page("inbox") },
          { path: "/accounts", lazy: page("accounts") },
          { path: "/activity", lazy: page("activity") },
          {
            path: "/my",
            lazy: page("clientArea"),
            children: [
              { index: true, lazy: page("myHome") },
              { path: "projects", lazy: page("myProjects") },
              { path: "projects/:jobId", lazy: page("myProject") },
              { path: "documents", lazy: page("myDocuments") },
              { path: "videos", lazy: page("myVideos") },
              { path: "models", lazy: page("myModels") },
              { path: "history", lazy: page("myHistory") },
              { path: "issues", lazy: page("myIssues") },
              { path: "orders", lazy: page("myOrders") },
              { path: "team", lazy: page("myTeam") },
              { path: "account", lazy: page("myAccount") },
              { path: "*", element: <Navigate to="/my" replace /> },
            ],
          },
          { path: "/client-portal", lazy: page("clientPortal") },
          {
            path: "/solution-browser",
            lazy: page("solution"),
            children: [
              { index: true, lazy: page("solutionBrowse") },
              // Find a solution is part of Browse now: the operation is a filter of the shop.
              { path: "find", element: <Navigate to="/solution-browser" replace /> },
              { path: "p/:slug", lazy: page("solutionProduct") },
              { path: "manage", lazy: page("solutionManage") },
              { path: "manage/new", lazy: page("solutionEditor") },
              { path: "manage/specs", lazy: page("solutionSpecs") },
              { path: "manage/p/:slug", lazy: page("solutionEditor") },
            ],
          },
          { path: "/budget-hub", lazy: page("soon") },
          { path: "/innovation-lab", lazy: page("soon") },
          { path: "/truck-loader", lazy: page("soon") },
          { path: "/engineering-calculator", lazy: page("soon") },
          { path: "/pallet-calculator", lazy: page("pallet") },
          { path: "/system-configurator", lazy: page("systemConfigurator") },
          {
            path: "/workspaces/:workspaceId/system-configurator",
            lazy: page("systemConfigurator"),
          },
          {
            path: "/workspaces/:workspaceId/pallet-calculator",
            lazy: page("pallet"),
          },
          {
            path: "/documents",
            element: <Navigate to="/workspaces" replace />,
          },
          { path: "/users", lazy: page("users") },
          { path: "/admin/connections", lazy: page("connections") },
          { path: "/workspaces", lazy: page("projects") },
          { path: "/profile", lazy: page("settings") },
          { path: "/settings", lazy: page("settings") },
          { path: "/help", lazy: page("help") },
          { path: "*", lazy: page("notFound") },
        ],
      },
    ],
  },
]);
