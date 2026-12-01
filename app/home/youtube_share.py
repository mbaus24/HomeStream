"""Appairage du téléphone et validation des liens YouTube partagés."""
import base64
from hashlib import sha256
import ipaddress
import os
from pathlib import Path
import re
import secrets
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlencode, urlsplit

LOCAL = ipaddress.ip_network("192.168.1.0/24")
VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")
KEY = re.compile(r"[a-f0-9]{64}")


def local(address):
    return ipaddress.ip_address(address) in LOCAL


def start_seconds(value):
    if not value:
        return None
    if re.fullmatch(r"[0-9]{1,6}", value):
        seconds = int(value)
    else:
        match = re.fullmatch(r"(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,5})s)?", value)
        if not match or not any(match.groups()):
            return None
        hours, minutes, seconds = (int(part or "0") for part in match.groups())
        seconds += 3600 * hours + 60 * minutes
    return seconds if 0 <= seconds < 86400 else None


def video_link(link):
    if not isinstance(link, str):
        return None
    urls = re.findall(r"https?://[^\s<>]+", link)
    if len(urls) != 1:
        return None
    try:
        url = urlsplit(urls[0].rstrip(").,]"))
        if url.username is not None or url.port is not None:
            return None
        path = url.path.rstrip("/").split("/")
        query = parse_qs(url.query, max_num_fields=40)
        fragment = parse_qs(url.fragment, max_num_fields=8)
        if url.hostname == "youtu.be" and len(path) == 2:
            video = path[1]
        elif url.hostname in {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}:
            if url.path == "/watch":
                values = query.get("v", [])
                video = values[0] if len(values) == 1 else ""
            elif len(path) == 3 and path[1] in {"live", "shorts"}:
                video = path[2]
            else:
                return None
        else:
            return None
    except ValueError:
        return None
    if not VIDEO.fullmatch(video):
        return None
    times = query.get("t") or query.get("start") or query.get("time_continue") or fragment.get("t") or []
    start = start_seconds(times[0]) if len(times) == 1 else None
    return video, start


class PhonePairing:
    def __init__(self, state_file):
        self.state_file = Path(state_file)
        self.lock = threading.Lock()
        self.code = ""
        self.timeout = 0.0
        self.attempts = 0

    def get_code(self):
        with self.lock:
            now = time.monotonic()
            if not self.code or now >= self.timeout:
                self.code = f"{secrets.randbelow(100_000_000):08}"
                self.timeout = now + 300
                self.attempts = 0
            return self.code if self.attempts < 5 else ""

    def pair(self, supplied):
        if not isinstance(supplied, str) or not re.fullmatch(r"[0-9]{8}", supplied):
            return None
        with self.lock:
            if not self.code or time.monotonic() >= self.timeout or self.attempts >= 5:
                return None
            self.attempts += 1
            if not secrets.compare_digest(supplied, self.code):
                return None
            token = secrets.token_hex(32)
            path = self.state_file
            digest = sha256(token.encode()).hexdigest()
            fd, name = tempfile.mkstemp(dir=path.parent, prefix=".youtube-phone-")
            try:
                with os.fdopen(fd, "w") as output:
                    output.write(digest)
                os.replace(name, path)
            finally:
                Path(name).unlink(missing_ok=True)
            self.code = ""
            return token

    def authorized(self, header):
        kind, _, token = (header or "").partition(" ")
        if kind != "Bearer" or not KEY.fullmatch(token):
            return False
        try:
            stored = self.state_file.read_text(encoding="ascii")
        except FileNotFoundError:
            return False
        return secrets.compare_digest(sha256(token.encode()).hexdigest(), stored)


def pairing_qr(origin, code):
    vendor = os.environ.get("HOMESTREAM_REMOTE_VENDOR") or str(Path(__file__).resolve().parents[2] / "vendor")
    if vendor not in sys.path:
        sys.path.insert(0, vendor)
    import qrcode

    target = origin + "/envoyer#" + urlencode({"code": code})
    qr = qrcode.QRCode(border=4)
    qr.add_data(target)
    qr.make(fit=True)
    matrix = qr.get_matrix()
    size = len(matrix)
    pixels = "".join(f"M{x} {y}h1v1h-1z" for y, row in enumerate(matrix)
                     for x, filled in enumerate(row) if filled)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="crispEdges">'
           f'<rect width="{size}" height="{size}" fill="white"/><path d="{pixels}" fill="black"/></svg>')
    encoded = base64.b64encode(svg.encode("ascii")).decode("ascii")
    return (f'<img src="data:image/svg+xml;base64,{encoded}" '
            'width="272" height="272" alt="Code QR pour associer un téléphone">')
