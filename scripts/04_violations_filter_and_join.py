"""Check 2 (filter) + Check 3 (join): housing filter counts, then rentals <-> violations by address and by distance.

Reads data/raw/{violations,rentals}.parquet produced by 03_fetch_raw.py.
"""
from pathlib import Path

import duckdb
import pandas as pd

from address import normalize

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
pd.set_option("display.width", 220, "display.max_colwidth", 48, "display.max_rows", 100)
con = duckdb.connect()
con.sql("LOAD spatial; SET geometry_always_xy = true;")

# ---------------------------------------------------------------- housing filter
# Housing problems = any LandLord/Tenant record, "Emergency" records that are not about
# trees / construction / vacant buildings / shorelines, and Unfit Building cases.
HOUSING_SQL = """
    (   recordtypedesc ILIKE '%LandLord/Tenant%'
     OR (recordtypedesc ILIKE '%Emergency%' AND NOT regexp_matches(recordtypedesc,
            'Vacant Building|Tree|Construction|Shoreline|ECA|Weeds|Land Use'))
     OR recordtype = 'Unfit Building')
"""
# Optional rescue of records with no recordtypedesc, by keywords in the free-text description.
KEYWORD_RE = (r"(?i)\b(no heat|heat(er|ing)?|hot water|mold|mould|leak\w*|sewage|pest|rodent|rats?|mice|"
              r"cockroach\w*|roach\w*|bed ?bugs?|elevator|tenant|landlord|apartment|smoke (detector|alarm)|"
              r"electrical|outlet|ceiling|plumbing|toilet|broken window|security deposit|evict\w*)\b")

v = con.sql(f"""
    SELECT *, {HOUSING_SQL} AS is_housing,
           recordtypedesc IS NULL AND recordtype <> 'Tenant Relocation' AND regexp_matches(coalesce(description,''), '{KEYWORD_RE}') AS is_housing_kw,
           TRY_CAST(latitude AS DOUBLE) AS lat, TRY_CAST(longitude AS DOUBLE) AS lon,
           CAST(opendate AS TIMESTAMP) AS opened
    FROM '{RAW}/violations.parquet'
""").df()
v["is_housing"] = v["is_housing"].fillna(False)

print("== Housing filter")
tot = len(v)
core = v["is_housing"].sum()
kw = v["is_housing_kw"].sum()
print(f"all records                         {tot:>8,}")
print(f"core housing filter                 {core:>8,}  ({core/tot:.1%})")
print(f"  + keyword rescue of blank desc    {kw:>8,}")
print(f"core + keyword                      {core+kw:>8,}")
h = v[v.is_housing]
print("\ncore housing by recordtypemapped / recordtype:")
print(h.groupby(["recordtypemapped", "recordtype"]).size().rename("n").to_string())
print("\ncore housing by open year (last 6):")
print(h.groupby(h.opened.dt.year).size().tail(6).to_string())
print("\nkeyword-rescued examples:")
for d in v[v.is_housing_kw].sample(8, random_state=1)["description"]:
    print("  -", (d or "")[:120].replace("\n", " "))

# ---------------------------------------------------------------- address normalization
r = con.sql(f"""SELECT *, TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon
                FROM '{RAW}/rentals.parquet'""").df()
for df in (r, v):
    df["addr_exact"] = df["originaladdress1"].map(lambda a: normalize(a, keep_unit=True))
    df["addr_base"] = df["originaladdress1"].map(normalize)

print("\n== Rentals")
print(f"registrations {len(r):,}, distinct base addresses {r.addr_base.nunique():,}, "
      f"missing coords {r.lat.isna().sum():,}, status values {r.statuscurrent.value_counts().to_dict()}")

con.register("r", r)
con.register("v", v)
three_years = "v.opened >= now() - INTERVAL 3 YEAR"

def pct_matched(key: str, where: str = "TRUE") -> tuple[int, float]:
    n = con.sql(f"""SELECT count(DISTINCT r.permitnum) FROM r
                    WHERE EXISTS (SELECT 1 FROM v WHERE v.{key} = r.{key} AND {where})""").fetchall()[0][0]
    return n, n / len(r)

# 20 m proximity: band join on lat/lon, then exact great-circle distance.
con.sql("""
CREATE TABLE near AS
SELECT r.permitnum, v.recordnum, r.addr_base AS r_addr, v.addr_base AS v_addr,
       ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat)) AS dist_m,
       v.is_housing, v.opened
FROM r JOIN v
  ON v.lat BETWEEN r.lat - 0.00020 AND r.lat + 0.00020
 AND v.lon BETWEEN r.lon - 0.00030 AND r.lon + 0.00030
WHERE r.lat IS NOT NULL AND v.lat IS NOT NULL
""")
con.sql("DELETE FROM near WHERE dist_m > 20")

def pct_near(where: str = "TRUE", maxd: float = 20) -> tuple[int, float]:
    n = con.sql(f"SELECT count(DISTINCT permitnum) FROM near v WHERE dist_m <= {maxd} AND {where}").fetchall()[0][0]
    return n, n / len(r)

print("\n== Share of rental registrations with >=1 matching record")
rows = []
for label, where in [("any record, all time", "TRUE"), ("housing filter, all time", "v.is_housing"),
                     ("any record, last 3y", three_years), ("housing filter, last 3y", f"v.is_housing AND {three_years}")]:
    rows.append({
        "subset": label,
        "exact address": "{:,} ({:.1%})".format(*pct_matched("addr_exact", where)),
        "address w/o unit": "{:,} ({:.1%})".format(*pct_matched("addr_base", where)),
        "same point (<1 m)": "{:,} ({:.1%})".format(*pct_near(where, 1)),
        "within 20 m": "{:,} ({:.1%})".format(*pct_near(where, 20)),
    })
print(pd.DataFrame(rows).to_string(index=False))

# ---------------------------------------------------------------- compare methods (housing, all time)
cmp = con.sql("""
WITH a AS (SELECT DISTINCT r.permitnum FROM r JOIN v USING (addr_base) WHERE v.is_housing),
     g AS (SELECT DISTINCT permitnum FROM near WHERE is_housing)
SELECT (a.permitnum IS NOT NULL) AS by_address, (g.permitnum IS NOT NULL) AS by_20m, count(*) AS rentals
FROM r LEFT JOIN a USING (permitnum) LEFT JOIN g USING (permitnum)
GROUP BY ALL ORDER BY ALL
""").df()
print("\n== Method agreement (housing records, all time)")
print(cmp.to_string(index=False))

print("\n== How far apart are address matches? (housing, distinct pairs)")
print(con.sql("""
SELECT CASE WHEN d IS NULL THEN 'no coords' WHEN d < 1 THEN '<1 m' WHEN d < 20 THEN '1-20 m'
            WHEN d < 100 THEN '20-100 m' ELSE '>100 m' END AS bucket, count(*) n
FROM (SELECT ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat)) d
      FROM r JOIN v USING (addr_base) WHERE v.is_housing)
GROUP BY 1 ORDER BY 2 DESC""").df().to_string(index=False))

print("\n== Proximity matches with a DIFFERENT address: how often, and at what distance")
print(con.sql("""
SELECT CASE WHEN dist_m < 1 THEN '<1 m' WHEN dist_m < 5 THEN '1-5 m' WHEN dist_m < 10 THEN '5-10 m' ELSE '10-20 m' END b,
       count(*) n FROM near WHERE is_housing AND r_addr <> v_addr GROUP BY 1 ORDER BY 1""").df().to_string(index=False))

print("\n== 10 example address matches (housing): 5 where the raw text differed, 5 plain")
print(con.sql("""
(SELECT r.originaladdress1 AS rental_addr, v.originaladdress1 AS violation_addr, v.recordtype,
        v.recordtypedesc, strftime(v.opened, '%Y-%m-%d') opened,
        round(ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat)), 1) dist_m
 FROM r JOIN v USING (addr_base) WHERE v.is_housing AND r.originaladdress1 <> v.originaladdress1
 ORDER BY hash(v.recordnum) LIMIT 5)
UNION ALL
(SELECT r.originaladdress1, v.originaladdress1, v.recordtype, v.recordtypedesc, strftime(v.opened, '%Y-%m-%d'),
        round(ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat)), 1)
 FROM r JOIN v USING (addr_base) WHERE v.is_housing AND r.originaladdress1 = v.originaladdress1
 ORDER BY hash(v.recordnum) LIMIT 5)""").df().to_string(index=False))

for label, cond in [("SAME POINT (<1 m), different address", "n.dist_m < 1"),
                    ("1-20 m away, different address", "n.dist_m >= 1")]:
    print(f"\n== 10 possible misses: housing record {label}")
    print(con.sql(f"""
    SELECT r.originaladdress1 rental_addr, r.rentalhousingunits units, v.originaladdress1 violation_addr,
           round(n.dist_m, 1) dist_m, v.recordtypedesc, left(v.description, 60) description
    FROM near n JOIN r USING (permitnum) JOIN v USING (recordnum)
    WHERE n.is_housing AND n.r_addr <> n.v_addr AND {cond}
      AND n.permitnum NOT IN (SELECT r2.permitnum FROM r r2 JOIN v v2 USING (addr_base) WHERE v2.is_housing)
    ORDER BY hash(n.recordnum) LIMIT 10""").df().to_string(index=False))

print("\n== Rentals with no housing record at the address or within 20 m: sample")
print(con.sql("""
SELECT originaladdress1, rentalhousingunits, propertyname FROM r
WHERE permitnum NOT IN (SELECT permitnum FROM near WHERE is_housing)
  AND addr_base NOT IN (SELECT addr_base FROM v WHERE is_housing AND addr_base IS NOT NULL)
ORDER BY hash(permitnum) LIMIT 5""").df().to_string(index=False))
print("\n== Units: matched share weighted by rental units (housing, address w/o unit)")
print(con.sql("""
SELECT sum(TRY_CAST(rentalhousingunits AS INT)) FILTER (WHERE addr_base IN (SELECT addr_base FROM v WHERE is_housing)) / sum(TRY_CAST(rentalhousingunits AS INT)) AS share_of_units
FROM r""").fetchall()[0])

print("\n== Recommended: address (w/o unit) OR same geocoded point (<1 m)")
for label, where in [("housing, all time", "v.is_housing"),
                     ("housing, last 3y", "v.is_housing AND v.opened >= now() - INTERVAL 3 YEAR"),
                     ("housing Case (violation) only, all time", "v.is_housing AND v.recordtypemapped = 'Case'")]:
    n = con.sql(f"""
    SELECT count(DISTINCT permitnum) FROM (
      SELECT r.permitnum FROM r JOIN v USING (addr_base) WHERE {where}
      UNION
      SELECT n.permitnum FROM near n JOIN v USING (recordnum) WHERE n.dist_m < 1 AND {where})""").fetchall()[0][0]
    print(f"  {label:42s} {n:>6,} ({n/len(r):.1%})")

print("\n== Address matches more than 100 m apart (possible same street number in another part of town)")
print(con.sql("""
SELECT r.originaladdress1, r.originalzip r_zip, v.originaladdress1, v.originalzip v_zip,
       round(ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat))) dist_m
FROM r JOIN v USING (addr_base) WHERE v.is_housing
  AND ST_Distance_Sphere(ST_Point(r.lon, r.lat), ST_Point(v.lon, v.lat)) > 100
ORDER BY dist_m DESC LIMIT 9""").df().to_string(index=False))
