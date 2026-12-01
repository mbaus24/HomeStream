"""Direct playback with the current Jellyfin user's access."""
import math
import re
import secrets
import time
from threading import Lock
from urllib.parse import quote, urlencode
from urllib.request import Request, HTTPRedirectHandler, build_opener

import catalog

EVENTS = {"start": "/Sessions/Playing", "progress": "/Sessions/Playing/Progress",
          "stop": "/Sessions/Playing/Stopped"}
RANGE = re.compile(r"bytes=(?:\d+-\d*|-\d+)")
TTL = 12 * 3600


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(NoRedirect())


def prepare(session, item):
    query = urlencode({"userId": session["user"]})
    detail = catalog.jellyfin(f"/Items/{item}?" + query, session)
    if detail.get("Type") not in ("Movie", "Episode"):
        return 404, {"state": "missing"}
    info = catalog.jellyfin(f"/Items/{item}/PlaybackInfo", session, {
        "UserId": session["user"], "EnableDirectPlay": True,
        "EnableDirectStream": False, "EnableTranscoding": False,
        "AutoOpenLiveStream": False,
    })
    sources = [s for s in (info.get("MediaSources") or [])
               if s.get("Protocol") == "File" and s.get("SupportsDirectPlay")
               and not s.get("IsRemote") and s.get("Id")]
    if not sources:
        return 422, {"state": "direct-unavailable"}
    src = sources[0]
    subtitles = {}
    for track in src.get("MediaStreams") or []:
        index = track.get("Index")
        if (track.get("Type") == "Subtitle" and track.get("IsTextSubtitleStream")
                and type(index) is int and 0 <= index <= 999):
            subtitles[index] = {
                "index": index, "label": track.get("DisplayTitle") or track.get("Title")
                or track.get("Language") or f"Sous-titres {index}",
                "language": track.get("Language") or "und",
            }
    key = secrets.token_urlsafe(24)
    play = {
        "item": item, "source": src["Id"], "jellyfin": info.get("PlaySessionId"),
        "limit": src.get("RunTimeTicks") or detail.get("RunTimeTicks"), "lock": Lock(),
        "until": time.monotonic() + TTL, "state": "new", "subtitles": subtitles,
    }
    with catalog.LOCK:
        plays = session.setdefault("plays", {})
        for old in list(plays):
            if plays[old]["until"] <= time.monotonic() or plays[old]["state"] == "stopped":
                del plays[old]
        if len(plays) >= 8:
            return 429, {"state": "busy"}
        plays[key] = play
    return 200, {
        "key": key, "name": detail["Name"],
        "position": (detail.get("UserData") or {}).get("PlaybackPositionTicks", 0),
        "container": src.get("Container"),
        "stream": "/api/jellyfin/stream?" + urlencode({"play": key}),
        "subtitles": [
            dict(track, url="/api/jellyfin/subtitle?" + urlencode({"play": key, "index": index}))
            for index, track in subtitles.items()
        ],
    }


def lookup(session, key):
    with catalog.LOCK:
        play = session.get("plays", {}).get(key)
        if play and play["until"] > time.monotonic() and play["state"] != "stopped":
            return play
    return None


def stream(session, play, partial, head=False):
    args = {"static": "true", "mediaSourceId": play["source"]}
    if play["jellyfin"]:
        args["playSessionId"] = play["jellyfin"]
    token = session["token"]
    headers = {"Authorization": 'MediaBrowser Token="%s", Client="HomeStream", '
                               'Device="VIDAA", DeviceId="%s", Version="0.1.0"'
                               % (token, session["device"])}
    if partial:
        headers["Range"] = partial
    request = Request(catalog.BASE + f'/Videos/{play["item"]}/stream?' + urlencode(args),
                      headers=headers, method="HEAD" if head else "GET")
    return OPENER.open(request, timeout=15)


def subtitle(session, play, index):
    source = quote(play["source"], safe="")
    path = f'/Videos/{play["item"]}/{source}/Subtitles/{index}/Stream.vtt'
    request = Request(catalog.BASE + path,
                      headers={"Authorization": 'MediaBrowser Token="%s", Client="HomeStream", '
                                                'Device="VIDAA", DeviceId="%s", Version="0.1.0"'
                                                % (session["token"], session["device"]),
                               "Accept": "text/vtt"})
    with OPENER.open(request, timeout=8) as response:
        data = response.read(4 * 1024 * 1024 + 1)
    if len(data) > 4 * 1024 * 1024 or not re.match(rb"^(?:\xef\xbb\xbf)?WEBVTT(?:[ \t\r\n]|$)", data):
        raise ValueError("Invalid WebVTT response")
    return data


def report(session, play, event, seconds, paused):
    if event not in EVENTS or not math.isfinite(seconds) or not 0 <= seconds < 86400:
        return 400, {"state": "invalid"}
    ticks = round(seconds * 10_000_000)
    ticks = min(ticks, play["limit"]) if play["limit"] else ticks
    with play["lock"]:
        if play["state"] == "stopped":
            return 200, {"state": "stopped"}
        if event == "start" and play["state"] != "new":
            event = "progress"
        if play["state"] == "new" and event != "start":
            return 409, {"state": "not-started"}
        payload = {
            "ItemId": play["item"], "MediaSourceId": play["source"], "PlayMethod": "DirectPlay",
            "PositionTicks": ticks, "CanSeek": True, "IsPaused": paused,
        }
        if play["jellyfin"]:
            payload["PlaySessionId"] = play["jellyfin"]
        catalog.jellyfin(EVENTS[event], session, payload)
        play["state"] = "stopped" if event == "stop" else "playing"
    return 200, {"state": "saved"}
