"""Pull the three datasets (selected columns, filtered) and save them as Parquet in data/raw/.

Usage:  python 03_fetch_raw.py [years_of_crime=3]
"""
import sys
import time
from datetime import date, timedelta
from pathlib import Path

from socrata import DATASETS, fetch_all

OUT = Path(__file__).resolve().parent.parent / "data" / "raw"
OUT.mkdir(parents=True, exist_ok=True)
years = int(sys.argv[1]) if len(sys.argv) > 1 else 3
since = (date.today() - timedelta(days=365 * years)).isoformat()

JOBS = {
    "violations": dict(
        select="recordnum,recordtype,recordtypemapped,recordtypedesc,description,opendate,"
               "lastinspdate,lastinspresult,statuscurrent,originaladdress1,originalzip,latitude,longitude",
        where=None, order="recordnum"),
    # propertycontactname deliberately excluded (personal names)
    "rentals": dict(
        select="permitnum,rentalhousingunits,propertyname,registereddate,expiresdate,statuscurrent,"
               "originaladdress1,originalzip,latitude,longitude",
        where=None, order="permitnum"),
    "crime": dict(
        select="report_number,offense_id,offense_date,report_date_time,offense_category,"
               "nibrs_crime_against_category,offense_sub_category,nibrs_offense_code_description,"
               "block_address,latitude,longitude,beat,precinct,sector,neighborhood,reporting_area",
        where=f"offense_date >= '{since}T00:00:00'", order="offense_id"),
}

for name, job in JOBS.items():
    t0 = time.time()
    print(f"{name} ...")
    df = fetch_all(DATASETS[name], **job)
    path = OUT / f"{name}.parquet"
    df.to_parquet(path, index=False, compression="zstd")
    print(f"  -> {len(df):,} rows, {path.stat().st_size/1e6:.1f} MB, {time.time()-t0:.0f}s\n")
