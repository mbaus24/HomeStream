"""Start HomeStream once after a confirmed projector network wake."""
import argparse
import http.client
import json
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECTOR = "192.168.1.20"
NAS = "192.168.1.10"
POLL_SECONDS = 10
OFFLINE_POLLS = 3
ONLINE_POLLS = 2


@dataclass
class Wake:
    armed: bool = False
    offline: int = 0
    online: int = 0

    def observe(self, reachable):
        if not reachable:
            self.online = 0
            self.offline = min(self.offline + 1, OFFLINE_POLLS)
            if self.offline == OFFLINE_POLLS:
                self.armed = True
            return False
        self.offline = 0
        self.online = min(self.online + 1, ONLINE_POLLS)
        if self.armed and self.online == ONLINE_POLLS:
            self.armed = False
            return True
        return False


def http_status(host, port, path):
    connection = http.client.HTTPConnection(host, port, timeout=3)
    try:
        connection.request("GET", path)
        with connection.getresponse() as response:
            return response.status
    except (OSError, http.client.HTTPException):
        return None
    finally:
        connection.close()


def reachable():
    return http_status(PROJECTOR, 18400, "/MediaServer/rendererdevicedesc.xml") == 200


def launch(port):
    if http_status(NAS, port, "/health") != 204:
        return "home_unavailable"
    url = f"http://{NAS}:{port}/?salon=1&direct=1"
    command = [
        sys.executable, "-B", str(ROOT / "app/home/hs_remote.py"),
        "launch-url", url, "HomeStream",
    ]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=16)
    except (OSError, subprocess.TimeoutExpired):
        return "launch_failed"
    if result.returncode:
        return "launch_failed"
    for line in result.stdout.splitlines():
        if line.startswith("état : "):
            try:
                state = json.loads(line.split(" : ", 1)[1]) or {}
            except ValueError:
                return "launch_unconfirmed"
            if (str(state.get("appId")) == "9999"
                    and state.get("url") == url):
                return "launched"
    return "launch_unconfirmed"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe", action="store_true", help="Lire l’état réseau une fois")
    parser.add_argument("--launch", action="store_true", help="Activer le lancement au réveil")
    parser.add_argument("--port", type=int, choices=(8771,8772), default=8771)
    args = parser.parse_args()
    if args.probe:
        print("reachable" if reachable() else "unreachable")
        return
    wake = Wake()
    print("active" if args.launch else "dry-run", flush=True)
    try:
        while True:
            if wake.observe(reachable()):
                print(launch(args.port) if args.launch else "wake_detected", flush=True)
            time.sleep(POLL_SECONDS)
    except KeyboardInterrupt:
        return


if __name__ == "__main__":
    main()
