"""Jellyfin user sessions and catalogue for HomeStream."""
import json
import os
import re
import secrets
import sqlite3
import session_store
import time
from http.cookies import SimpleCookie, CookieError
from threading import Lock
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = os.environ.get("HOMESTREAM_JELLYFIN_URL", "http://192.168.1.10:8096").rstrip("/")
COOKIE = os.environ.get("HOMESTREAM_COOKIE_NAME", "homestream_session")
PENDING_SECONDS = 300
SESSION_SECONDS = 43200
LOCK = Lock()
SESSIONS = session_store.load()
ID = re.compile(r"[0-9a-fA-F]{32}")


def jellyfin(path, session, payload=None):
    headers = {
        "Accept": "application/json",
    }
    token = session.get("token")
    device = session["device"]
    if token:
        headers["Authorization"] = (
            'MediaBrowser Token="%s", Client="HomeStream", Device="VIDAA", '
            'DeviceId="%s", Version="0.1.0"' % (token, device)
        )
    else:
        headers["Authorization"] = (
            'MediaBrowser Client="HomeStream", Device="VIDAA", '
            'DeviceId="%s", Version="0.1.0"' % device
        )
    data = None
    if payload is not None:
        data = json.dumps(payload).encode()
        headers["Content-Type"] = "application/json"
    with urlopen(Request(BASE + path, data, headers), timeout=5) as response:
        raw = response.read(2_000_000)
    return json.loads(raw) if raw else None


def session_id(cookie):
    try:
        value = SimpleCookie(cookie).get(COOKIE)
        return value.value if value else ""
    except CookieError:
        return ""


def get_session(key):
    with LOCK:
        session = SESSIONS.get(key)
        if session and session["until"] > time.monotonic():
            return session
        SESSIONS.pop(key, None)
    return None


def cookie(key, lifetime):
    return f"{COOKIE}={key}; Path=/; HttpOnly; SameSite=Strict; Max-Age={lifetime}"


def start(key):
    previous = get_session(key)
    if previous:
        if previous.get("token"):
            return 200, {"state": "ready"}, None
        if previous.get("code"):
            return 200, {"state": "pending", "code": previous["code"]}, None

    session = {"device": secrets.token_hex(16), "until": time.monotonic() + PENDING_SECONDS}
    key = secrets.token_urlsafe(32)
    with LOCK:
        now = time.monotonic()
        for old in list(SESSIONS):
            if SESSIONS[old]["until"] <= now:
                del SESSIONS[old]
        if len(SESSIONS) >= 32:
            return 429, {"state": "busy"}, None
        SESSIONS[key] = session
    try:
        response = jellyfin("/QuickConnect/Initiate", session, {})
        with LOCK:
            session.update(secret=response["Secret"], code=response["Code"])
    except Exception:
        with LOCK:
            SESSIONS.pop(key, None)
        raise
    return 200, {"state": "pending", "code": session["code"]}, cookie(key, PENDING_SECONDS)


def poll(key, session):
    if not session:
        return 401, {"state": "expired"}, None
    if session.get("token"):
        return 200, {"state": "ready"}, None
    with LOCK:
        if session.get("checking"):
            return 200, {"state": "pending"}, None
        session["checking"] = True
    try:
        query = urlencode({"Secret": session["secret"]})
        try:
            result = jellyfin("/QuickConnect/Connect?" + query, session)
        except HTTPError as error:
            if error.code in (401, 404):
                with LOCK:
                    SESSIONS.pop(key, None)
                return 401, {"state": "expired"}, cookie("", 0)
            raise
        if not result.get("Authenticated"):
            return 200, {"state": "pending"}, None
        account = jellyfin("/Users/AuthenticateWithQuickConnect", session, {"Secret": session["secret"]})
        with LOCK:
            if SESSIONS.get(key) is not session:
                return 401, {"state": "expired"}, cookie("", 0)
            approved = {
                "device": session["device"], "token": account["AccessToken"],
                "user": account["User"]["Id"], "until": time.monotonic() + SESSION_SECONDS,
            }
            try:
                session_store.save(key, approved, SESSION_SECONDS)
            except (sqlite3.Error, OSError):
                SESSIONS.pop(key, None)
                try:
                    jellyfin("/Sessions/Logout", approved, {})
                except OSError:
                    pass
                return 503, {"state": "storage-error"}, cookie("", 0)
            session.update(approved)
            session.pop("secret", None)
            session.pop("code", None)
        return 200, {"state": "ready"}, cookie(key, SESSION_SECONDS)
    finally:
        with LOCK:
            session.pop("checking", None)


def valid_item(item):
    return ID.fullmatch(item.get("Id", "").replace("-", ""))


def compact(item):
    viewer = item.get("UserData") or {}
    return {"id": item["Id"], "name": item["Name"], "type": item.get("Type"),
            "series": item.get("SeriesName"), "year": item.get("ProductionYear"),
            "number": item.get("IndexNumber"), "position": viewer.get("PlaybackPositionTicks", 0),
            "played": bool(viewer.get("Played"))}


def items(session, path, **params):
    params.update(userId=session["user"], limit=16, enableTotalRecordCount="false")
    result = jellyfin(path + "?" + urlencode(params), session)
    return [compact(item) for item in result["Items"] if valid_item(item)]


def series(session, query):
    series_id = query.get("id", [""])[0].replace("-", "")
    season_id = query.get("season", [""])[0].replace("-", "")
    offset = query.get("page", ["0"])[0]
    if not ID.fullmatch(series_id) or (season_id and not ID.fullmatch(season_id)):
        return 400, {"state": "invalid"}
    if not re.fullmatch(r"[0-9]{1,3}", offset):
        return 400, {"state": "invalid"}
    page = int(offset)
    user = urlencode({"userId": session["user"]})
    details = jellyfin(f"/Items/{series_id}?" + user, session)
    if details.get("Type") != "Series":
        return 404, {"state": "missing"}
    params = {"userId": session["user"], "enableImages": "false", "isMissing": "false"}
    seasons = jellyfin(f"/Shows/{series_id}/Seasons?" + urlencode(params), session)
    listing = [compact(item) for item in seasons["Items"] if valid_item(item)]
    result = {"name": details["Name"], "items": listing, "page": 0, "more": False}
    if not season_id:
        return 200, result
    selected = next((season for season in listing if season["id"].replace("-", "") == season_id), None)
    if not selected:
        return 404, {"state": "missing"}
    size = 24
    params.update(seasonId=season_id, startIndex=size * page, limit=size + 1)
    episodes = jellyfin(f"/Shows/{series_id}/Episodes?" + urlencode(params), session)
    result.update(season=selected["name"], page=page, more=len(episodes["Items"]) > size,
                  items=[compact(item) for item in episodes["Items"][:size] if valid_item(item)])
    return 200, result


def handle(method, path, query, key):
    session = get_session(key)
    if (method, path) == ("POST", "/api/jellyfin/start"):
        return start(key)
    if (method, path) == ("POST", "/api/jellyfin/poll"):
        return poll(key, session)
    if (method, path) == ("POST", "/api/jellyfin/logout"):
        with LOCK:
            if session and session.get("token"):
                session_store.remove(key)
            SESSIONS.pop(key, None)
        if session and session.get("token"):
            try:
                jellyfin("/Sessions/Logout", session, {})
            except OSError:
                pass
        return 200, {"state": "signed-out"}, cookie("", 0)
    if method != "GET" or path not in ("/api/jellyfin/catalog", "/api/jellyfin/series"):
        return 404, {"state": "missing"}, None
    if not session or not session.get("token"):
        return 401, {"state": "signed-out"}, None
    search = query.get("q", [""])[0][:100].strip()
    try:
        if path == "/api/jellyfin/series":
            code, payload = series(session, query)
            return code, payload, None
        if search:
            return 200, {"results": items(session, "/Items", recursive="true",
                                          includeItemTypes="Movie,Series", searchTerm=search)}, None
        return 200, {
            "resume": items(session, f"/Users/{session['user']}/Items/Resume", mediaTypes="Video"),
            "movies": items(session, "/Items", recursive="true", includeItemTypes="Movie",
                            sortBy="DateCreated", sortOrder="Descending"),
            "series": items(session, "/Items", recursive="true", includeItemTypes="Series",
                            sortBy="DateCreated", sortOrder="Descending"),
        }, None
    except HTTPError as error:
        if path == "/api/jellyfin/series" and error.code in (403, 404):
            return 404, {"state": "missing"}, None
        if error.code in (401, 403):
            with LOCK:
                session_store.remove(key)
                SESSIONS.pop(key, None)
            return 401, {"state": "signed-out"}, cookie("", 0)
        raise
