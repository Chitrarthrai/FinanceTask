import { useSession } from "@financetask/api";
import { Navigate, Route, Routes } from "react-router-dom";
import { demo } from "./lib/api";
import { Dashboard } from "./routes/Dashboard";
import { Login } from "./routes/Login";

export function App() {
  const session = useSession();
  if (session.status === "loading") return <p className="p-s5">Loading…</p>;
  const signedIn = session.status === "signedIn";
  return (
    <Routes>
      <Route path="/login" element={signedIn ? <Navigate to="/" replace /> : <Login demo={demo} />} />
      <Route path="/" element={signedIn ? <Dashboard /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
