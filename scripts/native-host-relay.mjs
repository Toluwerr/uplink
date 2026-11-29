import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, relative, isAbsolute, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
const exec = promisify(execFile);
const quote = (value) => "'" + String(value).replaceAll("'", "''") + "'";
export function enumerationScript() {
  return "$items=@(Get-Process -Name RobloxPlayerBeta -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0} | ForEach-Object { @{pid=$_.Id;title=$_.MainWindowTitle} }); ConvertTo-Json -InputObject $items -Compress";
}
export function captureScript({ processId, windowTitle, output }) {
  if (
    processId !== undefined &&
    (!Number.isSafeInteger(processId) || processId < 1)
  )
    throw new Error("processId must be a positive integer");
  return `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class UplinkCapture {
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out RECT rect);
}
"@
$items=@(Get-Process -Name RobloxPlayerBeta -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0})
${processId !== undefined ? `$items=@($items | Where-Object {$_.Id -eq ${processId}})` : ""}
${windowTitle !== undefined ? `$wanted=${quote(windowTitle)}; $items=@($items | Where-Object {$_.MainWindowTitle.IndexOf($wanted,[StringComparison]::OrdinalIgnoreCase) -ge 0})` : ""}
if($items.Count -ne 1){throw 'Choose exactly one Roblox window by processId or windowTitle'}
$rect=New-Object UplinkCapture+RECT
if(-not [UplinkCapture]::GetWindowRect($items[0].MainWindowHandle,[ref]$rect)){throw 'GetWindowRect failed'}
$width=$rect.Right-$rect.Left; $height=$rect.Bottom-$rect.Top
if($width -lt 1 -or $height -lt 1 -or $width -gt 8192 -or $height -gt 8192){throw 'Invalid window dimensions; restore the Roblox window'}
$bitmap=New-Object System.Drawing.Bitmap($width,$height)
$graphics=[System.Drawing.Graphics]::FromImage($bitmap)
try {
 $graphics.CopyFromScreen($rect.Left,$rect.Top,0,0,(New-Object System.Drawing.Size($width,$height)))
 $bitmap.Save(${quote(output)},[System.Drawing.Imaging.ImageFormat]::Png)
} finally {$graphics.Dispose();$bitmap.Dispose()}
@{savedPath=${quote(output)};width=$width;height=$height} | ConvertTo-Json -Compress
`;
}
export async function runNative(operation, args = {}, options = {}) {
  if (process.platform !== "win32")
    throw new Error("Native window tools require Windows");
  let script, output;
  if (operation === "list-roblox-windows") script = enumerationScript();
  else if (operation === "screenshot-window") {
    const root = resolve(
      process.env.UPLINK_CAPTURE_DIRECTORY || join(tmpdir(), "UplinkCaptures"),
    );
    await mkdir(root, { recursive: true });
    output = args.savePath
      ? resolve(root, args.savePath)
      : join(root, `roblox-${Date.now()}.png`);
    const rel = relative(root, output);
    if (
      !rel ||
      rel.startsWith("..") ||
      isAbsolute(rel) ||
      !output.toLowerCase().endsWith(".png")
    )
      throw new Error("savePath must be a PNG inside UPLINK_CAPTURE_DIRECTORY");
    await mkdir(dirname(output), { recursive: true });
    const realRoot = await realpath(root),
      realParent = await realpath(dirname(output));
    const actual = relative(realRoot, realParent);
    if (actual.startsWith("..") || isAbsolute(actual))
      throw new Error("Capture directory escapes through a symlink");
    // Refuse existing symlinks as well; PNG writes remain inside the capture directory.
    const { lstat } = await import("node:fs/promises");
    try {
      if ((await lstat(output)).isSymbolicLink())
        throw new Error("Capture destination is a symlink");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    script = captureScript({ ...args, output });
  } else throw new Error("Unsupported native operation");
  const { stdout } = await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    {
      timeout: 20000,
      maxBuffer: 4000000,
      windowsHide: true,
      signal: options.signal,
    },
  );
  const value = JSON.parse(stdout.trim());
  if (operation === "list-roblox-windows")
    return { windows: Array.isArray(value) ? value : value ? [value] : [] };
  const bytes = await readFile(output);
  if (bytes.length > 2500000)
    throw new Error("Screenshot exceeds 2.5 MB; reduce the Roblox window size");
  return { ...value, mimeType: "image/png", base64: bytes.toString("base64") };
}
export async function main() {
  if (process.platform !== "win32")
    throw new Error("Run this relay on the Windows computer running Roblox");
  const bridge = process.env.UPLINK_URL,
    token = process.env.UPLINK_TOKEN,
    clientId = process.env.UPLINK_CLIENT_ID;
  if (!bridge || !token || !clientId)
    throw new Error("Set UPLINK_URL, UPLINK_TOKEN, and UPLINK_CLIENT_ID");
  const url = new URL(bridge);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw new Error("Use HTTPS or a local HTTP bridge");
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("UPLINK_URL must be the bridge origin");
  let session,
    stopped = false;
  const controllers = new Map();
  const stop = () => {
    stopped = true;
    for (const controller of controllers.values()) controller.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  async function send(body) {
    const response = await fetch(new URL("/api/client", url), {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        clientId,
        epoch: session?.epoch ?? "host",
        hostId: session?.hostId,
        ...body,
      }),
      signal: AbortSignal.timeout(25000),
    });
    const value = await response.json();
    if (!response.ok || !value.ok) {
      const error = new Error(
        value.error?.message ?? `HTTP ${response.status}`,
      );
      error.status = response.status;
      throw error;
    }
    return value.data;
  }
  console.log(
    "Uplink native relay started. Only Roblox window listing and screenshots are accepted.",
  );
  while (!stopped) {
    try {
      if (!session) session = await send({ action: "host-register" });
      const poll = await send({ action: "host-poll", capacity: 0 });
      for (const id of poll.cancel ?? []) controllers.get(id)?.abort();
      for (const job of poll.requests ?? []) {
        if (controllers.has(job.id)) continue;
        const targetSession = { ...session };
        const controller = new AbortController();
        controllers.set(job.id, controller);
        void (async () => {
          let body;
          try {
            const { operation, arguments: args } = JSON.parse(job.code);
            const result = await runNative(operation, args, {
              signal: controller.signal,
            });
            body = { ok: true, result: { values: [result], output: [] } };
          } catch (error) {
            body = { ok: false, result: { error: error.message } };
          }
          for (let attempt = 0; attempt < 3 && !stopped; attempt++) {
            try {
              await send({
                action: "host-result",
                epoch: targetSession.epoch,
                hostId: targetSession.hostId,
                id: job.id,
                lease: job.lease,
                ...body,
              });
              break;
            } catch (error) {
              if (error.status >= 400 && error.status < 500) break;
              await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
            }
          }
        })().finally(() => controllers.delete(job.id));
      }
    } catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      if (error.status === 409) {
        session = undefined;
        for (const controller of controllers.values()) controller.abort();
      }
      console.error("Relay unavailable:", error.message);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
