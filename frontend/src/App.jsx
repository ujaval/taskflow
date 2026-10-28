import { useEffect, useState } from "react";
import { api, getToken, setToken } from "./api.js";
import AuthForm from "./components/AuthForm.jsx";
import Board from "./components/Board.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));

  // Restore the session from a saved token.
  useEffect(() => {
    if (!getToken()) return;
    api
      .me()
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);

  function handleAuth({ user, token }) {
    setToken(token);
    setUser(user);
  }

  async function logout() {
    await api.logout().catch(() => {});
    setToken(null);
    setUser(null);
  }

  if (checking) return <div className="center muted">Loading…</div>;
  if (!user) return <AuthForm onAuth={handleAuth} />;
  return <Board user={user} onLogout={logout} />;
}
