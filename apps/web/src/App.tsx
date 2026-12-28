import { signedOutOnPurpose, useSession } from "@financetask/api";
import { useEffect, useRef, useLayoutEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { AssistantProvider } from "./lib/assistant";
import { BudgetDraftProvider } from "./lib/budgetDraft";
import { demo } from "./lib/api";
import { leaveForAccount, loginPath } from "./lib/leaving";
import { storedUser } from "./lib/lastCopy";
import { TaskEditsProvider } from "./lib/taskEdits";
import { UndoProvider } from "./lib/undo";
import { accountGone } from "./lib/accountGone";
import { useOnline } from "./lib/useOnline";
import { KeptProvider } from "./lib/kept";
import { loadOthers, loadPage, page } from "./lib/page";
import { stopPush } from "./lib/push";
import { RemindersProvider } from "./lib/reminders";
import { RowDraftsProvider } from "./lib/rowDrafts";
import { Landing } from "./routes/Landing";
import { Login } from "./routes/Login";
import { NotFound } from "./routes/NotFound";
import { PAGES } from "./ui/pages";
import { LoadingRows } from "./ui/States";

const Home = page("/", () => import("./routes/Home").then((m) => m.Home));
const Privacy = page("/privacy", () => import("./routes/Legal").then((m) => m.Privacy));
const Terms = page("/terms", () => import("./routes/Legal").then((m) => m.Terms));
const AccountDeleted = page("/deleted", () => import("./routes/settings/DeleteAccount").then((m) => m.AccountDeleted));
const Setup = page("/setup", () => import("./routes/Setup").then((m) => m.Setup));
const ResetPassword = page("/reset-password", () => import("./routes/ResetPassword").then((m) => m.ResetPassword));
const Settings = page("/settings", () => import("./routes/Settings").then((m) => m.Settings));
const Analytics = page("/analytics", () => import("./routes/Analytics").then((m) => m.Analytics));
const Reports = page("/reports", () => import("./routes/Reports").then((m) => m.Reports));
const Repeats = page("/repeats", () => import("./routes/Repeats").then((m) => m.Repeats));
const Review = page("/review", () => import("./routes/Review").then((m) => m.Review));
const Categories = page("/categories", () => import("./routes/Categories").then((m) => m.Categories));
const Notes = page("/notes", () => import("./routes/Notes").then((m) => m.Notes));
const Tasks = page("/tasks", () => import("./routes/Tasks").then((m) => m.Tasks));
const Transactions = page("/transactions", () => import("./routes/Transactions").then((m) => m.Transactions));
// Alongside the sign-in check, not after it.
if (storedUser()) loadPage(location.pathname);

const BEHIND_SIGN_IN = ["/setup", "/reset-password", ...PAGES.map((p) => p.to).filter((to) => to !== "/")];
/** Signing in leads back to the page that was asked for. */
const from = (state: unknown) => { const f = (state as { from?: unknown } | null)?.from; return typeof f === "string" && f.startsWith("/") ? f : "/"; };

export function App() {
  const session = useSession();
  // A sign-in that can't be renewed without internet is still a sign-in: show the app, which offers the copy it kept.
  const opened = useRef(false);
  const been = useRef(false);
  const how = useNavigationType();
  const { pathname, search, hash, state } = useLocation();
  // A new page starts at its top; Back returns to where it was.
  useLayoutEffect(() => { if (how !== "POP") window.scrollTo(0, 0); }, [pathname]);
  const waiting = !useOnline() || session.status === "signedOut";
  // Once open it stays open while the sign-in is renewed, or edits made offline would be lost.
  const kept = session.status !== "signedIn" && (waiting || opened.current) && storedUser() !== null;
  opened.current = kept;
  useEffect(() => { if (session.status === "signedIn") { leaveForAccount(false); been.current = true; } }, [session.status]);
  useEffect(() => (session.status === "signedIn" ? loadOthers() : undefined), [session.status]);
  const out = session.status === "signedOut" && !kept;
  useEffect(() => { if (out) void stopPush(); }, [out]);
  if (session.status === "loading" && !kept) return <LoadingRows what="FinanceTask" className="mx-auto max-w-[760px] p-6" />;
  if (out) {
    const ended = been.current && !signedOutOnPurpose();
    // A link from an email that no longer works comes back with the reason after the #.
    if (/(^#|&)error(_code)?=/.test(hash)) return <Navigate to={`/login?link=${pathname === "/reset-password" ? "reset" : "confirm"}`} replace />;
    const known = BEHIND_SIGN_IN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
    const login = <Navigate to={loginPath()} replace state={{ ended, from: been.current && !ended ? undefined : pathname + search }} />;
    return (
      <Routes>
        <Route path="/" element={ended ? login : <Landing />} />
        <Route path="/login" element={<Login demo={demo} />} />
        {accountGone() && <Route path="/settings/delete" element={<AccountDeleted />} />}
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={known ? login : <NotFound out />} />
      </Routes>
    );
  }
  return (
    <BudgetDraftProvider>
    <RowDraftsProvider>
    <KeptProvider>
    <TaskEditsProvider>
    <UndoProvider>
    <RemindersProvider>
    <AssistantProvider>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/transactions" element={<Transactions />} />
      <Route path="/repeats" element={<Repeats />} />
      <Route path="/review" element={<Review />} />
      <Route path="/categories" element={<Categories />} />
      <Route path="/analytics" element={<Analytics />} />
      <Route path="/reports" element={<Reports />} />
      <Route path="/tasks" element={<Tasks />} />
      <Route path="/notes" element={<Notes />} />
      <Route path="/settings/:section?" element={<Settings />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/login" element={<Navigate to={from(state)} replace />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    </AssistantProvider>
    </RemindersProvider>
    </UndoProvider>
    </TaskEditsProvider>
    </KeptProvider>
    </RowDraftsProvider>
    </BudgetDraftProvider>
  );
}
