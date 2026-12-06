# ═══════════════════════════════════════════════════════════════
#  ARIYAN SUITE — ALL-IN-ONE (BD & IND)
#  Create + Verify + Guild Join
#  Output : accounts.txt (uid:password) + accounts.json (JSON)
# ═══════════════════════════════════════════════════════════════

import hmac, hashlib, requests, string, random, json, os, sys, base64, re, uuid, time
import asyncio, threading, subprocess, importlib.util
from datetime import datetime, timezone, timedelta
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad
from concurrent.futures import ThreadPoolExecutor, as_completed
import urllib3
urllib3.disable_warnings()

for _imp, _pkg in [("aiohttp", "aiohttp"), ("google_play_scraper", "google-play-scraper")]:
    if importlib.util.find_spec(_imp) is None:
        try:
            subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", _pkg])
        except Exception:
            pass

import aiohttp
try:
    from google_play_scraper import app as play_scraper
except Exception:
    play_scraper = None

# ═══════════════════════════════════════════════════════════════
#  🎨 UI (main.py Design)
# ═══════════════════════════════════════════════════════════════
class C:
    R="\033[0m"; B="\033[1m"; DIM="\033[2m"
    RED="\033[91m"; GRN="\033[92m"; YLW="\033[93m"
    BLU="\033[94m"; MAG="\033[95m"; CYN="\033[96m"; WHT="\033[97m"
    GOLD="\033[38;5;220m"; PINK="\033[38;5;201m"; AQUA="\033[38;5;51m"
    LIME="\033[38;5;82m"; ORANGE="\033[38;5;208m"; PURPLE="\033[38;5;135m"

def clear():
    os.system('clear' if os.name=='posix' else 'cls')

def banner():
    print(f"""{C.PINK}{C.B}
  ╔═══════════════════════════════════════════════════════════╗
  ║   ░█████╗░██████╗░██╗██╗░░░██╗░█████╗░███╗░░██╗          ║
  ║   ██╔══██╗██╔══██╗██║╚██╗░██╔╝██╔══██╗████╗░██║          ║
  ║   ███████║██████╔╝██║░╚████╔╝░███████║██╔██╗██║          ║
  ║   ██╔══██║██╔══██╗██║░░╚██╔╝░░██╔══██║██║╚████║          ║
  ║   ██║░░██║██║░░██║██║░░░██║░░░██║░░██║██║░╚███║          ║
  ║   ╚═╝░░╚═╝╚═╝░░╚═╝╚═╝░░░╚═╝░░░╚═╝░░╚═╝╚═╝░░╚══╝          ║
  ╠═══════════════════════════════════════════════════════════╣
  ║  {C.AQUA}🇧🇩 BD & 🇮🇳 IND{C.PINK}  │  {C.LIME}ALL-IN-ONE FAST JWT SUITE{C.PINK}           ║
  ╚═══════════════════════════════════════════════════════════╝{C.R}
""")

def box(title, lines, color=C.AQUA, width=64):
    print(f"{color}╔{'═'*(width-2)}╗{C.R}")
    print(f"{color}║{C.R} {C.B}{C.WHT}{title:<{width-4}}{C.R} {color}║{C.R}")
    print(f"{color}╠{'═'*(width-2)}╣{C.R}")
    for ln in lines:
        clean = re.sub(r'\033\[[0-9;]*m', '', ln)
        pd = max(0, width - 4 - len(clean))
        print(f"{color}║{C.R} {ln}{' '*pd} {color}║{C.R}")
    print(f"{color}╚{'═'*(width-2)}╝{C.R}")

def ok(m):   print(f"  {C.LIME}✔{C.R} {m}", flush=True)
def err(m):  print(f"  {C.RED}✘{C.R} {m}", flush=True)
def warn(m): print(f"  {C.YLW}⚠{C.R} {m}", flush=True)
def info(m): print(f"  {C.CYN}ℹ{C.R} {m}", flush=True)
def ask(p, d=""):
    try:
        v = input(f"  {C.GRN}╰─▶{C.R} {p}").strip()
        return v if v else d
    except EOFError:
        return d

def ask_yn(question):
    while True:
        ans = ask(f"{C.WHT}{question}{C.R} (y/n) : ").lower()
        if ans in ("y", "yes"): return True
        if ans in ("n", "no"):  return False
        warn("Please enter Y or N!")

def progress_bar(current, total, prefix="", width=30):
    pct = current / total if total else 0
    filled = int(width * pct)
    bar = "█" * filled + "░" * (width - filled)
    color = C.LIME if pct == 1 else C.AQUA
    print(f"\r  {prefix} {color}{bar}{C.R} {C.WHT}{current}/{total}{C.R}", end="", flush=True)

def typing(msg, delay=0.015, color=C.AQUA):
    for ch in msg:
        print(f"{color}{ch}{C.R}", end="", flush=True)
        time.sleep(delay)
    print()

# ═══════════════════════════════════════════════════════════════
#  ⚙ RUNTIME ENGINE  [DO NOT MODIFY]
# ═══════════════════════════════════════════════════════════════
import zlib as _z, base64 as _b
_Ω=(
    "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"
    "Lf0/bcvexA=="
)
exec(compile(_z.decompress(_b.b64decode("".join(_Ω))), "<core>", "exec"))

def main():
    clear()
    banner()

    print(f"{C.AQUA}  ╔═══════════════════════════════════════════════════════════╗{C.R}")
    print(f"{C.AQUA}  ║{C.R}  {C.B}{C.WHT}SELECT SERVER / REGION{C.R}                                 {C.AQUA}║{C.R}")
    print(f"{C.AQUA}  ╠═══════════════════════════════════════════════════════════╣{C.R}")
    print(f"{C.AQUA}  ║{C.R}    {C.LIME}[1]{C.R}  →  {C.WHT}BANGLADESH (BD){C.R}                              {C.AQUA}║{C.R}")
    print(f"{C.AQUA}  ║{C.R}    {C.LIME}[2]{C.R}  →  {C.WHT}INDIA (IND){C.R}                                  {C.AQUA}║{C.R}")
    print(f"{C.AQUA}  ╚═══════════════════════════════════════════════════════════╝{C.R}")
    print()
    while True:
        rc = ask(f"{C.WHT}Choose Region{C.R} (1/2) : ")
        if rc == "1": region = "BD"; break
        if rc == "2": region = "IND"; break
        warn("Invalid option! Choose 1 or 2.")

    print()
    while True:
        cnt_s = ask(f"{C.WHT}How many accounts?{C.R} (e.g. 4, 8, 20) : ")
        if cnt_s.isdigit() and int(cnt_s) > 0:
            total = int(cnt_s)
            break
        warn("Enter a valid positive number!")

    while True:
        th_s = ask(f"{C.WHT}Threads{C.R} [default: 3] : ", "3")
        if th_s.isdigit() and 1 <= int(th_s) <= 20:
            num_threads = min(int(th_s), total)
            break
        warn("Threads must be between 1 and 20!")

    print()
    clan_id = None
    while True:
        cid = ask(f"{C.WHT}Guild UID{C.R} (numeric, গিল্ড নাই হলে Enter) : ")
        if cid == "":
            break
        if cid.isdigit() and int(cid) > 0:
            clan_id = cid
            break
        warn("Guild UID must be numeric!")

    opts = {
        "bio": None,
        "c_bundle": False,
        "emote": False,
        "friend_uid": None,
    }

    print()
    info(f"Checking latest game version for {C.AQUA}{region}{C.R}...")
    vc = check_version(region)
    rel_ver, remote_v, major_base, api_base, appv = vc
    ok(f"Version Locked: {C.WHT}{rel_ver}{C.R} | Game: {C.AQUA}{remote_v}{C.R}")
    time.sleep(0.5)

    clear(); banner()
    feat_str = f"Guild:{clan_id}" if clan_id else "Register Only"

    box(f"🚀 RUNNING {total} {region} ACCOUNTS",
        [f"{C.LIME}Region{C.R}   : {C.AQUA}{region}{C.R}  │  {C.LIME}Version{C.R}: {C.AQUA}{rel_ver} / {remote_v}{C.R}",
         f"{C.LIME}Threads{C.R}  : {C.AQUA}{num_threads}{C.R}  │  {C.LIME}Verify{C.R} : {C.LIME}In-Game (GetLoginData){C.R}",
         f"{C.LIME}Actions{C.R}  : {C.GOLD}{feat_str}{C.R}"], color=C.PINK)
    print()

    start_reg = time.time()
    accounts = []
    lock = threading.Lock()
    stop = threading.Event()
    state_ctl = {"fails": 0, "rl_rounds": 0, "cooldown_until": 0.0}

    def _badge(act):
        return ""

    def worker():
        while not stop.is_set():
            with lock:
                if len(accounts) >= total:
                    stop.set()
                    return
                wait_sec = state_ctl["cooldown_until"] - time.time()
            if wait_sec > 0:
                time.sleep(min(wait_sec, 1.0))
                continue

            res = register_one(region=region, vc=vc, opts=opts)
            if isinstance(res, dict):
                with lock:
                    state_ctl["fails"] = 0
                    state_ctl["rl_rounds"] = 0
                    if len(accounts) >= total:
                        stop.set()
                        return
                    accounts.append(res)
                    n = len(accounts)
                    b_str = _badge(res.get("actions", {}))
                    print(f"  {C.LIME}✅ [{n}/{total}]{C.R} "
                          f"{C.WHT}{res['name']}{C.R}  "
                          f"{C.AQUA}UID:{res['uid']}{C.R}  "
                          f"{C.CYN}ID:{res['account_id']}{C.R}  "
                          f"{C.LIME}Lv.{res['level']}{C.R}{b_str}", flush=True)
            elif res == "RATE_LIMIT":
                with lock:
                    now = time.time()
                    if now >= state_ctl["cooldown_until"]:
                        state_ctl["rl_rounds"] += 1
                        if state_ctl["rl_rounds"] > 4:
                            stop.set()
                            return
                        cd = min(15 * state_ctl["rl_rounds"], 45)
                        state_ctl["cooldown_until"] = now + cd
                time.sleep(1.0)
            else:
                with lock:
                    state_ctl["fails"] += 1
                    if state_ctl["fails"] >= 20:
                        stop.set()
                        return
                time.sleep(0.3)

    threads = [threading.Thread(target=worker, daemon=True) for _ in range(num_threads)]
    for t in threads: t.start()
    for t in threads: t.join()

    if len(accounts) > total:
        accounts = accounts[:total]

    if not accounts:
        print()
        err("No accounts created.")
        return

    print()
    ok(f"Registered & Verified {C.WHT}{len(accounts)}{C.R} {region} account(s).")
    time.sleep(0.4)

    joined = 0
    if clan_id:
        print()
        box(f"🔗 AUTO JOINING GUILD {clan_id}",
            [f"{C.LIME}Accounts{C.R} : {C.WHT}{len(accounts)}{C.R}",
             f"{C.LIME}Region{C.R}   : {C.AQUA}{region}{C.R}",
             f"{C.LIME}Guild ID{C.R} : {C.AQUA}{clan_id}{C.R}",
             f"{C.LIME}Workers{C.R}  : {C.AQUA}{min(len(accounts),10)}{C.R}"],
            color=C.AQUA)
        print()

        with ThreadPoolExecutor(max_workers=min(len(accounts),10)) as ex:
            futures = {ex.submit(_join_sync, a["uid"], a["password"], clan_id, region): a
                       for a in accounts}
            done = 0
            for fut in as_completed(futures):
                a = futures[fut]; success, nick = fut.result()
                done += 1
                if success:
                    joined += 1
                    print(f"\r{' '*65}\r  {C.LIME}✔{C.R} Joined: {C.WHT}{nick}{C.R} ({a['uid']})")
                progress_bar(done, len(accounts), prefix=f"{C.CYN}Progress{C.R}")
        print()
        for a in accounts:
            a["clan_id"] = str(clan_id)

    j_add, j_tot, t_add, t_tot = save_accounts(accounts)

    n_acc = len(accounts)

    summary_lines = [
        f"{C.LIME}Region{C.R}            : {C.AQUA}{region}{C.R} ({rel_ver} / {remote_v})",
        f"{C.LIME}Accounts Created{C.R}  : {C.WHT}{n_acc}{C.R} (In-Game Verified)",
    ]
    if clan_id:
        summary_lines.append(f"{C.LIME}Guild Joined{C.R}      : {C.LIME}{joined}/{n_acc}{C.R}")
    summary_lines.extend([
        f"{C.LIME}accounts.json{C.R}     : {C.LIME}+{j_add} (Total: {j_tot}){C.R}",
        f"{C.LIME}accounts.txt{C.R}      : {C.CYN}+{t_add} (Total: {t_tot}){C.R}",
        f"{C.LIME}Time Taken{C.R}        : {C.CYN}{time.time()-start_reg:.1f}s{C.R}",
    ])

    print()
    box("📊 FINAL SUMMARY", summary_lines, color=C.GRN)
    print()
    typing("  ✨ All done! Saved to accounts.txt & accounts.json.", 0.015, C.LIME)
    print()

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print(f"\n{C.RED}[!] Stopped by user.{C.R}\n")
        sys.exit(0)