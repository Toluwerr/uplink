// Determine the bridge origin for snippets/briefs from the request headers.

export function bridgeOriginFromHeaders(
  host: string | null,
  fwdHost: string | null,
  fwdProto: string | null,
): string {
  const envUrl = process.env.UPLINK_BRIDGE_URL;
  if (envUrl && envUrl.length > 0) return envUrl.replace(/\/+$/, "");
  const h = (fwdHost ? fwdHost.split(",")[0].trim() : "") || (host ?? "");
  if (!h) return "";
  const proto = (fwdProto ? fwdProto.split(",")[0].trim() : "") || (h.includes("localhost") ? "http" : "https");
  return `${proto}://${h}`;
}
