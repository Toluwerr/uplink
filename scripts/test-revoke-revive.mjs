const BASE = "http://localhost:3000";
const PASSWORD = "yeefnjl9Tvuvy6OXST1sMhgS";
let cookie = "";
async function api(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      Cookie: cookie,
      ...(opts.headers || {}),
    },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  let body;
  try { body = await res.json(); } catch { body = null; }
  return { status: res.status, body };
}
const clientId = "verify-revoke-1";
const registerBody = {
  action: "register", clientId, epoch: "e1", name: "Verify",
  info: { username: "verify", userId: 1, displayName: "Verify", experience: "Verify Game", placeId: 1, jobId: "j1", executor: "verify", runtime: "3.1.0" },
  capabilities: [],
};
async function clientCall(body, token) {
  const res = await fetch(BASE + "/api/client", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  let b = null; try { b = await res.json(); } catch {}
  return { status: res.status, body: b };
}
const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " :: " + JSON.stringify(extra)}`);
}
(async () => {
  const login = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ password: PASSWORD }) });
  check("login 200", login.status === 200, login);
  const dash = await api("/api/dashboard");
  check("dashboard 200", dash.status === 200, dash);
  const token = dash.body.token;
  check("token is deterministic owner token", token === "up_b3duZXI.10e79e47dac7bef4a167961e1b5d64616ca4847455b8ea8b7cb58c5eb5ac9376", token);

  const reg1 = await clientCall(registerBody, token);
  check("register #1 200", reg1.status === 200 && reg1.body?.ok, reg1);
  let d = await api("/api/dashboard");
  check("client visible before unlink", d.body.clients.some((c) => c.id === clientId), d.body.clients.map((c) => c.id));

  const poll1 = await clientCall({ action: "poll", clientId, epoch: "e1", events: [], capacity: 2, nestedCapacity: 2 }, token);
  check("poll before unlink 200", poll1.status === 200, poll1);

  const revoke = await api("/api/dashboard/action", { method: "POST", body: JSON.stringify({ action: "revoke", clientId }) });
  check("revoke 200", revoke.status === 200 && revoke.body?.ok, revoke);
  d = await api("/api/dashboard");
  check("client gone from dashboard after unlink", !d.body.clients.some((c) => c.id === clientId), d.body.clients.map((c) => c.id));

  const poll2 = await clientCall({ action: "poll", clientId, epoch: "e1", events: [], capacity: 2, nestedCapacity: 2 }, token);
  check("poll after unlink -> 403 CLIENT_REVOKED (running client stops)", poll2.status === 403 && poll2.body?.error?.code === "CLIENT_REVOKED", poll2);

  const reg2 = await clientCall({ ...registerBody, epoch: "e2" }, token);
  check("re-register SAME snippet (same token+clientId) -> 200 revive", reg2.status === 200 && reg2.body?.ok, reg2);
  d = await api("/api/dashboard");
  const revived = d.body.clients.find((c) => c.id === clientId);
  check("client visible again after re-running snippet", !!revived, d.body.clients.map((c) => c.id));
  check("revived client not disabled", revived && revived.disabled === false && revived.online === true, revived);

  const poll3 = await clientCall({ action: "poll", clientId, epoch: "e2", events: [], capacity: 2, nestedCapacity: 2 }, token);
  check("poll after revive 200", poll3.status === 200, poll3);

  const badToken = await clientCall({ ...registerBody, epoch: "e3" }, "up_b3duZXI.deadbeef");
  check("garbage token still rejected 401", badToken.status === 401 && badToken.body?.error?.code === "AUTH_REQUIRED", badToken);

  console.log(results.join("\n"));
  const failed = results.filter((r) => r.startsWith("FAIL"));
  console.log(failed.length ? `\n${failed.length} FAILED` : "\nALL PASS");
  process.exit(failed.length ? 1 : 0);
})();
