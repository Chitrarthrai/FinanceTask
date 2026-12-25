import { useSession } from "@financetask/api";
import { Navigate, Route, Routes } from "react-router-dom";
import { BudgetDraftProvider } from "./lib/budgetDraft";
import { demo } from "./lib/api";
import { RowDraftsProvider } from "./lib/rowDrafts";
import { Home } from "./routes/Home";
import { Login } from "./routes/Login";
import { ResetPassword } from "./routes/ResetPassword";
import { Settings } from "./routes/Settings";
import { Transactions } from "./routes/Transactions";
import { LoadingRows } from "./ui/States";

export function App() {
  const session = useSession();
  if (session.status === "loading") return <LoadingRows what="FinanceTask" className="mx-auto max-w-[760px] p-6" />;
  if (session.status === "signedOut") {
    return (
      <Routes>
        <Route path="/login" element={<Login demo={demo} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <BudgetDraftProvider>
    <RowDraftsProvider>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/transactions" element={<Transactions />} />
      <Route path="/settings/:section?" element={<Settings />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </RowDraftsProvider>
    </BudgetDraftProvider>
  );
}
