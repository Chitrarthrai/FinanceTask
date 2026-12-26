import { useSession } from "@financetask/api";
import { useEffect, useRef } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BudgetDraftProvider } from "./lib/budgetDraft";
import { demo } from "./lib/api";
import { leaveForAccount, loginPath } from "./lib/leaving";
import { storedUser } from "./lib/lastCopy";
import { TaskEditsProvider } from "./lib/taskEdits";
import { UndoProvider } from "./lib/undo";
import { useOnline } from "./lib/useOnline";
import { RowDraftsProvider } from "./lib/rowDrafts";
import { Home } from "./routes/Home";
import { Login } from "./routes/Login";
import { ResetPassword } from "./routes/ResetPassword";
import { Settings } from "./routes/Settings";
import { Analytics } from "./routes/Analytics";
import { Reports } from "./routes/Reports";
import { Repeats } from "./routes/Repeats";
import { Review } from "./routes/Review";
import { Categories } from "./routes/Categories";
import { Tasks } from "./routes/Tasks";
import { Transactions } from "./routes/Transactions";
import { LoadingRows } from "./ui/States";

export function App() {
  const session = useSession();
  // A sign-in that can't be renewed without internet is still a sign-in: show the app, which offers the copy it kept.
  const opened = useRef(false);
  const waiting = !useOnline() || session.status === "signedOut";
  // Once open it stays open while the sign-in is renewed, or edits made offline would be lost.
  const kept = session.status !== "signedIn" && (waiting || opened.current) && storedUser() !== null;
  opened.current = kept;
  useEffect(() => { if (session.status === "signedIn") leaveForAccount(false); }, [session.status]);
  if (session.status === "loading" && !kept) return <LoadingRows what="FinanceTask" className="mx-auto max-w-[760px] p-6" />;
  if (session.status === "signedOut" && !kept) {
    return (
      <Routes>
        <Route path="/login" element={<Login demo={demo} />} />
        <Route path="*" element={<Navigate to={loginPath()} replace />} />
      </Routes>
    );
  }
  return (
    <BudgetDraftProvider>
    <RowDraftsProvider>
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
      <Route path="/settings/:section?" element={<Settings />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </UndoProvider>
    </TaskEditsProvider>
    </RowDraftsProvider>
    </BudgetDraftProvider>
  );
}
