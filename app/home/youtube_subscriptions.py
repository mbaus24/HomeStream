"""Read-only local feed from the projector's Invidious subscriptions."""
import json
from pathlib import Path
import re
from threading import Lock
from time import monotonic
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

ORIGIN = "http://192.168.1.10:8773"
ROUTE = "/api/youtube/subscriptions"
VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")
CHANNEL = re.compile(r"UC[A-Za-z0-9_-]{22}")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Subscriptions:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = Lock()
        self.until = 0.0
        self.cached = None
        self.opener = build_opener(NoRedirect())

    def request(self, path, headers):
        with self.opener.open(Request(ORIGIN + path, headers=headers), timeout=4) as response:
            return json.loads(response.read(2_000_000))

    def get(self):
        with self.lock:
            if monotonic() < self.until:
                return self.cached
            token = self.path.read_text(encoding="ascii").strip()
            headers = {"Accept": "application/json", "Authorization": "Bearer " + quote(token, safe="")}
            feed = self.request("/api/v1/auth/feed?max_results=100", headers)
            channels = self.request("/api/v1/auth/subscriptions", headers)
            fields = ("videoId", "authorId", "title", "author", "published", "lengthSeconds", "type")
            videos = [item for key in ("videos", "notifications") for item in feed.get(key, [])
                      if VIDEO.fullmatch(item.get("videoId", ""))]
            self.cached = {
                "videos": [{key: item[key] for key in fields if key in item} for item in videos],
                "channels": [{"author": item["author"], "authorId": item["authorId"]} for item in channels
                             if CHANNEL.fullmatch(item.get("authorId", "")) and item.get("author")],
            }
            self.until = monotonic() + 120
            return self.cached
