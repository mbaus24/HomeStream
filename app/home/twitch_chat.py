"""Public Twitch emotes and optional LAN favorites for the Privch salon."""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import json
from pathlib import Path
import re
from time import monotonic
from urllib.request import HTTPRedirectHandler, Request, build_opener

ORIGIN = "http://192.168.1.10:8774"
EMOTES = "/api/twitch/emotes/"
IMAGES = "/api/twitch/emote-image/"
FAVORITES = "/api/twitch/favorites"
LOGIN = re.compile(r"[a-z0-9_]{1,25}")
CODE = re.compile(r"[^\s<>&]{1,60}")
PROVIDERS = {
    "7tv": (re.compile(r"[A-Za-z0-9]{20,32}"), "https://cdn.7tv.app/emote/{}/2x.webp"),
    "bttv": (re.compile(r"[0-9a-f]{24}"), "https://cdn.betterttv.net/emote/{}/2x"),
    "ffz": (re.compile(r"[0-9]{1,12}"), "https://cdn.frankerfacez.com/emote/{}/1"),
}
IMAGE_TYPES = {"image/png", "image/gif", "image/jpeg", "image/webp", "image/avif"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(NoRedirect())


def get_json(uri):
    with OPENER.open(Request(uri, headers={"Accept": "application/json"}), timeout=5) as response:
        return json.loads(response.read(2_000_000))


@lru_cache(maxsize=256)
def catalog(provider, user, _bucket):
    if provider == "7tv":
        base = "https://api.7tv.app/v3/"
        if user:
            data = get_json(base + "users/twitch/" + user)
            rows = (data.get("emote_set") or {}).get("emotes", [])
        else:
            rows = get_json(base + "emote-sets/global").get("emotes", [])
        return [(row.get("name"), str(row.get("id"))) for row in rows]
    if provider == "bttv":
        base = "https://api.betterttv.net/3/cached/"
        if user:
            data = get_json(base + "users/twitch/" + user)
            rows = data.get("channelEmotes", []) + data.get("sharedEmotes", [])
        else:
            rows = get_json(base + "emotes/global")
        return [(row.get("code"), str(row.get("id"))) for row in rows]
    base = "https://api.frankerfacez.com/v1/"
    data = get_json(base + ("room/id/" + user if user else "set/global"))
    sets = data.get("sets", {})
    ids = [data.get("room", {}).get("set")] if user else data.get("default_sets", [])
    rows = [row for key in ids for row in sets.get(str(key), {}).get("emoticons", [])]
    return [(row.get("name"), str(row.get("id"))) for row in rows]


@lru_cache(maxsize=128)
def channel_id(login, _bucket):
    value = str((get_json(ORIGIN + "/api/user/" + login).get("data") or {}).get("id"))
    return value if re.fullmatch(r"[0-9]{1,16}", value) else ""


def get_emotes(login):
    bucket = int(monotonic() // 900)
    try:
        user = channel_id(login, bucket)
    except (OSError, ValueError, TypeError, AttributeError):
        user = ""
    emotes = {}
    # Global sets are applied before channel sets. Within a tier, 7TV wins a collision.
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = [(provider, pool.submit(catalog, provider, scope, bucket))
                for scope in (["", user] if user else [""])
                for provider in ("ffz", "bttv", "7tv")]
        for provider, future in jobs:
            try:
                rows = future.result()
            except (OSError, ValueError, TypeError, KeyError, AttributeError):
                continue
            for code, image_id in rows:
                if isinstance(code, str) and CODE.fullmatch(code) and PROVIDERS[provider][0].fullmatch(image_id):
                    emotes[code] = {"provider": provider, "id": image_id}
    return emotes


def image(provider, image_id):
    definition = PROVIDERS.get(provider)
    if not definition or not definition[0].fullmatch(image_id):
        return None
    with OPENER.open(definition[1].format(image_id), timeout=5) as response:
        mime = response.headers.get_content_type()
        payload = response.read(500001)
    if mime in IMAGE_TYPES and 0 < len(payload) <= 500000:
        return mime, payload
    return None


def favorites(path):
    if not path:
        return []
    file = Path(path).with_name("twitch-favorites.json")
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [name for name in data if isinstance(name, str) and LOGIN.fullmatch(name)][:400] if isinstance(data, list) else []
