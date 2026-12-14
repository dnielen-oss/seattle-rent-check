"""Small Socrata (SODA 2) client for Seattle Open Data.

- Works without an app token: the daily refresh uses Seattle's public data with no token
  (DECISIONS.md #55). If SOCRATA_APP_TOKEN is ever set in the environment, it is sent as the
  X-App-Token header. Never put a token in code or commit it.
- Pages through results with $limit/$offset and a stable $order.
- A throttled (429) or failed (5xx, timeout, dropped connection) request waits and tries again, up to
  5 times (about 6 minutes in all), using the server's Retry-After when it sends one. If it still fails,
  the download stops with an error, so the refresh keeps the previous data.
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


RETRY_WAITS = [15, 30, 60, 120, 180]  # seconds before each new try: 5 retries, about 6 minutes


def _wait_for(r: requests.Response | None, default: int) -> int:
    """Seconds to wait: the server's Retry-After (in seconds) when given, else our default."""
    try:
        return max(default, min(int(r.headers.get("Retry-After", "")), 600)) if r is not None else default
    except ValueError:
        return default


def query(dataset_id: str, params: dict, timeout: int = 120) -> list[dict]:
    """Run one SoQL query and return the JSON rows (waiting and retrying when throttled)."""
    url = f"{DOMAIN}/resource/{dataset_id}.json"
    for attempt in range(len(RETRY_WAITS) + 1):
        r, why = None, ""
        try:
            r = _session.get(url, params=params, timeout=timeout)
            if r.status_code == 200:
                return r.json()
            if r.status_code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"{dataset_id}: HTTP {r.status_code} {r.text[:300]}")
            why = "throttled (HTTP 429)" if r.status_code == 429 else f"server error (HTTP {r.status_code})"
        except (requests.ConnectionError, requests.Timeout) as e:
            why = f"connection problem ({type(e).__name__})"
        if attempt == len(RETRY_WAITS):
            break
        wait = _wait_for(r, RETRY_WAITS[attempt])
        print(f"  {dataset_id}: {why}; waiting {wait}s, then try {attempt + 2} of {len(RETRY_WAITS) + 1}", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"{dataset_id}: still failing after {len(RETRY_WAITS)} retries ({why}); stopping")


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
