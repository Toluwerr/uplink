#!/usr/bin/env python3
"""Re-capture live assets for the rebuild (playbook from Task 56)."""
import os, re, json, urllib.request, urllib.error

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"
OUT = "/home/z/my-project/scripts/uplink_rebuild/captured"
os.makedirs(OUT, exist_ok=True)

def get(path, binary=False, token=False):
    r = urllib.request.Request(BASE + path)
    if token:
        r.add_header("x-link-token", TOKEN)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            data = resp.read()
            return resp.status, data if binary else data.decode("utf-8", "replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)
    except Exception as e:
        return 0, repr(e).encode() if binary else repr(e), {}

# page + chunks
st, html, _ = get("/")
open(os.path.join(OUT, "page.html"), "w").write(html)
print("page.html", st, len(html))

chunks = re.findall(r'/(_next/static/[^"]+\.js)', html)
css = re.findall(r'/(_next/static/[^"]+\.css)', html)
print("js chunks:", len(chunks), "css:", len(css))

for c in set(chunks + css):
    name = c.replace("_next/static/", "").replace("/", "_")
    st, data, _ = get("/" + c, binary=True)
    open(os.path.join(OUT, name), "wb").write(data)
    print("  ", name, st, len(data))

# fonts referenced by css
st, cssdata, _ = get("/" + [c for c in set(css)][0])
fonts = set(re.findall(r'/(_next/static/media/[^)\s]+\.woff2)', cssdata))
for f in fonts:
    name = f.replace("_next/static/media/", "")
    st, data, _ = get("/" + f, binary=True)
    open(os.path.join(OUT, name), "wb").write(data)
    print("  font", name, st, len(data))

# static assets
for asset in ["og.png", "logo.svg", "icon-32.png", "apple-touch-icon.png"]:
    st, data, hdr = get("/" + asset, binary=True)
    open(os.path.join(OUT, asset), "wb").write(data)
    print(asset, st, len(data))

st, data, _ = get("/api/ai-logos/index.json")
if st == 200:
    open(os.path.join(OUT, "ai-logos-index.json"), "wb").write(data)
    print("ai-logos index", st, len(data))
else:
    print("no ai-logos index", st)

# find ai-logo filenames in the captured JS chunks
logonames = set()
for fn in os.listdir(OUT):
    if fn.endswith(".js"):
        try:
            src = open(os.path.join(OUT, fn), encoding="utf-8", errors="replace").read()
            logonames |= set(re.findall(r'ai-logos/([A-Za-z0-9_-]+\.png)', src))
        except Exception:
            pass
print("ai-logos referenced:", sorted(logonames))
for name in sorted(logonames):
    st, data, _ = get("/ai-logos/" + name, binary=True)
    if st == 200:
        open(os.path.join(OUT, "ailogo_" + name), "wb").write(data)
        print("  ", name, st, len(data))
    else:
        print("  MISS", name, st)

# brief (owner + visitor view)
st, raw, _ = get("/api/link/brief", token=True)
if isinstance(raw, bytes):
    raw = raw.decode("utf-8", "replace")
open(os.path.join(OUT, "brief_owner.json"), "w").write(raw)
print("brief owner", st, len(raw))
st, raw, _ = get("/api/link/brief")
if isinstance(raw, bytes):
    raw = raw.decode("utf-8", "replace")
open(os.path.join(OUT, "brief_visitor.json"), "w").write(raw)
print("brief visitor", st, len(raw))
try:
    print(json.dumps(json.loads(raw), indent=1)[:400] if st == 200 else raw[:300])
except Exception:
    print(raw[:300])
