"""Check 1 + 6: can each dataset be queried from a script, how big is it, how fresh is it."""
import os
import time

from socrata import DATASETS, query

DATE_FIELDS = {
    "violations": ["opendate", "lastinspdate"],
    "rentals": ["registereddate", "expiresdate"],
    "crime": ["report_date_time", "offense_date"],
}

print("App token in use:", bool(os.environ.get("SOCRATA_APP_TOKEN")))
for name, ds in DATASETS.items():
    t0 = time.time()
    sample = query(ds, {"$limit": 1})
    dt = time.time() - t0
    n = query(ds, {"$select": "count(*) as n"})[0]["n"]
    print(f"\n{name} ({ds}): OK, {int(n):,} rows, sample fetched in {dt:.2f}s")
    for f in DATE_FIELDS[name]:
        r = query(ds, {"$select": f"max({f}) as mx, min({f}) as mn"})[0]
        print(f"  {f:18s} min={r.get('mn')}  max={r.get('mx')}")
