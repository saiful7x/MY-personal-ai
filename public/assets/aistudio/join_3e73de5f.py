# -*- coding: utf-8 -*-
"""
🎯 Simple Guild Joiner + accounts.json Builder
   - Loads accounts from account.txt
   - Asks for Guild ID
   - Joins every account to that guild
   - Builds/updates accounts.json (same format as app.py)
"""
import sys, os, re, json, asyncio, time
from concurrent.futures import ThreadPoolExecutor, as_completed

# ── Auto-install aiohttp if missing ──
try:
    import aiohttp
except ImportError:
    import subprocess, importlib.util
    if importlib.util.find_spec("aiohttp") is None:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", "aiohttp"])
    import aiohttp

# ═══════════════════════════════════════════════════════════════
#  CONFIG
# ═══════════════════════════════════════════════════════════════
ACCOUNT_FILE = "accounts.txt"
OUTPUT_FILE  = "accounts.json"
CLAN_JOIN_API = "https://ariyan-join-a9x.vercel.app/join"

# ═══════════════════════════════════════════════════════════════
#  COLORS
# ═══════════════════════════════════════════════════════════════
class C:
    R = "\033[0m"; B = "\033[1m"; DIM = "\033[2m"
    RED = "\033[91m"; GRN = "\033[92m"; YLW = "\033[93m"
    BLU = "\033[94m"; MAG = "\033[95m"; CYN = "\033[96m"; WHT = "\033[97m"

def ok(m):   print(f"  {C.GRN}✔{C.R} {m}", flush=True)
def err(m):  print(f"  {C.RED}✘{C.R} {m}", flush=True)
def warn(m): print(f"  {C.YLW}⚠{C.R} {m}", flush=True)
def info(m): print(f"  {C.CYN}ℹ{C.R} {m}", flush=True)

# ═══════════════════════════════════════════════════════════════
#  ACCOUNT FILE LOADER
# ═══════════════════════════════════════════════════════════════
def load_accounts(path):
    """Supports formats:  uid:pass | uid|pass | uid pass | uid,pass"""
    if not os.path.exists(path):
        return []
    accounts = []
    seen = set()
    with open(path, "r", encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parts = re.split(r"[:|,\s]+", line)
            parts = [p for p in parts if p]
            if len(parts) < 2:
                warn(f"Skipping invalid line: {line}")
                continue
            uid, pwd = parts[0], parts[1]
            if not uid.isdigit():
                warn(f"Skipping (uid not numeric): {line}")
                continue
            if uid in seen:
                continue
            seen.add(uid)
            accounts.append({"uid": uid, "password": pwd})
    return accounts

# ═══════════════════════════════════════════════════════════════
#  CLAN JOIN  (with retry)
# ═══════════════════════════════════════════════════════════════
async def join_clan(uid, password, clan_id, region):
    for attempt in range(5):
        params = {"uid": str(uid), "pass": str(password),
                  "clan_id": str(clan_id), "region": region.upper()}
        try:
            async with aiohttp.ClientSession() as s:
                async with s.get(CLAN_JOIN_API, params=params, ssl=False,
                                 timeout=aiohttp.ClientTimeout(total=45)) as r:
                    if r.status != 200:
                        warn(f"[{uid}] HTTP {r.status} ({attempt+1}/5)")
                        continue
                    d = await r.json(content_type=None)
                    if d.get("success"):
                        nick = (d.get("player") or {}).get("nickname", uid)
                        return True, nick
                    msg = d.get("message", "?")
                    warn(f"[{uid}] FAIL ({attempt+1}/5): {msg}")
        except Exception as e:
            warn(f"[{uid}] Error ({attempt+1}/5): {type(e).__name__}")
        if attempt < 4:
            await asyncio.sleep(3)
    return False, None

def join_clan_sync(uid, password, clan_id, region):
    try:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            return loop.run_until_complete(join_clan(uid, password, clan_id, region))
        finally:
            loop.close()
    except Exception:
        return False, None

# ═══════════════════════════════════════════════════════════════
#  accounts.json BUILDER
# ═══════════════════════════════════════════════════════════════
def update_json(accounts, region, clan_id):
    existing = []
    if os.path.exists(OUTPUT_FILE):
        try:
            with open(OUTPUT_FILE, "r", encoding="utf-8") as f:
                existing = json.load(f) or []
        except Exception:
            existing = []

    have = {str(a.get("uid")) for a in existing if isinstance(a, dict)}
    added = 0
    for a in accounts:
        if a["uid"] in have:
            continue
        existing.append({
            "uid": a["uid"],
            "password": a["password"],
            "region": region.upper(),
            "clan_id": clan_id,
        })
        have.add(a["uid"])
        added += 1

    tmp = OUTPUT_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(existing, f, indent=2, ensure_ascii=False)
    os.replace(tmp, OUTPUT_FILE)
    return added, len(existing)

# ═══════════════════════════════════════════════════════════════
#  MAIN
# ═══════════════════════════════════════════════════════════════
def ask(prompt, default=""):
    try:
        v = input(prompt).strip()
        return v if v else default
    except EOFError:
        return default

def main():
    print(f"""{C.MAG}{C.B}
╔══════════════════════════════════════════════════════════╗
║   🎯 GUILD JOINER + accounts.json BUILDER                ║
╚══════════════════════════════════════════════════════════╝{C.R}""")

    # 1) Load accounts
    accounts = load_accounts(ACCOUNT_FILE)
    if not accounts:
        err(f"No valid accounts found in {ACCOUNT_FILE}")
        err("Format: uid:password  (one per line)")
        return
    ok(f"Loaded {C.GRN}{len(accounts)}{C.R} account(s) from {ACCOUNT_FILE}")

    # 2) Ask guild ID
    while True:
        clan_id = ask(f"  {C.GRN}╰─▶{C.R} Enter Guild / Clan ID: ")
        if clan_id.isdigit():
            break
        warn("Guild ID must be numeric!")

    # 3) Ask region
    region = ask(f"  {C.GRN}╰─▶{C.R} Enter Region [BD]: ", "BD").upper()
    ok(f"Region: {C.GRN}{region}{C.R} | Guild: {C.GRN}{clan_id}{C.R}\n")

    # 4) Join in parallel
    start = time.time()
    joined = 0
    results = []
    with ThreadPoolExecutor(max_workers=min(len(accounts), 10)) as ex:
        futures = {
            ex.submit(join_clan_sync, a["uid"], a["password"], clan_id, region): a
            for a in accounts
        }
        for fut in as_completed(futures):
            a = futures[fut]
            success, nick = fut.result()
            if success:
                joined += 1
                results.append({"uid": a["uid"], "nick": nick, "ok": True})
                ok(f"Joined: {C.GRN}{nick}{C.R} ({a['uid']})")
            else:
                results.append({"uid": a["uid"], "nick": "-", "ok": False})
                err(f"Failed: {a['uid']}")

    # 5) Update accounts.json
    added, total = update_json(accounts, region, clan_id)

    # 6) Summary
    elapsed = time.time() - start
    print(f"\n{C.GRN}{'═' * 60}{C.R}")
    print(f"  {C.WHT}Total Accounts  :{C.CYN} {len(accounts)}")
    print(f"  {C.WHT}Joined Success  :{C.GRN} {joined}/{len(accounts)}")
    print(f"  {C.WHT}JSON Added New  :{C.GRN} {added}")
    print(f"  {C.WHT}JSON Total Now  :{C.CYN} {total} → {OUTPUT_FILE}")
    print(f"  {C.WHT}Time Taken      :{C.CYN} {elapsed:.1f}s")
    print(f"{C.GRN}{'═' * 60}{C.R}\n")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print(f"\n{C.RED}[!] Stopped by user.{C.R}")