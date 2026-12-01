"""Read-only local status for HomeStream and its dependencies."""
import argparse
import sys
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app/home"))
from service_health import CORE, SERVICES, probe


def cpu_ticks():
    values = [int(x) for x in Path("/proc/stat").read_text().splitlines()[0].split()[1:9]]
    return sum(values), values[3] + values[4]


def resources():
    total_before, idle_before = cpu_ticks()
    time.sleep(1)
    total_after, idle_after = cpu_ticks()
    total = total_after - total_before
    idle = idle_after - idle_before
    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        name, _, value = line.partition(":")
        if name in ("MemTotal", "MemAvailable"):
            memory[name] = int(value.split()[0])
    return {"cpu_percent": round(100 * (total - idle) / total, 1) if total else None,
            "ram_total_mib": round(memory["MemTotal"] / 1024),
            "ram_available_mib": round(memory["MemAvailable"] / 1024)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require", action="append", choices=SERVICES, default=[],
                        help="Traiter un service optionnel comme requis")
    options = parser.parse_args()
    required = CORE | set(options.require)
    with ThreadPoolExecutor(max_workers=8) as pool:
        host = pool.submit(resources)
        services = dict(pool.map(probe, SERVICES))
        report = {"nas": host.result(), "services": services,
                  "required_unavailable": sorted(name for name in required
                                                if services[name]["state"] != "ready")}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["required_unavailable"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
