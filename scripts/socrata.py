"""Small Socrata (SODA 2) client for Seattle Open Data.

- Reads an optional app token from the SOCRATA_APP_TOKEN environment variable.
  Never put a token in code or commit it.
- Pages through results with $limit/$offset and a stable $order.
- Retries on 429 / 5xx with backoff.
"""
from __future__ import annotations

import os
import time

import pandas as pd
import requests

DOMAIN = "https://cos-data.seattle.gov"
DATASETS = {
    "violations": "ez4a-iug7",  # Code Complaints and Violations
    "rentals": "j2xh-c7vt",     # Rental Property Registration
    "crime": "tazs-3rd5",       # SPD Crime Data 2008-Present
}

_session = requests.Session()
_token = os.environ.get("SOCRATA_APP_TOKEN")
if _token:
    _session.headers["X-App-Token"] = _token


def query(dataset_id: str, params: dict, timeout: int = 120) -> list[dict]:
    """Run one SoQL query and return the JSON rows."""
    url = f"{DOMAIN}/resource/{dataset_id}.json"
    for attempt in range(6):
        r = _session.get(url, params=params, timeout=timeout)
        if r.status_code == 200:
            return r.json()
        if r.status_code in (429, 500, 502, 503, 504):
            time.sleep(2 ** attempt)
            continue
        raise RuntimeError(f"{r.status_code} {r.text[:300]}")
    raise RuntimeError(f"gave up after retries: {url} {params}")


def fetch_all(dataset_id: str, select: str | None = None, where: str | None = None,
              order: str = ":id", page_size: int = 50_000, verbose: bool = True) -> pd.DataFrame:
    """Page through a filtered query and return a DataFrame."""
    rows: list[dict] = []
    offset = 0
    while True:
        params = {"$limit": page_size, "$offset": offset, "$order": order}
        if select:
            params["$select"] = select
        if where:
            params["$where"] = where
        t0 = time.time()
        page = query(dataset_id, params)
        rows.extend(page)
        if verbose:
            print(f"  {dataset_id}: offset {offset:>8,} got {len(page):>6,} rows in {time.time()-t0:4.1f}s")
        if len(page) < page_size:
            break
        offset += page_size
    return pd.DataFrame(rows)
