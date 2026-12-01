"""Create the private TrueNAS YAML for Invidious once."""
import os
import re
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "deploy/invidious.compose.yaml").read_text()
values = {name: secrets.token_hex(24) for name in (
    "INVIDIOUS_DB_PASSWORD", "INVIDIOUS_COMPANION_KEY", "INVIDIOUS_HMAC_KEY",
)}
values["INVIDIOUS_COMPANION_KEY"] = secrets.token_hex(8)
pattern = re.compile(r"\$\{(INVIDIOUS_[A-Z_]+):\?[^}]+\}")
rendered = pattern.sub(lambda match: values[match[1]], source)
if "${INVIDIOUS_" in rendered or rendered == source:
    raise SystemExit("Modèle Invidious invalide")
target = ROOT / "config/invidious/compose.private.yaml"
target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
with os.fdopen(fd, "w") as output:
    output.write(rendered)
print(target)
