"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="login-page">
      <form
        className="login-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await fetch("/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                username.trim() ? { username, password } : { password },
              ),
            });
            const j = await r.json();
            if (!r.ok) throw new Error(j.error);
            window.location.assign("/");
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <h1>Sign in</h1>
        <label className="login-label" htmlFor="username">
          Username
          <input
            id="username"
            type="text"
            autoComplete="username"
            placeholder="optional"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="login-label" htmlFor="password">
          Password
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          {busy ? <Loader2 className="spin" size={18} /> : null}Continue
        </button>
        <a className="login-alt" href="/signup">
          Create account
        </a>
      </form>
    </main>
  );
}
