"""Private storage for approved Jellyfin associations."""
import os
import sqlite3
import time
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PATH = Path(os.environ.get("HOMESTREAM_SESSION_DB", str(ROOT / "config/sessions/jellyfin.sqlite3")))


def connect():
    PATH.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(PATH, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        os.fchmod(fd, 0o600)
    finally:
        os.close(fd)
    return sqlite3.connect(PATH)


def load():
    now = time.time()
    with closing(connect()) as db, db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY, device TEXT NOT NULL, user_id TEXT NOT NULL,
                token TEXT NOT NULL, expires REAL NOT NULL
            )
        """)
        db.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
        rows = db.execute("SELECT id, device, user_id, token, expires FROM sessions").fetchall()
    return {
        key: {"device": device, "user": user, "token": token,
              "until": time.monotonic() + (expires - now)}
        for key, device, user, token, expires in rows
    }


def save(key, session, seconds):
    now = time.time()
    with closing(connect()) as db, db:
        db.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
        db.execute(
            "INSERT OR REPLACE INTO sessions VALUES (?, ?, ?, ?, ?)",
            (key, session["device"], session["user"], session["token"], now + seconds),
        )


def remove(key):
    with closing(connect()) as db, db:
        db.execute("DELETE FROM sessions WHERE id = ?", (key,))
