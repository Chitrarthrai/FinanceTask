import { signedOutOnPurpose, useSession } from "@financetask/api";
import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { BudgetDraftProvider } from "./lib/budgetDraft";
import { demo } from "./lib/api";
import { leaveForAccount, loginPath } from "./lib/leaving";
import { storedUser } from "./lib/lastCopy";
import { TaskEditsProvider } from "./lib/taskEdits";
import { UndoProvider } from "./lib/undo";
import { useOnline } from "./lib/useOnline";
import { KeptProvider } from "./lib/kept";
import { RowDraftsProvider } from "./lib/rowDrafts";
import { Home } from "./routes/Home";
import { Login } from "./routes/Login";
import { Landing } from "./routes/Landing";
import { Privacy, Terms } from "./routes/Legal";
import { NotFound } from "./routes/NotFound";
import { Setup } from "./routes/Setup";
import { ResetPassword } from "./routes/ResetPassword";
import { Settings } from "./routes/Settings";
import { Analytics } from "./routes/Analytics";
import { Reports } from "./routes/Reports";
import { Repeats } from "./routes/Repeats";
import { Review } from "./routes/Review";
import { Categories } from "./routes/Categories";
import { Notes } from "./routes/Notes";
import { Tasks } from "./routes/Tasks";
import { Transactions } from "./routes/Transactions";
import { PAGES } from "./ui/pages";
import { LoadingRows } from "./ui/States";

const BEHIND_SIGN_IN = ["/setup", "/reset-password", ...PAGES.map((p) => p.to).filter((to) => to !== "/")];
/** Signing in leads back to the page that was asked for. */
const from = (state: unknown) => { const f = (state as { from?: unknown } | null)?.from; return typeof f === "string" && f.startsWith("/") ? f : "/"; };

export function App() {
  const session = useSession();
  // A sign-in that can't be renewed without internet is still a sign-in: show the app, which offers the copy it kept.
  const opened = useRef(false);
  const been = useRef(false);
  const { pathname, search, hash, state } = useLocation();
  const waiting = !useOnline() || session.status === "signedOut";
  // Once open it stays open while the sign-in is renewed, or edits made offline would be lost.
  const kept = session.status !== "signedIn" && (waiting || opened.current) && storedUser() !== null;
  opened.current = kept;
  useEffect(() => { if (session.status === "signedIn") { leaveForAccount(false); been.current = true; } }, [session.status]);
  if (session.status === "loading" && !kept) return <LoadingRows what="FinanceTask" className="mx-auto max-w-[760px] p-6" />;
  if (session.status === "signedOut" && !kept) {
    const ended = been.current && !signedOutOnPurpose();
    // A link from an email that no longer works comes back with the reason after the #.
    if (/(^#|&)error(_code)?=/.test(hash)) return <Navigate to={`/login?link=${pathname === "/reset-password" ? "reset" : "confirm"}`} replace />;
    const known = BEHIND_SIGN_IN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
    const login = <Navigate to={loginPath()} replace state={{ ended, from: been.current && !ended ? undefined : pathname + search }} />;
    return (
      <Routes>
        <Route path="/" element={ended ? login : <Landing />} />
        <Route path="/login" element={<Login demo={demo} />} />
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
    </UndoProvider>
    </TaskEditsProvider>
    </KeptProvider>
    </RowDraftsProvider>
    </BudgetDraftProvider>
  );
}
