#!/usr/bin/env python3
"""
Private CricketData.org (CricAPI) poller for Australian Test matches.
Runs locally or on your homelab — NEVER expose your API key in frontend JS.

- Filters for active Test matches involving Australia.
- Polls only during Australian Test playing hours (default 10:00–18:30 local).
- Hard-caps API usage at <= 1,900 hits/day (persisted across restarts).
- Writes clean, keyless match state to live_state.json for the scoreboard.
"""

import argparse
import datetime as dt
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from zoneinfo import ZoneInfo

    AUS_TZ = ZoneInfo("Australia/Sydney")
except Exception:
    AUS_TZ = None


def aus_now() -> dt.datetime:
    if AUS_TZ is not None:
        return dt.datetime.now(AUS_TZ).replace(tzinfo=None)
    return dt.datetime.now()

BASE_DIR = Path(__file__).resolve().parent
USAGE_FILE = BASE_DIR / ".api_usage.json"
OUTPUT_FILE = BASE_DIR / "live_state.json"
ENV_FILE = BASE_DIR / ".env"

DAILY_HIT_CAP = 1500
BASE_URL = "https://api.cricapi.com/v1"


def load_api_key() -> str:
    key = os.environ.get("CRICAPI_KEY", "").strip()
    if key:
        return key
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("CRICAPI_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit(
        "Missing CRICAPI_KEY. Set env var CRICAPI_KEY or create .env in the project folder with CRICAPI_KEY=your-key"
    )


def load_prev_state() -> dict:
    if OUTPUT_FILE.exists():
        try:
            data = json.loads(OUTPUT_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (json.JSONDecodeError, OSError):
            pass
    return {}


def load_usage() -> dict:
    today = aus_now().date().isoformat()
    usage = {"date": today, "hits": 0, "limit": 2000}
    if USAGE_FILE.exists():
        try:
            data = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
            if data.get("date") == today:
                usage = data
        except (json.JSONDecodeError, OSError):
            pass
    # On ephemeral runners (GitHub Actions), seed hit count from live_state.json if same day
    prev = load_prev_state()
    prev_updated = str(prev.get("updatedAt", ""))
    if prev_updated.startswith(today):
        prev_hits = prev.get("dailyHitsUsed")
        if isinstance(prev_hits, int) and prev_hits > usage.get("hits", 0):
            usage["hits"] = prev_hits
    return usage


def save_usage(usage: dict) -> None:
    USAGE_FILE.write_text(json.dumps(usage, indent=2), encoding="utf-8")


def effective_daily_cap(usage: dict) -> int:
    api_limit = usage.get("limit", 2000)
    if not isinstance(api_limit, int) or api_limit <= 0:
        api_limit = 2000
    return min(DAILY_HIT_CAP, max(0, api_limit - 200))


def can_ping(usage: dict, needed: int = 1) -> bool:
    today = aus_now().date().isoformat()
    if usage.get("date") != today:
        usage["date"] = today
        usage["hits"] = 0
    return (usage["hits"] + needed) <= effective_daily_cap(usage)


def api_get(endpoint: str, params: dict, usage: dict) -> dict | None:
    cap = effective_daily_cap(usage)
    if not can_ping(usage, 1):
        print(f"[{aus_now():%H:%M:%S}] Daily cap ({cap}) reached — skipping {endpoint}")
        return None

    query = urllib.parse.urlencode(params)
    url = f"{BASE_URL}/{endpoint}?{query}"
    usage["hits"] += 1
    save_usage(usage)

    req = urllib.request.Request(url, headers={"User-Agent": "CricketScoreboardPoller/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        print(f"[{aus_now():%H:%M:%S}] API error ({endpoint}): {exc}")
        return None

    api_info = payload.get("info") or {}
    if isinstance(api_info.get("hitsLimit"), int) and api_info["hitsLimit"] > 0:
        usage["limit"] = api_info["hitsLimit"]
    if isinstance(api_info.get("hitsToday"), int):
        usage["hits"] = max(usage["hits"], api_info["hitsToday"])
    save_usage(usage)

    if payload.get("status") != "success":
        print(f"[{aus_now():%H:%M:%S}] API non-success ({endpoint}): {payload.get('reason', payload)}")
        return None
    return payload


def parse_hhmm(value: str) -> dt.time:
    hh, mm = map(int, value.split(":"))
    return dt.time(hh, mm)


def in_play_hours(now: dt.datetime, start_t: dt.time, end_t: dt.time) -> bool:
    cur = now.time()
    if start_t <= end_t:
        return start_t <= cur <= end_t
    return cur >= start_t or cur <= end_t


def find_australian_test(api_key: str, usage: dict) -> dict | None:
    res = api_get("cricScore", {"apikey": api_key}, usage)
    if not res:
        return None
    for m in res.get("data") or []:
        if str(m.get("matchType", "")).lower() != "test":
            continue
        if str(m.get("ms", "")).lower() != "live":
            continue
        t1 = str(m.get("t1", "")).lower()
        t2 = str(m.get("t2", "")).lower()
        if "australia" in t1 or "australia" in t2:
            # Skip Women's / A-team unless no senior men's match; match Australia [AUS]
            if "women" in t1 or "women" in t2:
                continue
            return {
                "id": m.get("id"),
                "name": f"{m.get('t1')} vs {m.get('t2')}",
            }
    return None


def compute_chase_state(info: dict) -> dict:
    scores = info.get("score") or []
    teams = info.get("teams") or ["AUSTRALIA", "OPPONENT"]
    status_str = str(info.get("status", ""))
    if not scores:
        return {
            "batTeam": str(teams[0]).upper(),
            "bowlTeam": str(teams[1] if len(teams) > 1 else "OPPONENT").upper(),
            "runs": 0,
            "wickets": 0,
            "overs": "0.0",
            "target": 250,
        }

    latest = scores[-1]
    latest_inn_head = str(latest.get("inning", "")).split(",")[0].lower()
    bat_team = next((t for t in teams if t.lower() in latest_inn_head), teams[0])
    bowl_team = next((t for t in teams if t != bat_team), "OPPONENT")
    runs = int(latest.get("r", 0))
    wickets = int(latest.get("w", 0))

    # Prefer exact "need X runs" from status if present
    import re
    target = 250
    need_match = re.search(r"need\s+(\d+)\s+runs?", status_str, re.IGNORECASE)
    if need_match:
        target = runs + int(need_match.group(1))
    elif len(scores) >= 3:
        bat_prev = sum(
            int(s.get("r", 0))
            for s in scores[:-1]
            if bat_team.lower() in str(s.get("inning", "")).split(",")[0].lower()
        )
        bowl_total = sum(
            int(s.get("r", 0))
            for s in scores[:-1]
            if bat_team.lower() not in str(s.get("inning", "")).split(",")[0].lower()
        )
        calc_target = bowl_total - bat_prev + 1
        if calc_target > 0:
            target = calc_target

    return {
        "batTeam": str(bat_team).upper(),
        "bowlTeam": str(bowl_team).upper(),
        "runs": runs,
        "wickets": wickets,
        "overs": str(latest.get("o", "0.0")),
        "target": target,
    }


def normalize_bbb(bbb_payload: dict, bat_team: str) -> list[dict]:
    raw = (bbb_payload.get("data") or {}).get("bbb") or []
    if not raw:
        return []

    # Filter to latest inning matching batting team if inning labels exist
    inn_vals = [str(b.get("inning", "")) for b in raw if b.get("inning")]
    target_inn = None
    for inn in reversed(inn_vals):
        if bat_team.lower() in inn.lower():
            target_inn = inn
            break

    balls = []
    for b in raw:
        if target_inn and str(b.get("inning", "")) != target_inn:
            continue
        runs = int(b.get("runs", 0)) + int(b.get("extras", 0))
        is_wicket = bool(b.get("wicket", False) or b.get("isWicket", False))
        extra_type = str(b.get("extraType", "") or b.get("extrasType", "")).lower()
        legal = extra_type not in ("wide", "wd", "noball", "nb", "no ball")

        if is_wicket:
            label = "W"
        elif extra_type in ("wide", "wd"):
            label = "wd"
        elif extra_type in ("noball", "nb", "no ball"):
            label = "nb"
        elif runs == 0:
            label = "•"
        else:
            label = str(runs)

        balls.append({"runs": runs, "legal": legal, "wicket": is_wicket, "label": label})
    return balls


def _extract_player_name(val) -> str:
    if isinstance(val, dict):
        return str(val.get("name", "")).strip()
    return str(val or "").strip()


def normalize_scorecard(info: dict) -> list[dict]:
    raw_cards = info.get("scorecard") or []
    cards = []
    for inn in raw_cards:
        batting = []
        last_wicket = ""
        for b in inn.get("batting") or []:
            name = _extract_player_name(b.get("batsman"))
            dismissal = str(b.get("dismissal-text") or b.get("dismissal") or "").strip()
            dis_lower = dismissal.lower()
            not_out = (not dismissal) or ("not out" in dis_lower) or ("batting" in dis_lower)
            if dismissal and not not_out:
                last_wicket = f"{name} {b.get('r', 0)} ({b.get('b', 0)})"
            batting.append({
                "name": name,
                "dismissal": dismissal or "not out",
                "r": int(b.get("r", 0) or 0),
                "b": int(b.get("b", 0) or 0),
                "fours": int(b.get("4s", 0) or 0),
                "sixes": int(b.get("6s", 0) or 0),
                "sr": float(b.get("sr", 0) or 0),
                "notOut": not_out,
            })

        fow = inn.get("fow") or []
        if isinstance(fow, list) and fow:
            last_fow = fow[-1]
            if isinstance(last_fow, dict):
                fow_name = _extract_player_name(last_fow.get("batsman"))
                fow_score = last_fow.get("score", "")
                if fow_score:
                    last_wicket = f"{fow_score} {fow_name}".strip()
            elif isinstance(last_fow, str) and last_fow.strip():
                last_wicket = last_fow.strip()

        bowling = []
        for bw in inn.get("bowling") or []:
            bowling.append({
                "name": _extract_player_name(bw.get("bowler")),
                "o": str(bw.get("o", "0")),
                "m": int(bw.get("m", 0) or 0),
                "r": int(bw.get("r", 0) or 0),
                "w": int(bw.get("w", 0) or 0),
                "eco": float(bw.get("eco", 0) or 0),
            })

        raw_ex = inn.get("extras") or {}
        if isinstance(raw_ex, dict):
            ex_total = int(raw_ex.get("r", raw_ex.get("total", 0)) or 0)
            parts = []
            for k in ("b", "lb", "w", "nb", "p"):
                v = raw_ex.get(k)
                if v:
                    parts.append(f"{k} {v}")
            ex_text = ", ".join(parts)
        else:
            ex_total = 0
            ex_text = str(raw_ex)

        cards.append({
            "inning": str(inn.get("inning", "")),
            "batting": batting,
            "bowling": bowling,
            "extras": {"total": ex_total, "text": ex_text},
            "lastWicket": last_wicket,
        })
    return cards


def normalize_innings(info: dict) -> list[dict]:
    out = []
    for s in info.get("score") or []:
        out.append({
            "inning": str(s.get("inning", "")),
            "r": int(s.get("r", 0) or 0),
            "w": int(s.get("w", 0) or 0),
            "o": str(s.get("o", "0.0")),
        })
    return out


def write_live_state(state: dict) -> None:
    tmp = OUTPUT_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    tmp.replace(OUTPUT_FILE)


def meaningful_state_diff(prev: dict, cur: dict) -> bool:
    keys = (
        "matchId",
        "runs",
        "wickets",
        "overs",
        "target",
        "statusText",
        "matchEnded",
        "innings",
        "scorecard",
        "balls",
    )
    return any(prev.get(k) != cur.get(k) for k in keys)


def main() -> None:
    parser = argparse.ArgumentParser(description="Poll CricketData.org for Australian Test matches.")
    parser.add_argument("--start", default="10:00", help="Play hours start HH:MM AEST/AEDT (default 10:00)")
    parser.add_argument("--end", default="18:30", help="Play hours end HH:MM AEST/AEDT (default 18:30)")
    parser.add_argument("--day-night", action="store_true", help="Use Adelaide D/N hours (14:00–22:30)")
    parser.add_argument("--interval", type=int, default=45, help="Poll interval seconds (default 45)")
    parser.add_argument("--match-id", default="", help="Optional specific CricketData match UUID")
    parser.add_argument("--once", action="store_true", help="Run a single poll cycle and exit cleanly")
    args = parser.parse_args()

    start_t = parse_hhmm("14:00" if args.day_night else args.start)
    end_t = parse_hhmm("22:30" if args.day_night else args.end)
    interval = max(30, args.interval)

    api_key = load_api_key()
    usage = load_usage()
    prev_state = load_prev_state()
    match_id = args.match_id.strip() or None
    if not match_id and prev_state.get("matchId") and not prev_state.get("matchEnded", False):
        match_id = str(prev_state["matchId"])
    last_discovery = 0.0

    cap = effective_daily_cap(usage)
    print(
        f"Poller started | Play window {start_t:%H:%M}-{end_t:%H:%M} (Australia/Sydney) | "
        f"Interval {interval}s | Cap {cap}/day (hard {DAILY_HIT_CAP}) | Used today: {usage['hits']}"
        f"{' | Mode: once' if args.once else ''}"
    )

    while True:
        now = aus_now()
        if not in_play_hours(now, start_t, end_t):
            print(f"[{now:%H:%M:%S}] Outside play hours ({start_t:%H:%M}-{end_t:%H:%M})")
            if args.once:
                raise SystemExit(2)
            time.sleep(60)
            continue

        cap = effective_daily_cap(usage)
        if not can_ping(usage, 1):
            print(f"[{now:%H:%M:%S}] Daily hit cap ({cap}) reached")
            if args.once:
                raise SystemExit(2)
            time.sleep(300)
            continue

        # Discover Australian Test match if not pinned (re-check every 15m if none found)
        if not match_id or (not args.once and time.time() - last_discovery > 900 and not OUTPUT_FILE.exists()):
            m = find_australian_test(api_key, usage)
            last_discovery = time.time()
            if m:
                match_id = m["id"]
                print(f"[{now:%H:%M:%S}] Found match: {m.get('name')} ({match_id})")
            else:
                print(f"[{now:%H:%M:%S}] No active Australian Test found")
                if args.once:
                    return
                time.sleep(300)
                continue

        # Single-call scorecard polling first; fall back to match_info if unavailable
        info_res = api_get("match_scorecard", {"apikey": api_key, "id": match_id}, usage)
        info = (info_res or {}).get("data") or {}
        if not info_res or not info.get("score"):
            if can_ping(usage, 1):
                fallback_res = api_get("match_info", {"apikey": api_key, "id": match_id}, usage)
                if fallback_res and fallback_res.get("data"):
                    info_res = fallback_res
                    info = fallback_res.get("data") or {}

        if not info_res or not info:
            if args.once:
                return
            time.sleep(interval)
            continue

        chase = compute_chase_state(info)
        innings = normalize_innings(info)
        scorecard = normalize_scorecard(info)

        balls = []
        if info.get("bbbEnabled") is True and usage["hits"] < 1200 and can_ping(usage, 1):
            bbb_res = api_get("match_bbb", {"apikey": api_key, "id": match_id}, usage)
            if bbb_res:
                balls = normalize_bbb(bbb_res, chase["batTeam"])

        # Preserve snapshot worm points when bbbEnabled is false
        prev_state = load_prev_state()
        snapshots = []
        if prev_state.get("matchId") == match_id:
            snapshots = prev_state.get("snapshots") or []
        snap = {"overs": chase["overs"], "runs": chase["runs"], "wickets": chase["wickets"]}
        if not snapshots or snapshots[-1] != snap:
            snapshots.append(snap)

        out = {
            "updatedAt": now.isoformat(timespec="seconds"),
            "matchId": match_id,
            "matchName": info.get("name", "Australian Test Match"),
            "venue": info.get("venue", ""),
            "statusText": info.get("status", ""),
            "matchEnded": bool(info.get("matchEnded", False)),
            "dailyHitsUsed": usage["hits"],
            "dailyHitCap": effective_daily_cap(usage),
            **chase,
            "innings": innings,
            "scorecard": scorecard,
            "balls": balls,
            "snapshots": snapshots,
        }

        if args.once and prev_state and not meaningful_state_diff(prev_state, out):
            print(
                f"[{now:%H:%M:%S}] No score/status change ({chase['batTeam']} {chase['runs']}-{chase['wickets']} "
                f"{chase['overs']} ov) — skipping write | Hits today: {usage['hits']}/{out['dailyHitCap']}"
            )
            return

        write_live_state(out)
        print(
            f"[{now:%H:%M:%S}] {chase['batTeam']} {chase['runs']}-{chase['wickets']} "
            f"({chase['overs']} ov) | Target {chase['target']} | "
            f"Cards: {len(scorecard)} | Hits today: {usage['hits']}/{out['dailyHitCap']}"
        )

        if args.once:
            if out["matchEnded"]:
                print(f"[{now:%H:%M:%S}] Match ended — stopping loop.")
                raise SystemExit(2)
            return

        if out["matchEnded"]:
            print(f"[{now:%H:%M:%S}] Match ended — stopping poller.")
            break

        time.sleep(interval)


if __name__ == "__main__":
    main()
