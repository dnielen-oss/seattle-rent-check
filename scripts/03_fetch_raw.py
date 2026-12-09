"""Download the source data into data/raw/ (git-ignored).

Usage:
    python 03_fetch_raw.py                 # everything
    python 03_fetch_raw.py crime beats     # only some datasets

- violations, rentals: the whole dataset (selected columns only).
- crime: offenses from the first day of the month 36 months before the current month, so the
  build can keep exactly 36 complete months.
- beats: SPD beat polygons (City of Seattle GIS) as GeoJSON in WGS84.

Set SOCRATA_APP_TOKEN in the environment to use an app token (optional).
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

wanted = sys.argv[1:] or [*JOBS, "beats"]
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
    df = fetch_all(DATASETS[name], **JOBS[name])
    if df.empty:
        raise RuntimeError(f"{name}: 0 rows returned")
    path = OUT / f"{name}.parquet"
    df.to_parquet(path, index=False, compression="zstd")
    print(f"  -> {len(df):,} rows, {path.stat().st_size/1e6:.1f} MB, {time.time()-t0:.0f}s\n")
