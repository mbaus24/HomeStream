import http.server
from datetime import datetime, timezone
import io
import json
import os
from urllib.parse import urlsplit, parse_qs, urlencode
import catalog
import playback
import service_health
import youtube_share
import twitch_chat
import youtube_subscriptions
import socket
import shutil
import sqlite3
from urllib.error import HTTPError
import pathlib
import subprocess
import sys
import threading

HERE = pathlib.Path(__file__).resolve().parent
BIND = os.environ.get("HOMESTREAM_BIND", "192.168.1.10")
PUBLIC_ORIGIN = os.environ.get("HOMESTREAM_ORIGIN")
PROJECTOR = "192.168.1.20"
REMOTE = HERE / "hs_remote.py"
SHARE_PATH = os.environ.get("HOMESTREAM_SHARE_STATE")
SHARE = youtube_share.PhonePairing(SHARE_PATH) if SHARE_PATH else None
SUBSCRIPTIONS = youtube_subscriptions.Subscriptions(pathlib.Path(SHARE_PATH).with_name("invidious-subscriptions.token")) if SHARE_PATH else None
SHARE_ROUTES = ("/api/share/pair", "/api/share/youtube")
APPS = {
    "/api/live/free-tv": "2527",
    "/api/live/molotov": "287",
    "/api/live/prime-video": "2",
}
STATIC = { "/screen.css": "screen.css", "/remote.js": "remote.js", "/catalog": "catalog.html", "/catalog.js": "catalog.js", "/player": "player.html", "/player.js": "player.js", "/series": "series.html", "/series.js": "series.js"}
STATIC.update({"/status": "status.html", "/status.js": "status.js", "/share-phone.js": "share-phone.js", "/lancer-salon": "launch-salon.html", "/partage-android.apk": "HomeStream-Partage.apk"})
ART_NAMES = ('jellyfin', 'immich', 'free-tv', 'molotov', 'invidious', 'privch')
STATIC.update({f'/art/{name}.webp': f'art/{name}.webp' for name in ART_NAMES})
SALON_ROUTE = "/api/live/salon"
SALON_HOME = "/?salon=1&direct=1"
LAUNCH_LOCK = threading.Lock()
WEB_MODULES = {
    "invidious": ("YouTube", "http://192.168.1.10:8773/salon.html?v=abonnements-lan"),
    "privch": ("Twitch", "http://192.168.1.10:8774/salon.html?v=favoris"),
}
ENABLED_MODULES = {
    module.strip() for module in os.environ.get("HOMESTREAM_WEB_MODULES", "").split(",")
    if module.strip()
}
if ENABLED_MODULES - WEB_MODULES.keys():
    raise SystemExit("HOMESTREAM_WEB_MODULES : utiliser invidious et/ou privch")


def web_modules_html():
    links = [
        f'<a class="tile-{key}" data-service="{key}" href="{url}">{name}</a>'
        for key, (name, url) in WEB_MODULES.items() if key in ENABLED_MODULES
    ]
    if not links:
        return ""
    return ('<section aria-labelledby="streaming"><h2 id="streaming">Vidéos en ligne</h2>'
            '<div class="cards">' + "".join(links) + "</div></section>")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webp": "image/webp",
        ".apk": "application/vnd.android.package-archive",
    }
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def log_request(self, code="-", size="-"):
        path = urlsplit(self.path).path
        if path.startswith(twitch_chat.IMAGES):
            path = twitch_chat.IMAGES
        elif path.startswith(twitch_chat.EMOTES):
            path = twitch_chat.EMOTES
        known = path in STATIC or path in APPS or path in (SALON_ROUTE, youtube_subscriptions.ROUTE, twitch_chat.EMOTES, twitch_chat.IMAGES, twitch_chat.FAVORITES,
            "/", "/health", "/api/services/status", "/envoyer", *SHARE_ROUTES, "/api/jellyfin/catalog", "/api/jellyfin/series",
            "/api/jellyfin/start", "/api/jellyfin/poll", "/api/jellyfin/logout",
            "/api/jellyfin/prepare", "/api/jellyfin/progress",
            "/api/jellyfin/stream", "/api/jellyfin/subtitle",
        )
        entry = {
            "at": datetime.now(timezone.utc).isoformat(), "method": self.command,
            "path": path if known else "[autre]", "status": code,
        }
        print(json.dumps(entry), file=sys.stderr, flush=True)

    def log_error(self, format, *args):
        # HTTP status is logged by log_request, without raw user input.
        pass

    def send_head(self):
        target = urlsplit(self.path)
        path = target.path
        if path in ("/", "/envoyer"):
            from_projector = self.client_address[0] == PROJECTOR
            try:
                query = parse_qs(target.query, max_num_fields=16)
            except ValueError:
                query = {}
            if (path == "/" and self.command == "GET" and from_projector
                    and PUBLIC_ORIGIN and query.get("direct") != ["1"]):
                try:
                    referring_host = urlsplit(self.headers.get("Referer", "")).hostname
                except ValueError:
                    referring_host = None
                if referring_host != urlsplit(PUBLIC_ORIGIN).hostname:
                    self.send_response(302)
                    self.send_header("Location", "/lancer-salon")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return None
            tv_home = (
                from_projector
                or any(name in self.headers.get("User-Agent", "").lower() for name in ("vidaa", "hisense", "hbbtv", "smarttv"))
                or query.get("salon") == ["1"]
            )
            if path == "/envoyer":
                if not SHARE or not youtube_share.local(self.client_address[0]):
                    self.send_error(404)
                    return None
                name = "share-tv.html" if from_projector else "share.html"
                template = (HERE / name).read_text(encoding="utf-8")
                if from_projector:
                    code = SHARE.get_code()
                    template = template.replace("__PAIRING_CODE__", code or "Code bloqué")
                    template = template.replace("__PAIRING_QR__", youtube_share.pairing_qr(self.origin(), code) if code else "")
            else:
                template = (HERE / "index.html").read_text(encoding="utf-8")
                template = template.replace("<!-- WEB_MODULES -->", web_modules_html())
                share_link = '<a href="/envoyer">Partager</a>' if SHARE else ''
                template = template.replace("<!-- SHARE_LINK -->", share_link)
                salon_button = '<button type="button" data-app="/api/live/salon">Mode salon</button>' if tv_home else ''
                template = template.replace("<!-- SALON_REOPEN -->", salon_button)
                if tv_home:
                    template = template.replace("launcher-home", "launcher-home launcher-projector")
            page = template.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return io.BytesIO(page)
        if path == "/partage-android.apk" and (not SHARE or not youtube_share.local(self.client_address[0])):
            self.send_error(404)
            return None
        name = STATIC.get(path)
        if name is None:
            self.send_error(404)
            return None
        self.path = "/" + name
        return super().send_head()

    def origin(self):
        return PUBLIC_ORIGIN or f"http://{BIND}:{self.server.server_port}"

    def subscriptions_request(self):
        origin = self.headers.get("Origin")
        if not youtube_share.local(self.client_address[0]) or origin not in (None, youtube_subscriptions.ORIGIN):
            self.send_error(403)
            return
        try:
            if not SUBSCRIPTIONS:
                raise FileNotFoundError
            report = SUBSCRIPTIONS.get()
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            self.send_error(503)
            return
        self.json_response(200, report, cors_origin=origin)

    def twitch_request(self, path):
        origin = self.headers.get("Origin")
        if not youtube_share.local(self.client_address[0]) or origin not in (None, twitch_chat.ORIGIN):
            self.send_error(403)
            return
        if path == twitch_chat.FAVORITES:
            self.json_response(200, {"favorites": twitch_chat.favorites(SHARE_PATH)}, cors_origin=origin)
            return
        if path.startswith(twitch_chat.EMOTES):
            channel = path[len(twitch_chat.EMOTES):]
            if not twitch_chat.LOGIN.fullmatch(channel):
                self.send_error(404)
                return
            self.json_response(200, {"emotes": twitch_chat.get_emotes(channel)}, cors_origin=origin)
            return
        provider, _, image_id = path[len(twitch_chat.IMAGES):].partition("/")
        try:
            image = twitch_chat.image(provider, image_id)
        except OSError:
            image = None
        if not image:
            self.send_error(404)
            return
        mime, payload = image
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "public, max-age=86400")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == twitch_chat.FAVORITES or path.startswith((twitch_chat.EMOTES, twitch_chat.IMAGES)):
            self.twitch_request(path)
            return
        if self.path == youtube_subscriptions.ROUTE:
            self.subscriptions_request()
            return
        if urlsplit(self.path).path == "/api/services/status":
            report = json.dumps(service_health.web_report(), ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(report)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(report)
            return
        if self.path == "/health":
            self.send_response(204)
            self.end_headers()
            return
        if urlsplit(self.path).path == "/api/jellyfin/stream":
            self.media_request()
        elif urlsplit(self.path).path == "/api/jellyfin/subtitle":
            self.subtitle_request()
        elif self.path.startswith("/api/jellyfin/"):
            self.catalog_request()
        else:
            super().do_GET()

    def do_HEAD(self):
        if urlsplit(self.path).path == "/api/jellyfin/stream":
            self.media_request()
        else:
            super().do_HEAD()

    def current_session(self):
        return catalog.get_session(catalog.session_id(self.headers.get("Cookie", "")))

    def media_request(self):
        session = self.current_session()
        if not session or not session.get("token"):
            self.send_error(401)
            return
        try:
            query = parse_qs(urlsplit(self.path).query, max_num_fields=3)
        except ValueError:
            self.send_error(400)
            return
        play = playback.lookup(session, query.get("play", [""])[0])
        if not play:
            self.send_error(404)
            return
        span = self.headers.get("Range")
        if span and (len(span) > 48 or not playback.RANGE.fullmatch(span)):
            self.send_error(400)
            return
        try:
            upstream = playback.stream(session, play, span, self.command == "HEAD")
        except HTTPError as e:
            status = e.code if e.code in (401, 403, 404, 416) else 502
            if status == 416:
                self.send_response(416)
                if e.headers.get("Content-Range"):
                    self.send_header("Content-Range", e.headers["Content-Range"])
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                self.send_error(status)
            e.close()
            return
        except OSError:
            self.send_error(502)
            return
        with upstream:
            self.send_response(upstream.status)
            for header in ("Content-Type", "Content-Length", "Accept-Ranges", "Content-Range"):
                if upstream.headers.get(header):
                    self.send_header(header, upstream.headers[header])
            self.send_header("Cache-Control", "private, no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if self.command != "HEAD":
                try:
                    shutil.copyfileobj(upstream, self.wfile, 128 * 1024)
                except OSError:
                    pass

    def subtitle_request(self):
        session = self.current_session()
        if not session or not session.get("token"):
            self.send_error(401)
            return
        try:
            query = parse_qs(urlsplit(self.path).query, max_num_fields=2)
            index = int(query.get("index", [""])[0])
        except ValueError:
            self.send_error(400)
            return
        play = playback.lookup(session, query.get("play", [""])[0])
        if not play or index not in play["subtitles"]:
            self.send_error(404)
            return
        try:
            data = playback.subtitle(session, play, index)
        except HTTPError as error:
            status = error.code if error.code in (401, 403, 404) else 502
            error.close()
            self.send_error(status)
            return
        except (OSError, ValueError):
            self.send_error(502)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/vtt; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def playback_request(self, path, query):
        if self.command != "POST":
            return 405, {"state": "method"}, None
        session = self.current_session()
        if not session or not session.get("token"):
            return 401, {"state": "signed-out"}, None
        if path == "/api/jellyfin/prepare":
            item = query.get("id", [""])[0].replace("-", "")
            if not catalog.ID.fullmatch(item):
                return 400, {"state": "invalid"}, None
            code, payload = playback.prepare(session, item)
        else:
            play = playback.lookup(session, query.get("play", [""])[0])
            if not play:
                return 404, {"state": "missing"}, None
            try:
                seconds = float(query.get("seconds", [""])[0])
            except ValueError:
                return 400, {"state": "invalid"}, None
            code, payload = playback.report(
                session, play, query.get("event", [""])[0], seconds,
                query.get("paused", ["0"])[0] == "1",
            )
        return code, payload, None

    def catalog_request(self):
        if self.command == "POST":
            origin = self.origin()
            if (self.headers.get("Origin") != origin
                    or self.headers.get("X-HomeStream-Action") != "catalog"
                    or self.headers.get("Content-Length", "0") != "0"
                    or self.headers.get("Transfer-Encoding")):
                self.send_error(403)
                return
        target = urlsplit(self.path)
        try:
            query = parse_qs(target.query, max_num_fields=8)
            if target.path in ("/api/jellyfin/prepare", "/api/jellyfin/progress"):
                code, payload, cookie = self.playback_request(target.path, query)
            else:
                code, payload, cookie = catalog.handle(
                    self.command, target.path, query,
                    catalog.session_id(self.headers.get("Cookie", "")),
                )
        except (OSError, ValueError, KeyError, sqlite3.Error):
            code, payload, cookie = 502, {"state": "unavailable"}, None
        self.json_response(code, payload, cookie)

    def json_response(self, code, payload, cookie=None, *, cors_origin=None):
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if cors_origin:
            self.send_header("Access-Control-Allow-Origin", cors_origin)
        if self.path == youtube_subscriptions.ROUTE:
            self.send_header("Vary", "Origin")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def share_request(self):
        origin = self.headers.get("Origin")
        if not SHARE or not youtube_share.local(self.client_address[0]) or (origin and origin != self.origin()):
            self.json_response(403, {"state": "forbidden"})
            return
        if self.path == "/api/share/youtube" and not SHARE.authorized(self.headers.get("Authorization")):
            self.json_response(401, {"state": "pair-required"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 2048 or self.headers.get("Transfer-Encoding") or self.headers.get_content_type() != "application/json":
                raise ValueError
            self.connection.settimeout(6)
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError
        except (OSError, ValueError):
            self.json_response(400, {"state": "invalid"})
            return
        if self.path == "/api/share/pair":
            try:
                token = SHARE.pair(payload.get("code"))
            except OSError:
                self.json_response(503, {"state": "unavailable"})
                return
            self.json_response(200 if token else 401, {"token": token} if token else {"state": "invalid-code"})
            return

        shared_video = youtube_share.video_link(payload.get("url"))
        if not shared_video:
            self.json_response(400, {"state": "invalid-link"})
            return
        if not LAUNCH_LOCK.acquire(blocking=False):
            self.json_response(409, {"state": "busy"})
            return
        try:
            with socket.create_connection((PROJECTOR, 36669), timeout=2):
                pass
            video, start = shared_video
            params = {"v": "moins-de-shorts", "video": video}
            if start is not None:
                params["t"] = start
            destination = "http://192.168.1.10:8773/salon.html?" + urlencode(params)
            launch = subprocess.run(
                [sys.executable, "-B", str(REMOTE), "launch-url", destination, "Invidious"],
                cwd=REMOTE.parent, timeout=18, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                check=False,
            )
            sent = launch.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            sent = False
        finally:
            LAUNCH_LOCK.release()
        self.json_response(202 if sent else 503, {"state": "sent" if sent else "unavailable"})

    def do_POST(self):
        if self.path in SHARE_ROUTES:
            self.share_request()
            return
        if self.path.startswith("/api/jellyfin/"):
            self.catalog_request()
            return
        app = APPS.get(self.path)
        if app is None and self.path != SALON_ROUTE:
            self.send_error(404)
            return
        origin = self.origin()
        if (self.client_address[0] != PROJECTOR
                or self.headers.get("Origin") != origin
                or self.headers.get("X-HomeStream-Action") != "launch"
                or self.headers.get("Content-Length", "0") != "0"
                or self.headers.get("Transfer-Encoding")):
            self.send_error(403)
            return
        if not LAUNCH_LOCK.acquire(blocking=False):
            self.send_error(409)
            return
        try:
            command = ["launch-url", origin + SALON_HOME, "HomeStream"] if self.path == SALON_ROUTE else ["launch", app]
            status = subprocess.run(
                [sys.executable, "-B", str(REMOTE), *command],
                cwd=REMOTE.parent,
                timeout=25,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            ).returncode
        except (OSError, subprocess.TimeoutExpired):
            status = 1
        finally:
            LAUNCH_LOCK.release()
        if status:
            self.send_error(503)
            return
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer((BIND, 8771), Handler) as server:
        server.serve_forever()
