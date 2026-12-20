#!/usr/bin/env python3
"""Build docs/data/places-40k.json + ui/data/places-40k.json from open data.
Sources (all open license):
  - GeoNames postal codes US.zip            (CC BY 4.0)
  - GeoNames cities15000.txt                (CC BY 4.0)
  - GeoNames admin1CodesASCII / countryInfo (CC BY 4.0)
  - OurAirports airports.csv                (Public Domain)
Row format: [name, region, country, lat, lon, type, code]
  type: "z" = US ZIP code (code = ZIP), "c" = city/town, "a" = airport (code = IATA)
"""
import csv, json, gzip, sys, unicodedata
from pathlib import Path
SRC = Path(sys.argv[1]); OUT = [Path(p) for p in sys.argv[2:]]

country = {}
for line in (SRC / "countryInfo.txt").read_text(encoding="utf-8").splitlines():
    if line.startswith("#") or not line.strip():
        continue
    f = line.split("\t")
    country[f[0]] = f[4]
admin1 = {}
for line in (SRC / "admin1CodesASCII.txt").read_text(encoding="utf-8").splitlines():
    f = line.split("\t")
    if len(f) >= 2:
        admin1[f[0]] = f[1]

def r4(x):
    v = round(float(x), 4)
    return int(v) if v == int(v) else v

rows = []
seen_zip = set()
for line in (SRC / "US.txt").read_text(encoding="utf-8").splitlines():
    f = line.split("\t")
    if len(f) < 11 or not f[9] or not f[10]:
        continue
    z = f[1].strip()
    if z in seen_zip:
        continue
    seen_zip.add(z)
    rows.append([f[2].strip(), f[4].strip(), "US", r4(f[9]), r4(f[10]), "z", z])
n_zip = len(rows)

cities = []
for line in (SRC / "cities15000.txt").read_text(encoding="utf-8").splitlines():
    f = line.split("\t")
    cc = f[8]
    reg = admin1.get(cc + "." + f[10], "") if f[10] else ""
    pop = int(f[14] or 0)
    cities.append((pop, [f[1].strip(), reg, cc, r4(f[4]), r4(f[5]), "c", ""]))
# Largest cities first so exact-name searches surface the best-known place first
cities.sort(key=lambda t: -t[0])
rows.extend(c[1] for c in cities)
n_city = len(cities)

n_air = 0
with open(SRC / "airports.csv", newline="", encoding="utf-8") as fh:
    for a in csv.DictReader(fh):
        if a["type"] not in ("large_airport", "medium_airport"):
            continue
        iata = (a["iata_code"] or "").strip().upper()
        if not iata or not a["latitude_deg"] or not a["longitude_deg"]:
            continue
        name = a["name"].strip()
        rows.append([name, a["municipality"].strip(), a["iso_country"].strip(), r4(a["latitude_deg"]), r4(a["longitude_deg"]), "a", iata])
        n_air += 1

doc = {
    "v": 1,
    "fields": ["name", "region", "country", "lat", "lon", "type", "code"],
    "types": {"z": "zip", "c": "city", "a": "airport"},
    "countries": country,
    "count": len(rows),
    "counts": {"zip": n_zip, "city": n_city, "airport": n_air},
    "sources": "GeoNames (CC BY 4.0) postal codes + cities15000; OurAirports (Public Domain)",
    "places": rows,
}
data = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
for o in OUT:
    o.parent.mkdir(parents=True, exist_ok=True)
    o.write_bytes(data)
print("zip", n_zip, "city", n_city, "airport", n_air, "total", len(rows))
print("bytes", len(data), "gzip", len(gzip.compress(data, 9)))
