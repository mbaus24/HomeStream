"""Check HomeStream Compose files and local deployment prerequisites."""
import json
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
DEPLOY = ROOT / "deploy"
DATASET = Path("/mnt/tank/homestream")


def run(command):
    return subprocess.run(command, capture_output=True, text=True, timeout=10)


def ports_in_use(apps):
    ports = set()
    for app in apps:
        if app.get("state") == "STOPPED":
            continue
        for binding in (app.get("active_workloads") or {}).get("used_ports", []):
            if binding.get("protocol") == "tcp":
                ports.update(int(x["host_port"]) for x in binding.get("host_ports", []))
    for line in run(["ss", "-ltnH"]).stdout.splitlines():
        port = line.split()[3].rsplit(":", 1)[-1]
        if port.isdecimal():
            ports.add(int(port))
    return ports


def compose_audit(existing):
    found, issues = [], []
    used = {}
    files = [DEPLOY / "compose.yaml", *sorted(DEPLOY.glob("*.compose.yaml"))]
    for file in files:
        settings = yaml.safe_load(file.read_text())
        for name, service in settings["services"].items():
            ports, missing = [], []
            for binding in service.get("ports", []):
                address, host, _ = binding.split(":")
                host = int(host)
                if address != "192.168.1.10":
                    issues.append(f"{name}: adresse publiée inattendue")
                if host in used:
                    issues.append(f"port {host} répété dans {used[host]} et {name}")
                used[host] = name
                ports.append({"host": host, "occupied": host in existing})
            for volume in service.get("volumes", []):
                if isinstance(volume, dict) and volume.get("type") == "bind":
                    source = Path(volume["source"])
                    if not source.is_absolute():
                        issues.append(f"{name}: chemin relatif {source}")
                    if not source.exists():
                        missing.append(str(source))
            found.append({"service": name, "compose": file.name, "ports": ports,
                          "missing_mounts": missing})
    return found, issues


def main():
    result = run(["midclt", "call", "app.query"])
    apps = json.loads(result.stdout) if result.returncode == 0 else []
    services, issues = compose_audit(ports_in_use(apps))
    if result.returncode:
        issues.append("Inventaire TrueNAS indisponible")
    docker = run(["docker", "info", "--format", "{{.ServerVersion}}"])
    ready = (not issues and DATASET.is_dir() and docker.returncode == 0
             and not any(s["missing_mounts"] or any(p["occupied"] for p in s["ports"])
                         for s in services))
    print(json.dumps({"dataset_present": DATASET.is_dir(),
                      "docker_access": docker.returncode == 0,
                      "services": services, "configuration_issues": issues,
                      "ready_for_deployment": ready}, ensure_ascii=False, indent=2))
    return 0 if ready else 2


if __name__ == "__main__":
    raise SystemExit(main())
