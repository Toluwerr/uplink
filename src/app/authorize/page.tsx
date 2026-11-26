"use client";

// OAuth consent page for the Uplink MCP integration. The AI client's browser
// popup lands here after /api/mcp/authorize validates the request. The user
// picks which bridge namespace to link (their browser's visitor token by
// default), reviews the read-only scopes, and approves or denies.

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type ScopeInfo = {
  id: string;
  label: string;
  description: string;
  tools: string[];
  default: boolean;
};

type InfoData = {
  ok: boolean;
  clientName: string;
  redirectUri: string;
  scopes: ScopeInfo[];
};

function AuthorizeInner() {
  const params = useSearchParams();
  const reqId = params.get("req") ?? "";
  const missingReq = reqId.length === 0;

  const [info, setInfo] = useState<InfoData | null>(null);
  const [error, setError] = useState("");
  const [accountToken, setAccountToken] = useState("");
  const [tokenEditable, setTokenEditable] = useState(false);
  const [tokenValid, setTokenValid] = useState<null | boolean>(null);
  const [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  useEffect(() => {
    if (!reqId) return;
    fetch(`/api/mcp/authorize/info?req=${encodeURIComponent(reqId)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("This authorization request expired or is unknown. Close this window and retry from your AI client.");
        const d = (await r.json()) as InfoData;
        setInfo(d);
        setScopes(d.scopes.map((s) => s.id));
      })
      .catch((e: Error) => setError(e.message));
  }, [reqId]);

  useEffect(() => {
    queueMicrotask(() => {
      const t = localStorage.getItem("uplink_token") ?? localStorage.getItem("uplink_visitor_token") ?? "";
      setAccountToken(t);
    });
  }, []);

  const validateToken = useCallback(
    async (t: string) => {
      setTokenValid(null);
      try {
        const r = await fetch(`/api/admin/state?t=${encodeURIComponent(t)}`, { cache: "no-store" });
        setTokenValid(r.ok);
      } catch {
        setTokenValid(false);
      }
    },
    [],
  );

  const decide = async (approve: boolean) => {
    if (!info) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/mcp/authorize/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ req: reqId, approve, token: accountToken, scopes }),
      });
      const d = (await r.json()) as { ok?: boolean; redirect?: string; error?: string };
      if (!r.ok || !d.ok || !d.redirect) {
        setError(d.error ?? "The request could not be completed. Close this window and retry.");
        setBusy(false);
        return;
      }
      setDone(d.redirect);
      window.location.href = d.redirect;
    } catch {
      setError("Network error. Close this window and retry.");
      setBusy(false);
    }
  };

  const masked = accountToken
    ? accountToken.length > 10
      ? `${accountToken.slice(0, 6)}…${accountToken.slice(-4)}`
      : accountToken
    : "";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[640px] items-center gap-2.5 px-4 py-3 sm:px-6">
          <svg viewBox="0 0 30 30" className="size-[22px]" aria-hidden="true">
            <rect x="1" y="1" width="28" height="28" rx="7" fill="#161616" />
            <path
              d="M9.2 15.3 L15 9.5 L20.8 15.3"
              stroke="#f5f4ef"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M9.2 20.7 L15 14.9 L20.8 20.7"
              stroke="#f5f4ef"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              opacity="0.45"
            />
          </svg>
          <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-ink">Uplink</span>
          <span aria-hidden="true" className="h-4 w-px bg-line" />
          <span className="text-[12.5px] text-muted">MCP authorization</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4 px-4 py-8 sm:px-6">
        {error || missingReq ? (
          <div className="rounded-[12px] border border-line-strong bg-surface px-5 py-4 shadow-card">
            <p className="text-[14px] font-medium text-red">{missingReq ? "Missing request id." : error}</p>
          </div>
        ) : null}

        {done ? (
          <div className="rounded-[12px] border border-line-strong bg-surface px-5 py-6 text-center shadow-card">
            <p className="text-[15px] font-semibold text-green">Authorization complete</p>
            <p className="mt-1.5 text-[13px] text-muted">
              You can close this window and return to your AI client.
            </p>
          </div>
        ) : null}

        {info && !done ? (
          <>
            <section className="rounded-[12px] border border-line-strong bg-surface px-5 py-5 shadow-card">
              <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
                Connect an AI client
              </h1>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink">{info.clientName}</span> is asking for
                read-only access to your Uplink bridge. It will be able to see the game-client
                sessions linked to your token and run diagnostic (read-only) tools against them.
                It never receives your bridge token, and you can revoke access at any time from
                the dashboard.
              </p>
              <p className="mt-2.5 text-[12px] text-faint break-all">
                Redirects back to {info.redirectUri}
              </p>
            </section>

            <section className="rounded-[12px] border border-line-strong bg-surface px-5 py-5 shadow-card">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
                Link your bridge account
              </h2>
              {tokenEditable ? (
                <div className="mt-3">
                  <input
                    value={accountToken}
                    onChange={(e) => {
                      setAccountToken(e.target.value.trim());
                      setTokenValid(null);
                    }}
                    onBlur={() => void validateToken(accountToken)}
                    placeholder="paste your bridge token (v-…)"
                    className="w-full rounded-[10px] border border-line bg-surface-2 px-3.5 py-2.5 font-mono text-[12.5px] text-ink outline-none focus:border-line-strong"
                  />
                  <div className="mt-2 flex items-center gap-3">
                    {tokenValid === false ? (
                      <span className="text-[12px] font-medium text-red">token not valid</span>
                    ) : tokenValid === true ? (
                      <span className="text-[12px] font-medium text-green">token valid</span>
                    ) : null}
                    <button
                      type="button"
                      className="ml-auto text-[12.5px] font-medium text-muted underline decoration-line-strong"
                      onClick={() => setTokenEditable(false)}
                    >
                      use this token
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <code className="rounded-[8px] border border-line bg-surface-2 px-3 py-1.5 font-mono text-[12.5px] text-ink">
                    {masked || "no token found"}
                  </code>
                  <span className="text-[12px] text-muted">this browser&apos;s bridge token</span>
                  <button
                    type="button"
                    className="ml-auto text-[12.5px] font-medium text-muted underline decoration-line-strong"
                    onClick={() => setTokenEditable(true)}
                  >
                    use a different token
                  </button>
                </div>
              )}
              <p className="mt-2.5 text-[12px] text-faint">
                Only the sessions created with this token become visible to the AI client. The
                master token cannot be linked.
              </p>
            </section>

            <section className="rounded-[12px] border border-line-strong bg-surface px-5 py-5 shadow-card">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
                Permissions (all read-only)
              </h2>
              <div className="mt-3 flex flex-col gap-3">
                {info.scopes.map((s) => {
                  const on = scopes.includes(s.id);
                  const locked = s.id === "sessions:read";
                  return (
                    <label
                      key={s.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-[10px] border px-3.5 py-3 transition-colors ${
                        on ? "border-line-strong bg-surface-2" : "border-line bg-surface"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={locked}
                        onChange={() =>
                          setScopes((prev) =>
                            prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                          )
                        }
                        className="mt-0.5 size-[15px] accent-[#161616]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold text-ink">
                          {s.label}
                          {locked ? <span className="ml-2 text-[11px] font-medium text-faint">required</span> : null}
                        </span>
                        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-muted">
                          {s.description}
                        </span>
                        <span className="mt-1.5 block font-mono text-[11px] leading-relaxed text-faint break-all">
                          {s.tools.join(", ")}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-3 text-[12px] text-faint">
                Privileged operations (running Lua, changing game state, chat, teleports) are not
                part of the MCP integration.
              </p>
            </section>

            <section className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy || !accountToken}
                onClick={() => void decide(true)}
                className="rounded-[10px] bg-ink px-4 py-2 text-[13px] font-semibold text-surface transition-colors hover:bg-ink/85 disabled:opacity-50"
              >
                {busy ? "Working…" : "Approve"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide(false)}
                className="rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-medium text-ink-soft transition-colors hover:bg-surface-2 disabled:opacity-50"
              >
                Deny
              </button>
              {error ? null : <span className="text-[12px] text-faint">Approve opens the redirect back to {info.clientName}.</span>}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default function AuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <span className="text-[13.5px] text-muted">Loading authorization request…</span>
        </div>
      }
    >
      <AuthorizeInner />
    </Suspense>
  );
}
