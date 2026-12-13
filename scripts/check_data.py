"""Safety checks for the automatic refresh (.github/workflows/refresh.yml).

    python scripts/check_data.py raw     # after downloading: the raw files exist and have their columns
    python scripts/check_data.py built   # after build_data.py: compare data/*.parquet with the last commit

Fails (exit 1) when a download is missing or empty, an expected column is missing, or a table is much
smaller than the committed one. The workflow then stops before committing, so the live site keeps the
previous data. Each reason is printed as a GitHub Actions error, so it shows in the run log.
"""
import subprocess
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
RAW, DATA = ROOT / "data" / "raw", ROOT / "data"

# A table may shrink a little (rental registrations expire, crime keeps a rolling 36 months),
# but not by more than this.
MIN_SHARE_OF_LAST = 0.8

RAW_COLUMNS = {
    "violations.parquet": ["recordnum", "recordtypemapped", "recordtypedesc", "opendate", "statuscurrent",
                           "originaladdress1", "latitude", "longitude"],
    "rentals.parquet": ["permitnum", "rentalhousingunits", "registereddate", "expiresdate", "originaladdress1",
                        "latitude", "longitude"],
    "crime.parquet": ["offense_id", "offense_date", "offense_sub_category", "nibrs_crime_against_category", "beat"],
}
RAW_FILES = ["spd_beats.geojson", "nma_nhoods_sub.geojson", "kc_zipcodes.geojson", "acsdt5y2024-b25064.dat",
             "tl_2020_53_tabblock20.zip", "schools_public.geojson", "schools_charter.geojson",
             "schools_private.geojson", "osm_supermarkets.json"]

problems = []


def fail(msg):
    problems.append(msg)
    print(f"::error::{msg}")


def check_raw():
    con = duckdb.connect()
    for name, cols in RAW_COLUMNS.items():
        p = RAW / name
        if not p.exists() or p.stat().st_size == 0:
            fail(f"download missing or empty: data/raw/{name}")
            continue
        have = set(con.sql(f"SELECT * FROM '{p.as_posix()}' LIMIT 0").columns)
        missing = [c for c in cols if c not in have]
        if missing:
            fail(f"data/raw/{name}: expected columns missing: {', '.join(missing)}")
        n = con.sql(f"SELECT count(*) FROM '{p.as_posix()}'").fetchall()[0][0]
        print(f"  raw {name}: {n:,} rows")
    for name in RAW_FILES:
        p = RAW / name
        if not p.exists() or p.stat().st_size == 0:
            fail(f"download missing or empty: data/raw/{name}")


def committed(path):
    """The file's bytes in the last commit, or None if it isn't there."""
    r = subprocess.run(["git", "show", f"HEAD:{path}"], cwd=ROOT, capture_output=True)
    return r.stdout if r.returncode == 0 else None


def check_built():
    con = duckdb.connect()
    tmp = ROOT / "data" / ".last"
    tmp.mkdir(exist_ok=True)
    try:
        listed = subprocess.run(["git", "ls-files", "data/*.parquet"], cwd=ROOT, capture_output=True, text=True).stdout.split()
        for rel in listed:
            new = ROOT / rel
            if not new.exists():
                fail(f"{rel}: not produced by the build")
                continue
            old_bytes = committed(rel)
            old = tmp / Path(rel).name
            old.write_bytes(old_bytes)
            count = lambda p: con.sql(f"SELECT count(*) FROM '{p.as_posix()}'").fetchall()[0][0]
            n_old, n_new = count(old), count(new)
            c_old = set(con.sql(f"SELECT * FROM '{old.as_posix()}' LIMIT 0").columns)
            c_new = set(con.sql(f"SELECT * FROM '{new.as_posix()}' LIMIT 0").columns)
            missing = sorted(c_old - c_new)
            print(f"  {rel}: {n_old:,} -> {n_new:,} rows")
            if missing:
                fail(f"{rel}: expected columns missing: {', '.join(missing)}")
            if n_new < MIN_SHARE_OF_LAST * n_old:
                fail(f"{rel}: {n_new:,} rows, much smaller than last time ({n_old:,}; the limit is "
                     f"{MIN_SHARE_OF_LAST:.0%})")
    finally:
        for f in tmp.glob("*"):
            f.unlink()
        tmp.rmdir()


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "built"
    print(f"Checking {what} data ...")
    check_raw() if what == "raw" else check_built()
    if problems:
        print(f"\nSTOPPED: {len(problems)} problem(s). Nothing is committed; the live site keeps the previous data.")
        sys.exit(1)
    print("All checks passed.")
