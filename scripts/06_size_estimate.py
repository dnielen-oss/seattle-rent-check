"""Check 5: build the files a dashboard would ship and measure them as Parquet (zstd).

This is a prototype of the real build step: housing-filtered violations, rentals with match keys and beat,
a rental<->violation link table, crime aggregated by beat x month x category, crime points (property only),
and a simplified beats GeoJSON.
"""
from pathlib import Path

import duckdb

from address import normalize

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data" / "raw", ROOT / "data" / "processed"
OUT.mkdir(parents=True, exist_ok=True)
con = duckdb.connect()
con.sql("LOAD spatial; SET geometry_always_xy = true;")
con.create_function("norm_addr", lambda a: normalize(a), ["VARCHAR"], "VARCHAR")

KW = (r"(?i)\b(no heat|heat(er|ing)?|hot water|mold|mould|leak\w*|sewage|pest|rodent|rats?|mice|cockroach\w*|roach\w*|"
      r"bed ?bugs?|elevator|tenant|landlord|apartment|smoke (detector|alarm)|electrical|outlet|ceiling|plumbing|toilet|"
      r"broken window|security deposit|evict\w*)\b")

con.sql(f"""
CREATE TABLE v AS
SELECT recordnum, recordtype, recordtypemapped, recordtypedesc, description,
       CAST(opendate AS DATE) opendate, statuscurrent, originaladdress1, originalzip,
       norm_addr(originaladdress1) addr_key,
       TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon,
       CASE WHEN recordtypedesc IS NULL THEN 'keyword' ELSE 'type' END AS match_source
FROM '{RAW}/violations.parquet'
WHERE recordtypedesc ILIKE '%LandLord/Tenant%'
   OR (recordtypedesc ILIKE '%Emergency%' AND NOT regexp_matches(recordtypedesc,
        'Vacant Building|Tree|Construction|Shoreline|ECA|Weeds|Land Use'))
   OR recordtype = 'Unfit Building'
   OR (recordtypedesc IS NULL AND recordtype <> 'Tenant Relocation' AND regexp_matches(coalesce(description,''), '{KW}'))
""")
con.sql(f"""
CREATE TABLE beats AS SELECT beat, sector, first_precinct, geom FROM ST_Read('{RAW}/spd_beats.geojson')""")
con.sql(f"""
CREATE TABLE r AS
SELECT x.permitnum, x.propertyname, TRY_CAST(x.rentalhousingunits AS INT) units,
       x.registereddate, x.expiresdate, x.originaladdress1, x.originalzip,
       norm_addr(x.originaladdress1) addr_key,
       TRY_CAST(x.latitude AS DOUBLE) lat, TRY_CAST(x.longitude AS DOUBLE) lon, b.beat
FROM '{RAW}/rentals.parquet' x
LEFT JOIN beats b ON ST_Contains(b.geom, ST_Point(TRY_CAST(x.longitude AS DOUBLE), TRY_CAST(x.latitude AS DOUBLE)))
""")
con.sql("""
CREATE TABLE link AS
SELECT DISTINCT permitnum, recordnum, method FROM (
  SELECT r.permitnum, v.recordnum, 'address' method FROM r JOIN v USING (addr_key)
  UNION ALL
  SELECT r.permitnum, v.recordnum, 'same_point' FROM r JOIN v
    ON v.lat BETWEEN r.lat - 0.00001 AND r.lat + 0.00001 AND v.lon BETWEEN r.lon - 0.00001 AND r.lon + 0.00001
  WHERE r.addr_key <> v.addr_key)
""")
con.sql(f"""
CREATE TABLE crime_beat_month AS
SELECT beat, date_trunc('month', CAST(offense_date AS TIMESTAMP))::DATE offense_month, offense_category,
       nibrs_crime_against_category, offense_sub_category, count(*) offenses
FROM '{RAW}/crime.parquet' GROUP BY ALL
""")
con.sql(f"""
CREATE TABLE crime_points AS
SELECT offense_id, CAST(offense_date AS TIMESTAMP) offense_ts, offense_sub_category, block_address, beat,
       TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon
FROM '{RAW}/crime.parquet'
WHERE offense_category = 'PROPERTY CRIME' AND TRY_CAST(latitude AS DOUBLE) BETWEEN 47.45 AND 47.76
""")

files = {}
for t in ["v", "r", "link", "crime_beat_month", "crime_points"]:
    name = {"v": "violations_housing", "r": "rentals"}.get(t, t)
    p = OUT / f"{name}.parquet"
    con.sql(f"COPY {t} TO '{p}' (FORMAT parquet, COMPRESSION zstd)")
    files[name] = (con.sql(f"SELECT count(*) FROM {t}").fetchall()[0][0], p.stat().st_size)

# simplified beats for the web map (~5 m tolerance)
p = OUT / "spd_beats.geojson"
con.sql(f"""COPY (SELECT beat, sector, first_precinct, ST_SimplifyPreserveTopology(geom, 0.00005) geom FROM beats)
            TO '{p}' WITH (FORMAT gdal, DRIVER 'GeoJSON', LAYER_CREATION_OPTIONS 'COORDINATE_PRECISION=5')""")
files["spd_beats.geojson"] = (55, p.stat().st_size)

# same file without the free-text description, to show what that column costs
p = OUT / "_violations_housing_nodesc.parquet"
con.sql(f"COPY (SELECT * EXCLUDE (description) FROM v) TO '{p}' (FORMAT parquet, COMPRESSION zstd)")
files["(violations without description)"] = (None, p.stat().st_size)
p.unlink()

print(f"{'file':38s} {'rows':>9s} {'size':>9s}")
total = 0
for k, (n, s) in files.items():
    if not k.startswith("("):
        total += s
    print(f"{k:38s} {('' if n is None else f'{n:,}'):>9s} {s/1e6:8.2f}M")
print(f"{'TOTAL shipped':38s} {'':>9s} {total/1e6:8.2f}M")
print("\nlink table by method:", con.sql("SELECT method, count(*), count(DISTINCT permitnum) FROM link GROUP BY 1").fetchall())
print("rentals with >=1 linked housing record:",
      con.sql("SELECT count(DISTINCT permitnum) FROM link").fetchall()[0][0], "of", con.sql("SELECT count(*) FROM r").fetchall()[0][0])
