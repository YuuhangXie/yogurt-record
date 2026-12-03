"""Reject yanked crates and enforce a 14-day wait for routine dependency updates.
Usage: python3 lock-age.py Cargo.lock"""
import datetime, json, sys, time, tomllib, urllib.request

# The prior compatible versions were yanked. The upstream release fixes a drop-guarantee issue.
# https://github.com/taiki-e/pin-project-lite/releases/tag/v0.2.19
early_fixes = {
    ("pin-project-lite", "0.2.19", "f120c8d5021b34abd2f2ffd7ee96687cbcd6c54a3e68d86b6169f4a5cd480ffe"),
}

lock = tomllib.load(open(sys.argv[1], "rb"))
now = datetime.datetime.now(datetime.timezone.utc)
bad = []
for p in lock["package"]:
    if not p.get("source", "").startswith("registry+"):
        continue
    url = f"https://crates.io/api/v1/crates/{p['name']}/{p['version']}"
    req = urllib.request.Request(url, headers={"User-Agent": "yogurt-ci (github.com/YuuhangXie/yogurt-record)"})
    v = json.load(urllib.request.urlopen(req))["version"]
    made = datetime.datetime.fromisoformat(v["created_at"].replace("Z", "+00:00"))
    days = (now - made).days
    print(f"{p['name']} {p['version']}: {days} days{' YANKED' if v['yanked'] else ''}")
    pinned = (p["name"], p["version"], p.get("checksum"))
    if v["yanked"] or (days < 14 and pinned not in early_fixes):
        bad.append(f"{p['name']} {p['version']}")
    time.sleep(1)  # crates.io asks for one request a second
if bad:
    sys.exit("too new or yanked: " + ", ".join(bad))
