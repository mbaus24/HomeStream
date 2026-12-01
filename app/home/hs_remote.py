#!/usr/bin/env python3
"""Télécommande du projecteur, bâtie sur la session appairée de Sidee.

Réutilise `core.client.MqttSession` (MIT) et ajoute les actions utiles.
Faits vérifiés le 29/11/2026 sur le M2SE Pro (firmware 09.6130.260730) :

  * `sendkey` attend la chaîne brute « KEY_XXX » (pas un JSON).
  * `launchapp` attend {"appId": <entier>, "name", "url"} — sans urlType.
    Un appId en chaîne ne déclenche rien.
  * `gettvstate` ne renvoie aucune réponse : l'état arrive en diffusion sur
    /remoteapp/mobile/broadcast/ui_service/state à chaque changement.

Usage :
    hs_remote.py status              # attend le prochain changement d'état
    hs_remote.py key KEY_HOME
    hs_remote.py launch <nom-ou-id>
    hs_remote.py launch-url <url> [nom]
    hs_remote.py apps
"""
import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get("HOMESTREAM_REMOTE_VENDOR", str(ROOT / "vendor")))
os.environ.setdefault("SIDEE_STATE_DIR", str(ROOT / "config/vidaa"))

from core import client  # noqa: E402

STATE_TOPIC = "/remoteapp/mobile/broadcast/ui_service/state"
SENDKEY = "/remoteapp/tv/remote_service/{cid}/actions/sendkey"


def connect():
    sess = client.Session.load()
    token = sess.access_token or sess.refresh_token or None
    conn = client.MqttSession(
        sess.host, sess.device_uuid,
        0 if sess.tokenless else client.tv_timestamp(sess.host),
        token=token, auth_profile=sess.auth_profile,
        brand=getattr(sess, "brand", "his") or "his",
        client_id=sess.client_id or None, username=sess.username or None,
    )
    rc = conn.start()
    if rc != 0:
        raise SystemExit("connexion refusée (rc=%s)" % rc)
    conn.subscribe([STATE_TOPIC])
    time.sleep(0.5)
    return conn


def last_state(conn):
    for topic, payload in reversed(conn.messages):
        if topic == STATE_TOPIC:
            try:
                return json.loads(payload)
            except ValueError:
                return {"raw": payload}
    return None


def send_key(conn, key):
    conn.publish(SENDKEY.format(cid=conn.client_id), key)


def launch(conn, app_id, name, url):
    conn.publish(conn.topics["ui"] + "actions/launchapp",
                 json.dumps({"appId": int(app_id), "name": name, "url": url}))


def tiles():
    return client.list_tiles(client.Session.load())


def find(needle):
    for t in tiles():
        name = str(t.get("name") or "")
        if needle.lower() == str(t.get("appId")) or needle.lower() in name.lower():
            return t
    return None


def main(argv):
    cmd = argv[1] if len(argv) > 1 else "apps"
    if cmd == "apps":
        for t in tiles():
            print(t.get("appId"), "|", t.get("name"), "|", (t.get("url") or "")[:70])
        return 0

    if cmd == "launch":
        t = find(argv[2])
        if not t:
            print("introuvable:", argv[2], file=sys.stderr)
            return 2

    conn = connect()
    try:
        if cmd == "status":
            print("état courant :", json.dumps(last_state(conn), ensure_ascii=False))
        elif cmd == "key":
            send_key(conn, argv[2])
            time.sleep(2.5)
            print("état :", json.dumps(last_state(conn), ensure_ascii=False))
        elif cmd == "launch":
            launch(conn, t.get("appId"), t.get("name"), t.get("url") or "")
            time.sleep(4)
            state = last_state(conn)
            print("état :", json.dumps(state, ensure_ascii=False))
            if not state or str(state.get("appId")) != str(t.get("appId")):
                return 3
        elif cmd == "launch-url":
            url = argv[2]
            name = argv[3] if len(argv) > 3 else "HomeStream"
            launch(conn, 9999, name, url)
            time.sleep(6)
            print("état :", json.dumps(last_state(conn), ensure_ascii=False))
        else:
            print(__doc__)
            return 1
    finally:
        conn.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
