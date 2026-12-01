"""Sondes HTTP en lecture seule pour les services HomeStream."""
import http.client
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

NAS = "192.168.1.10"
VIDAA = "192.168.1.20"
SERVICES = {
    "homestream": (NAS, 8771, "/health", {204}),
    "diagnostic": (NAS, 8770, "/", {200}),
    "jellyfin": (NAS, 8096, "/System/Info/Public", {200}),
    "immich": (NAS, 30041, "/", {200, 302}),
    "seerr": (NAS, 30357, "/", {200, 302, 307}),
    "invidious": (NAS, 8773, "/api/v1/stats", {200}),
    "privch": (NAS, 8774, "/", {200, 302}),
    "dispatcharr": (NAS, 9191, "/", {200, 302, 307}),
    "tunarr": (NAS, 8000, "/", {200, 302, 307}),
    "navidrome": (NAS, 4533, "/app/", {200, 302, 307}),
    "bazarr": (NAS, 6767, "/api/system/status", {401}),
    "homestream_docker": (NAS, 8772, "/health", {204}),
    "vidaa": (VIDAA, 18400, "/MediaServer/rendererdevicedesc.xml", {200}),
}
CORE = {"homestream", "diagnostic", "jellyfin", "immich"}


def probe(name):
    host, port, endpoint, expected = SERVICES[name]
    start = time.monotonic()
    conn = http.client.HTTPConnection(host, port, timeout=3)
    try:
        conn.request("GET", endpoint)
        with conn.getresponse() as response:
            state = "ready" if response.status in expected else "unexpected_http"
            if name == "seerr" and response.getheader("Location", "").rstrip("/").endswith("/setup"):
                state = "setup_required"
            return name, {"state": state, "http": response.status,
                          "latency_ms": round((time.monotonic() - start) * 1000)}
    except (OSError, http.client.HTTPException):
        return name, {"state": "unreachable", "http": None}
    finally:
        conn.close()



DISPLAY = {
    "jellyfin": "Jellyfin", "immich": "Immich", "invidious": "Invidious",
    "privch": "Privch", "tunarr": "Tunarr", "dispatcharr": "Dispatcharr",
    "navidrome": "Navidrome", "bazarr": "Bazarr", "seerr": "Seerr", "diagnostic": "Diagnostic",
    "vidaa": "Projecteur (réseau)",
}
_cache_lock = threading.Lock()
_cached_until = 0.0
_cached_report = None


def web_report():
    global _cached_until, _cached_report
    with _cache_lock:
        if time.monotonic() >= _cached_until:
            with ThreadPoolExecutor(max_workers=5) as pool:
                services = [{"name": DISPLAY[name], "state": result["state"]}
                            for name, result in pool.map(probe, DISPLAY)]
            _cached_report = {"checkedAt": datetime.now(timezone.utc).isoformat(),
                              "services": services}
            _cached_until = time.monotonic() + 10
        return _cached_report
