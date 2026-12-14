"""Download the source data into data/raw/ (git-ignored).

Usage:
    python 03_fetch_raw.py                 # everything
    python 03_fetch_raw.py crime beats     # only some datasets

- violations, rentals: the whole dataset (selected columns only).
- crime: offenses from the first day of the month 36 months before the current month, so the
  build can keep exactly 36 complete months.
- beats: SPD beat polygons (City of Seattle GIS) as GeoJSON in WGS84.
- rents: Census ACS median gross rent (B25064) for every geography.
- population: Census 2020 blocks for Washington with population (TIGER/Line).
- schools: public, charter and private school locations (City of Seattle GIS).
- supermarkets: OpenStreetMap supermarkets in and around Seattle (Overpass API), for distances.

No app token is needed (DECISIONS.md #55); if SOCRATA_APP_TOKEN is set in the environment, it is used.
"""
import sys
import time
from datetime import date
from pathlib import Path

import requests

from socrata import DATASETS, fetch_all

OUT = Path(__file__).resolve().parent.parent / "data" / "raw"
OUT.mkdir(parents=True, exist_ok=True)

today = date.today()
m = today.year * 12 + (today.month - 1) - 36
crime_since = date(m // 12, m % 12 + 1, 1).isoformat()

# Boundary layers (GeoJSON, WGS84): file name -> query URL
SHAPES = {
    "spd_beats.geojson": "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Current_Beats/FeatureServer/0/"
                         "query?where=1%3D1&outFields=*&outSR=4326&f=geojson",
    # Neighborhood Map Atlas sub-neighborhoods (City of Seattle): names for the police areas
    "nma_nhoods_sub.geojson": "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/nma_nhoods_sub/FeatureServer/0/"
                              "query?where=1%3D1&outFields=*&outSR=4326&f=geojson",
    # King County GIS: Zipcodes for King County and Surrounding Area - Waterbody Removed (981xx only)
    "kc_zipcodes.geojson": "https://services.arcgis.com/Ej0PsM5Aw677QF1W/arcgis/rest/services/ZIPCODE_SHORE_AREA_790/FeatureServer/0/"
                           "query?where=ZIPCODE+LIKE+%27981%25%27&outFields=ZIPCODE,ZIP_TYPE,PREFERRED_CITY&outSR=4326&f=geojson",
}

JOBS = {
    "violations": dict(
        select="recordnum,recordtype,recordtypemapped,recordtypedesc,description,opendate,"
               "lastinspdate,lastinspresult,statuscurrent,originaladdress1,originalzip,latitude,longitude",
        where=None, order="recordnum"),
    # propertycontactname is deliberately NOT downloaded (personal names)
    "rentals": dict(
        select="permitnum,rentalhousingunits,propertyname,registereddate,expiresdate,statuscurrent,"
               "originaladdress1,originalzip,latitude,longitude",
        where=None, order="permitnum"),
    "crime": dict(
        select="report_number,offense_id,offense_date,report_date_time,offense_category,"
               "nibrs_crime_against_category,offense_sub_category,nibrs_offense_code_description,"
               "block_address,latitude,longitude,beat,precinct,sector,neighborhood,reporting_area",
        where=f"offense_date >= '{crime_since}T00:00:00'", order="offense_id"),
}

# Census ACS 5-year median gross rent (table B25064), all geographies, from census.gov's table-based
# summary files (no API key needed). Newest release that census.gov serves to scripts.
ACS_YEAR = 2024  # 2020-2024 5-year estimates
ACS_URL = (f"https://www2.census.gov/programs-surveys/acs/summary_file/{ACS_YEAR}/table-based-SF/data/5YRData/"
           f"acsdt5y{ACS_YEAR}-b25064.dat")

# Census 2020 population by block (TIGER/Line 2020 blocks for Washington, field POP20, with each
# block's inside point INTPTLAT20/INTPTLON20). Official 2020 count; no API key needed. About 200 MB.
POP_URL = "https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_53_tabblock20.zip"

# Schools (City of Seattle GIS, official layers; counts and locations only, no ratings):
#   Public_School  - Seattle Public Schools buildings (kept: SITE_USE Active or Interim)
#   Charter_School - public charter schools
#   Private_School - private schools in the City of Seattle
_SCH = "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/"
SCHOOLS = {
    "schools_public.geojson": _SCH + "Public_School/FeatureServer/0/query?where=SITE_USE+IN+(%27Active%27,%27Interim%27)"
                                     "&outFields=NAME,TYPE,GRADE,SITE_USE,ZIP&outSR=4326&f=geojson",
    "schools_charter.geojson": _SCH + "Charter_School/FeatureServer/0/query?where=1%3D1&outFields=NAME,GRADE,ZIP&outSR=4326&f=geojson",
    "schools_private.geojson": _SCH + "Private_School/FeatureServer/0/query?where=1%3D1&outFields=NAME,SCHOOL_ZIP&outSR=4326&f=geojson",
}

# Supermarkets (OpenStreetMap, shop=supermarket, via the Overpass API; (c) OpenStreetMap contributors,
# ODbL). The box reaches a few miles past the city limits, so a property near the edge can find a
# store just across the line. Used only for distances; no store is published.
OVERPASS = "https://overpass-api.de/api/interpreter"
SUPERMARKETS = '[out:json][timeout:120];nwr["shop"="supermarket"](47.40,-122.50,47.82,-122.15);out center tags;'

wanted = sys.argv[1:] or [*JOBS, "beats", "rents", "population", "schools", "supermarkets"]
for name in wanted:
    t0 = time.time()
    print(f"{name} ...")
    if name == "beats":   # all boundary layers
        for fname, url in SHAPES.items():
            r = requests.get(url, timeout=120)
            r.raise_for_status()
            if not r.json().get("features"):
                raise RuntimeError(f"{fname}: download returned no features")
            path = OUT / fname
            path.write_bytes(r.content)
            print(f"  {fname}: {len(r.json()['features'])} shapes, {path.stat().st_size/1e6:.1f} MB")
        print()
        continue
    if name == "supermarkets":
        for attempt in range(4):  # the public Overpass server is often busy (429/504): wait and retry
            r = requests.post(OVERPASS, data={"data": SUPERMARKETS}, timeout=240,
                              headers={"User-Agent": "seattle-rent-check-data-build"})
            if r.status_code not in (429, 502, 503, 504):
                break
            time.sleep(30 * (attempt + 1))
        r.raise_for_status()
        n = len(r.json().get("elements") or [])
        if n < 100:
            raise RuntimeError(f"supermarkets: only {n} found")
        (OUT / "osm_supermarkets.json").write_bytes(r.content)
        print(f"  osm_supermarkets.json: {n} supermarkets\n")
        continue
    if name == "schools":
        for fname, url in SCHOOLS.items():
            r = requests.get(url, timeout=120)
            r.raise_for_status()
            n = len(r.json().get("features") or [])
            if not n:
                raise RuntimeError(f"{fname}: download returned no schools")
            (OUT / fname).write_bytes(r.content)
            print(f"  {fname}: {n} schools")
        print()
        continue
    if name == "rents":
        r = requests.get(ACS_URL, timeout=300)
        r.raise_for_status()
        if not r.text.startswith("GEO_ID|B25064_E001"):
            raise RuntimeError("ACS rent file: unexpected content (download refused?)")
        path = OUT / f"acsdt5y{ACS_YEAR}-b25064.dat"
        path.write_bytes(r.content)
        print(f"  -> {path.name}, {path.stat().st_size/1e6:.1f} MB\n")
        continue
    if name == "population":
        path = OUT / "tl_2020_53_tabblock20.zip"
        with requests.get(POP_URL, timeout=600, stream=True) as r:
            r.raise_for_status()
            with open(path, "wb") as f:
                for chunk in r.iter_content(1 << 20):
                    f.write(chunk)
        if path.read_bytes()[:2] != b"PK":
            raise RuntimeError("Census block file: not a zip (download refused?)")
        print(f"  -> {path.name}, {path.stat().st_size/1e6:.1f} MB, {time.time()-t0:.0f}s\n")
        continue
    df =fetch_all(DATASETS[name], **JOBS[name])
    if df.empty:
        raise RuntimeError(f"{name}: 0 rows returned")
    path = OUT / f"{name}.parquet"
    df.to_parquet(path, index=False, compression="zstd")
    print(f"  -> {len(df):,} rows, {path.stat().st_size/1e6:.1f} MB, {time.time()-t0:.0f}s\n")
