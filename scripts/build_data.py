"""Build the dashboard's data files from data/raw/ (run 03_fetch_raw.py first).

Writes to data/:
  rentals.parquet          one row per registered rental, with complaint/violation counts
  housing_records.parquet  one row per housing complaint or violation (no free-text description)
  rental_records.parquet   rental <-> record matches (same address, or same parcel point)
  crime.parquet            offenses by beat x month x category x subcategory, 36 complete months
  beats.parquet            SPD beats: precinct, area, center, simplified GeoJSON shape, 2020 population
  zip_beats.parquet        ZIP x beat, with rentals and units (for the ZIP filter)
  rents.parquet            median gross rent by ZIP (Census ACS 5-year)
  zip_crime.parquet        per ZIP: crime around it per area and per 1,000 residents (ratings)
  schools.parquet          public, charter and private schools with their ZIP (City of Seattle GIS)
  build_info.parquet       build date and data date ranges

Privacy: no landlord/contact names, no property names (they often hold a person's name),
no free-text complaint descriptions (written by tenants; can contain names and unit numbers).
"""
import json
import re
from datetime import date
from pathlib import Path

import duckdb
import pandas as pd

from address import normalize
from area_names import area_names

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data" / "raw", ROOT / "data"
TODAY = date.today()
RECORD_URL = "https://services.seattle.gov/portal/customize/LinkToRecord.aspx?altId="

con = duckdb.connect()
con.sql("LOAD spatial; SET geometry_always_xy = true;")
con.create_function("norm_addr", lambda a: normalize(a), ["VARCHAR"], "VARCHAR")

# --------------------------------------------------------------------------- housing filter
# Tested in 04_violations_filter_and_join.py; see FEASIBILITY.md section 2.
HOUSING_TYPES = """
       recordtypedesc ILIKE '%LandLord/Tenant%'
    OR (recordtypedesc ILIKE '%Emergency%' AND NOT regexp_matches(recordtypedesc,
          'Vacant Building|Tree|Construction|Shoreline|ECA|Weeds|Land Use'))
    OR recordtype = 'Unfit Building'
"""
KEYWORDS = (r"(?i)\b(no heat|heat(er|ing)?|hot water|mold|mould|leak\w*|sewage|pest|rodent|rats?|mice|"
            r"cockroach\w*|roach\w*|bed ?bugs?|elevator|tenant|landlord|apartment|smoke (detector|alarm)|"
            r"electrical|outlet|ceiling|plumbing|toilet|broken window|security deposit|evict\w*)\b")
# Keyword validation (DECISIONS.md #11): records about noise, short-term rentals or parking got in
# only through "apartment/tenant/landlord". Leave them out unless they also name a condition.
NOT_HOUSING = (r"(?i)\b(music|noise|noisy|loud|amplified|bass|party|parties|barking|airbnb|"
               r"short[- ]term rental|parking|garage door|towing|towed)\b")
CONDITION = (r"(?i)\b(no heat|heat(er|ing)?|hot water|mold|mould|leak\w*|sewage|sewer|pest|rodent|rats?|mice|"
             r"cockroach\w*|roach\w*|bed ?bugs?|elevator|smoke (detector|alarm)|electrical|wiring|outlet|"
             r"ceiling|plumbing|toilet|windows?|flood\w*|water)\b")

# Problem type from the description (and type field), first match wins. Physical problems are
# checked before tenant-rights words, so "no heat, landlord ignoring us" counts as heat.
PROBLEM_TYPES = [
    # City shorthand for tenant-rights cases (POTA = Prohibited Acts, TRAO = relocation assistance,
    # INRENT = rent increase) is checked first: those records are about rights, even if they mention repairs.
    ("Eviction, notices & rent", r"\bPOTA\b|\bTRAO\b|\bINRENT\b|rights? inquiry|tenant rights"),
    # Only a real LACK of heat or hot water; "hot water tank" or "space heater" alone doesn't count.
    ("Heat & hot water", r"no heat|without heat|lack of heat|insufficient heat|"
                         r"\bheat(ing)? (is |was |has )?(not|out|off|broken|doesn|does not|isn|stopped)|"
                         r"furnace|boiler|broiler|no hot water|without hot water|hot water (is |was )?(not|out|off)|"
                         r"luke ?warm|heaters? (is |are |was )?(broken|defective|not|doesn|does not)|\bno (heat|hot)"),
    ("Mold, leaks & moisture", r"mold|mould|leak|moisture|damp|water damage|flood|roof"),
    ("Plumbing & sewage", r"plumb|toilet|sewage|sewer|drain|clog|sink|shower|no water|water heater"),
    ("Pests", r"\bpest|rodent|\brats?\b|\bmice\b|mouse|roach|bed ?bug|insect|infest"),
    ("Garbage & sanitation", r"garbage|trash|dumpster|sanita|urine|feces|filth"),
    ("Electrical & fire safety", r"electric|outlet|wiring|\bpower\b|smoke (detector|alarm)|carbon monoxide|fire"),
    ("Elevator & access", r"elevator|wheelchair|disab|accessib"),
    ("Doors, windows & security", r"door|window|\block|security|intercom|gate"),
    ("Structure & repairs", r"ceiling|\bwalls?\b|floor|stair|structur|repair|broken|\bholes?\b|crack|unfit|unsafe"),
    ("Eviction, notices & rent", r"evict|notice|rent increase|raised? (the )?rent|lease|deposit|terminat|"
                                 r"move out|just cause|relocat|retaliat|locked out|changed (the )?locks|tenant rights|"
                                 r"rental agreement|rent\b"),
]
_problem_res = [(name, re.compile(rx, re.I)) for name, rx in PROBLEM_TYPES]


def problem_type(text: str | None) -> str:
    t = text or ""
    for name, rx in _problem_res:
        if rx.search(t):
            return name
    return "Other / not described"


v = con.sql(f"""
SELECT recordnum, recordtype, recordtypemapped, recordtypedesc, description,
       CAST(opendate AS DATE) opened_date, CAST(lastinspdate AS DATE) last_inspection_date,
       lastinspresult, statuscurrent, originaladdress1, originalzip,
       TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon,
       ({HOUSING_TYPES}) AS by_type
FROM '{RAW}/violations.parquet'
WHERE (({HOUSING_TYPES})
       OR (recordtypedesc IS NULL AND recordtype <> 'Tenant Relocation'
           AND regexp_matches(coalesce(description, ''), '{KEYWORDS}')
           AND NOT (regexp_matches(coalesce(description, ''), '{NOT_HOUSING}')
                    AND NOT regexp_matches(coalesce(description, ''), '{CONDITION}'))))
  AND CAST(opendate AS DATE) <= DATE '{TODAY}'          -- drop future-dated records
""").df()
v["by_type"] = v["by_type"].fillna(False)
v["problem_type"] = (v["description"].fillna("") + " " + v["recordtypedesc"].fillna("")).map(problem_type)
v["addr_key"] = v["originaladdress1"].map(normalize)
v = v.drop(columns=["description"])                      # privacy: never ship tenant-written text
con.register("v_df", v)

# --------------------------------------------------------------------------- rentals + ZIP fill
con.sql(f"""
CREATE TABLE beats_raw AS SELECT beat, sector, first_precinct, geom FROM ST_Read('{RAW}/spd_beats.geojson')""")
con.sql(f"""
CREATE TABLE r AS
SELECT x.permitnum, x.originaladdress1 address, norm_addr(x.originaladdress1) addr_key,
       CASE WHEN x.originalzip ~ '^981[0-9][0-9]$' THEN x.originalzip END AS zip_reported,
       TRY_CAST(x.rentalhousingunits AS INT) units,
       TRY_CAST(x.registereddate AS DATE) registered_date, TRY_CAST(x.expiresdate AS DATE) expires_date,
       TRY_CAST(x.latitude AS DOUBLE) lat, TRY_CAST(x.longitude AS DOUBLE) lon, b.beat
FROM '{RAW}/rentals.parquet' x
LEFT JOIN beats_raw b ON ST_Contains(b.geom, ST_Point(TRY_CAST(x.longitude AS DOUBLE), TRY_CAST(x.latitude AS DOUBLE)))
""")


def fill_zip(table: str, key: str) -> None:
    """Fill missing/invalid ZIPs with the most common ZIP of the 5 nearest rentals that have one
    (within ~1 km). Adds columns zip and zip_source."""
    con.sql(f"""
    CREATE OR REPLACE TABLE {table}_zipfill AS
    WITH need AS (SELECT {key}, lat, lon FROM {table} WHERE zip_reported IS NULL AND lat IS NOT NULL),
    cand AS (
      SELECT n.{key}, r.zip_reported zip,
             row_number() OVER (PARTITION BY n.{key}
               ORDER BY (r.lat - n.lat)^2 + ((r.lon - n.lon) * 0.674)^2) rk
      FROM need n JOIN r ON r.zip_reported IS NOT NULL
       AND r.lat BETWEEN n.lat - 0.009 AND n.lat + 0.009 AND r.lon BETWEEN n.lon - 0.013 AND n.lon + 0.013)
    SELECT {key}, mode(zip) zip FROM cand WHERE rk <= 5 GROUP BY 1""")
    con.sql(f"""
    CREATE OR REPLACE TABLE {table} AS
    SELECT t.*, coalesce(t.zip_reported, f.zip) zip,
           CASE WHEN t.zip_reported IS NOT NULL THEN 'Reported'
                WHEN f.zip IS NOT NULL THEN 'Filled from nearest rentals' ELSE 'Unknown' END zip_source
    FROM {table} t LEFT JOIN {table}_zipfill f USING ({key})""")


fill_zip("r", "permitnum")

# --------------------------------------------------------------------------- housing_records
con.sql("""
CREATE TABLE hr AS
SELECT recordnum, recordtypemapped, recordtype, recordtypedesc, problem_type, by_type,
       opened_date, last_inspection_date, lastinspresult, statuscurrent,
       originaladdress1, addr_key, lat, lon,
       CASE WHEN originalzip ~ '^981[0-9][0-9]$' THEN originalzip END zip_reported
FROM v_df""")
fill_zip("hr", "recordnum")
con.sql(f"""
CREATE TABLE housing_records AS
SELECT h.recordnum AS record_id,
       CASE recordtypemapped WHEN 'Case' THEN 'Violation' ELSE 'Complaint' END AS record_kind,
       recordtype AS record_type,
       coalesce(recordtypedesc, '(none)') AS record_categories,
       CASE WHEN by_type THEN 'Record type' ELSE 'Description keywords' END AS matched_by,
       NOT by_type AS included_by_keyword,
       problem_type,
       CASE WHEN problem_type = 'Eviction, notices & rent' THEN 'Tenant rights'
            WHEN problem_type = 'Other / not described' THEN 'Other'
            ELSE 'Living conditions' END AS problem_group,
       coalesce(recordtypedesc, '') ILIKE '%Emergency%' AS is_emergency,
       opened_date::DATE AS opened_date, last_inspection_date::DATE AS last_inspection_date,
       lastinspresult AS last_inspection_result,
       statuscurrent AS status,
       originaladdress1 AS address, zip, zip_source, lat, lon, b.beat,
       '{RECORD_URL}' || h.recordnum AS record_url
FROM hr h
LEFT JOIN beats_raw b ON ST_Contains(b.geom, ST_Point(h.lon, h.lat))
ORDER BY opened_date, record_id""")

# --------------------------------------------------------------------------- rental_records (links)
con.sql("""
CREATE TABLE rental_records AS
SELECT permit_id, record_id, min(match) AS match FROM (
  SELECT r.permitnum permit_id, h.recordnum record_id, '1 Same address' match
  FROM r JOIN hr h USING (addr_key)
  UNION ALL
  SELECT r.permitnum, h.recordnum, '2 Same parcel point'
  FROM r JOIN hr h
    ON h.lat BETWEEN r.lat - 0.00001 AND r.lat + 0.00001
   AND h.lon BETWEEN r.lon - 0.00001 AND r.lon + 0.00001
)
GROUP BY ALL""")
con.sql("UPDATE rental_records SET match = substr(match, 3)")
con.sql("CREATE TABLE rental_records_out AS SELECT * FROM rental_records ORDER BY permit_id, record_id")

# --------------------------------------------------------------------------- rentals
con.sql(f"""
CREATE TABLE rentals AS
WITH c AS (
  SELECT l.permit_id,
    count(*) FILTER (WHERE h.record_kind = 'Complaint') complaints_all,
    count(*) FILTER (WHERE h.record_kind = 'Violation') violations_all,
    count(*) FILTER (WHERE h.record_kind = 'Complaint' AND h.opened_date > DATE '{TODAY}' - INTERVAL 3 YEAR) complaints_3y,
    count(*) FILTER (WHERE h.record_kind = 'Violation' AND h.opened_date > DATE '{TODAY}' - INTERVAL 3 YEAR) violations_3y,
    max(h.opened_date) FILTER (WHERE h.record_kind = 'Complaint') last_complaint_date,
    max(h.opened_date) FILTER (WHERE h.record_kind = 'Violation') last_violation_date
  FROM rental_records l JOIN housing_records h USING (record_id) GROUP BY 1)
SELECT r.permitnum AS permit_id,
       -- building = all registrations at one normalized street address (condo towers register
       -- each unit separately: 1400 HUBBELL PL has 85 registrations)
       coalesce(r.addr_key, r.permitnum) AS building_id,
       count(*) OVER (PARTITION BY coalesce(r.addr_key, r.permitnum))::INT AS building_registrations,
       sum(r.units) OVER (PARTITION BY coalesce(r.addr_key, r.permitnum))::INT AS building_units,
       r.address, r.zip, r.zip_source, r.units,
       r.registered_date, r.expires_date, r.lat, r.lon, r.beat,
       coalesce(c.complaints_all, 0) complaints_all, coalesce(c.violations_all, 0) violations_all,
       coalesce(c.complaints_3y, 0) complaints_3y, coalesce(c.violations_3y, 0) violations_3y,
       c.last_complaint_date, c.last_violation_date,
       '{RECORD_URL}' || r.permitnum AS record_url
FROM r LEFT JOIN c ON c.permit_id = r.permitnum
ORDER BY permit_id""")

# --------------------------------------------------------------------------- crime
# 36 complete months, counted by SPD's own beat field (keeps redacted-location offenses).
m = TODAY.year * 12 + (TODAY.month - 1)
first_month = date((m - 36) // 12, (m - 36) % 12 + 1, 1)
this_month = date(TODAY.year, TODAY.month, 1)
con.sql(f"""
CREATE TABLE crime_agg AS
SELECT CASE WHEN beat IS NULL OR beat IN ('', '-') THEN 'Unknown' ELSE beat END AS beat,
       date_trunc('month', CAST(offense_date AS TIMESTAMP))::DATE AS offense_month,
       CASE offense_category WHEN 'VIOLENT CRIME' THEN 'Violent'
                             WHEN 'PROPERTY CRIME' THEN 'Property' ELSE 'Other' END AS crime_type,
       offense_sub_category,
       count(*)::INT AS offenses,
       count(*) FILTER (WHERE TRY_CAST(latitude AS DOUBLE) IS NULL
                           OR TRY_CAST(latitude AS DOUBLE) NOT BETWEEN 47.45 AND 47.76)::INT AS offenses_no_location
FROM '{RAW}/crime.parquet'
WHERE CAST(offense_date AS DATE) >= DATE '{first_month}' AND CAST(offense_date AS DATE) < DATE '{this_month}'
GROUP BY ALL ORDER BY ALL""")
con.sql("CREATE TABLE crime AS SELECT row_number() OVER ()::INT AS crime_row_id, * FROM crime_agg")

# --------------------------------------------------------------------------- beats + zip_beats
con.sql(f"""
CREATE TABLE beats AS
WITH p AS (SELECT beat, mode(precinct) precinct FROM '{RAW}/crime.parquet'
           WHERE precinct NOT IN ('-', 'UNKNOWN', 'OOJ') GROUP BY 1)
SELECT b.beat, b.sector, coalesce(p.precinct, b.first_precinct, 'n/a') AS precinct,
       round(ST_Area_Spheroid(b.geom) / 1e6, 3) AS area_km2,
       round(ST_Y(ST_Centroid(b.geom)), 5) AS center_lat, round(ST_X(ST_Centroid(b.geom)), 5) AS center_lon,
       ST_AsGeoJSON(ST_ReducePrecision(ST_SimplifyPreserveTopology(b.geom, 0.00005), 0.00001)) AS shape_geojson
FROM beats_raw b LEFT JOIN p USING (beat)
ORDER BY beat""")
# Plain names: each beat named after the neighborhood(s) it covers (scripts/area_names.py).
names = area_names(con, f"{RAW}/spd_beats.geojson", f"{RAW}/nma_nhoods_sub.geojson")
con.register("area_name_df", pd.DataFrame({"beat": list(names), "area_name": list(names.values())}))
con.sql("""CREATE OR REPLACE TABLE beats AS
SELECT b.*, coalesce(n.area_name, b.beat) AS area_name FROM beats b LEFT JOIN area_name_df n USING (beat) ORDER BY beat""")

# ZIP code shapes: King County GIS "Zipcodes for King County and Surrounding Area - Waterbody Removed",
# only the ZIP codes that have rentals.
con.sql(f"""
CREATE TABLE zips AS
SELECT ZIPCODE AS zip,
       round(ST_Area_Spheroid(ST_Union_Agg(geom)) / 1e6, 2) AS area_km2,
       ST_AsGeoJSON(ST_ReducePrecision(ST_SimplifyPreserveTopology(ST_Union_Agg(geom), 0.0001), 0.00001)) AS shape_geojson
FROM ST_Read('{RAW}/kc_zipcodes.geojson')
WHERE ZIPCODE IN (SELECT DISTINCT zip FROM rentals WHERE zip IS NOT NULL)
GROUP BY 1 ORDER BY 1""")
# Each ZIP's main neighborhoods (for "98103 · Fremont, Wallingford, Greenwood"): the Neighborhood Map Atlas
# sub-neighborhoods holding the most of the ZIP's rental homes, up to 3, each with at least 5% of them.
con.sql(f"""
CREATE OR REPLACE TABLE zips AS
WITH n AS (SELECT S_HOOD AS hood, ST_MakeValid(geom) AS geom FROM ST_Read('{RAW}/nma_nhoods_sub.geojson')),
h AS (SELECT r.zip, n.hood, sum(r.units) AS u FROM rentals r JOIN n ON ST_Contains(n.geom, ST_Point(r.lon, r.lat))
      WHERE r.zip IS NOT NULL AND r.lat IS NOT NULL GROUP BY ALL),
k AS (SELECT zip, hood, u / sum(u) OVER (PARTITION BY zip) AS share,
             row_number() OVER (PARTITION BY zip ORDER BY u DESC, hood) AS rk FROM h),
names AS (SELECT zip, string_agg(hood, ', ' ORDER BY rk) AS neighborhoods FROM k WHERE rk <= 3 AND share >= 0.05 GROUP BY zip)
SELECT z.*, names.neighborhoods FROM zips z LEFT JOIN names USING (zip) ORDER BY zip""")

# Crime by type: crimes per beat and plain-language type, same 36 complete months as crime.parquet.
# "Not Reportable to NIBRS" is a record-keeping label, not a type of crime, so it's left out.
PLAIN = {
    "Theft From Motor Vehicle": "Theft from cars", "Burglary/Breaking & Entering": "Burglary",
    "Destruction/Damage/Vandalism of Property": "Vandalism", "Motor Vehicle Theft": "Car theft",
    "All Other Larceny": "Other theft", "Simple Assault": "Simple assault",
    "Theft of Motor Vehicle Parts or Accessories": "Theft of car parts", "Shoplifting": "Shoplifting",
    "Aggravated Assault": "Aggravated assault", "All Other Offenses": "All other crimes", "Family Offenses, Nonviolent": "Family crimes, nonviolent",
    "Intimidation": "Threats", "Theft From Building": "Theft from buildings", "Robbery": "Robbery",
    "Trespass of Real": "Trespassing", "Violation of No Contact Orders": "No-contact order violations",
    "Drug/Narcotic Violations": "Drug crimes", "Driving Under the Influence": "Drunk driving",
    "Weapon Law Violations": "Weapon crimes", "Stolen Property Offenses": "Stolen property",
    "Rape": "Rape", "Murder & Nonnegligent Manslaughter": "Homicide", "Pocket-picking": "Pickpocketing",
    "Purse-snatching": "Purse snatching", "Arson": "Arson", "Theft From Coin-Operated Machine or Device": "Other theft",
    "Embezzlement": "Fraud", "Counterfeiting/Forgery": "Fraud",
}
FRAUD = ("Fraud", "Identity Theft", "False Pretenses", "Swindle", "Impersonation", "Hacking", "Wire")
def plain_type(d: str | None) -> str:
    d = d or ""
    if d in PLAIN:
        return PLAIN[d]
    if any(k in d for k in FRAUD):
        return "Fraud"
    return d[:1].upper() + d[1:].lower() if d else "All other crimes"
types = con.sql(f"""
SELECT CASE WHEN beat IS NULL OR beat IN ('', '-') THEN 'Unknown' ELSE beat END AS beat,
       CASE offense_category WHEN 'VIOLENT CRIME' THEN 'Violent' WHEN 'PROPERTY CRIME' THEN 'Property' ELSE 'Other' END AS crime_type,
       nibrs_offense_code_description AS description, count(*)::INT AS offenses,
       -- last 12 complete months and the 12 before, for "Which crimes went up or down?"
       count(*) FILTER (WHERE CAST(offense_date AS DATE) >= DATE '{this_month}' - INTERVAL 12 MONTH)::INT AS offenses_last_12,
       count(*) FILTER (WHERE CAST(offense_date AS DATE) >= DATE '{this_month}' - INTERVAL 24 MONTH
                          AND CAST(offense_date AS DATE) < DATE '{this_month}' - INTERVAL 12 MONTH)::INT AS offenses_prev_12
FROM '{RAW}/crime.parquet'
WHERE CAST(offense_date AS DATE) >= DATE '{first_month}' AND CAST(offense_date AS DATE) < DATE '{this_month}'
  AND coalesce(nibrs_offense_code_description, '') <> 'Not Reportable to NIBRS'
GROUP BY ALL""").df()
types["plain_type"] = types["description"].map(plain_type)
con.register("types_df", types)
con.sql("""CREATE TABLE crime_types AS
SELECT row_number() OVER (ORDER BY beat, crime_type, plain_type)::INT AS type_row_id, * FROM (
  SELECT beat, crime_type, plain_type, sum(offenses)::INT AS offenses,
         sum(offenses_last_12)::INT AS offenses_last_12, sum(offenses_prev_12)::INT AS offenses_prev_12
  FROM types_df GROUP BY ALL)""")
con.sql("""
CREATE TABLE zip_beats AS
-- A beat counts for a ZIP only if it holds at least 5% of the ZIP's rentals or 10 rentals, whichever is
-- smaller (DECISIONS.md #32). Stray rentals (a ZIP typo, a building on the line) no longer pull in a beat.
WITH zb AS (SELECT zip, beat, count(*)::INT AS rentals, sum(units)::INT AS units,
                   count(DISTINCT building_id)::INT AS buildings
            FROM rentals WHERE zip IS NOT NULL AND beat IS NOT NULL GROUP BY ALL),
     zt AS (SELECT zip, count(*) AS n FROM rentals WHERE zip IS NOT NULL GROUP BY 1)
SELECT zb.zip, zb.beat, zb.rentals, zb.units, zb.buildings
FROM zb JOIN zt USING (zip)
WHERE zb.rentals >= least(0.05 * zt.n, 10)
ORDER BY ALL""")

# Rent: Census ACS 2020-2024 5-year median gross rent (B25064) by ZCTA, plus Seattle city.
ACS_FILE = RAW / "acsdt5y2024-b25064.dat"
RENT_YEARS = "2020–2024"
con.sql(f"""CREATE TABLE acs AS SELECT GEO_ID, TRY_CAST(B25064_E001 AS INT) rent, TRY_CAST(B25064_M001 AS INT) moe
             FROM read_csv('{ACS_FILE}', delim='|', header=true, all_varchar=true)""")
con.sql("""CREATE TABLE rents AS
SELECT right(GEO_ID, 5) AS zip, rent AS median_rent, moe AS rent_moe
FROM acs WHERE GEO_ID LIKE '860Z200US%' AND right(GEO_ID, 5) IN (SELECT zip FROM zips) AND rent > 0
ORDER BY zip""")
seattle_rent, seattle_moe = con.sql("SELECT rent, moe FROM acs WHERE GEO_ID = '1600000US5363000'").fetchall()[0]

# Population: Census 2020 count (TIGER/Line 2020 blocks, POP20). Each King County block goes to the
# beat that contains its inside point; blocks outside every beat (outside Seattle) are dropped.
POP_ZIP = RAW / "tl_2020_53_tabblock20.zip"
con.sql(f"""CREATE TABLE blocks AS
SELECT POP20::INT AS pop, ST_Point(INTPTLON20::DOUBLE, INTPTLAT20::DOUBLE) AS pt
FROM ST_Read('/vsizip/{POP_ZIP.as_posix()}/tl_2020_53_tabblock20.shp') WHERE COUNTYFP20 = '033' AND POP20 > 0""")
con.sql("""CREATE TABLE beat_pop AS
SELECT b.beat, sum(k.pop)::INT AS population FROM beats_raw b JOIN blocks k ON ST_Contains(b.geom, k.pt) GROUP BY 1""")
con.sql("""CREATE OR REPLACE TABLE beats AS
SELECT b.*, coalesce(p.population, 0)::INT AS population_2020 FROM beats b LEFT JOIN beat_pop p USING (beat) ORDER BY beat""")

# Per ZIP, for the ZIP ratings: crime in the beats that hold the ZIP's rentals (the same beats as the
# ZIP filter), two ways: (a) crimes a year in the average one of those beats, (b) crimes a year per
# 1,000 residents of those beats. The page ranks ZIPs with 500+ rental homes into fifths.
con.sql("""
CREATE TABLE zip_crime AS
WITH bc AS (
  SELECT beat, sum(offenses) FILTER (WHERE crime_type = 'Violent') * 12.0 / count(DISTINCT offense_month) AS v,
               sum(offenses) FILTER (WHERE crime_type = 'Property') * 12.0 / count(DISTINCT offense_month) AS p
  FROM crime GROUP BY 1),
zb AS (SELECT zip, beat FROM zip_beats),
homes AS (SELECT zip, sum(units)::INT AS rental_homes FROM rentals WHERE zip IS NOT NULL GROUP BY 1),
-- Work-and-visit areas: fewer than 6,000 residents and more than twice Seattle's crime per resident
-- (downtown, SODO, the Industrial District, Georgetown). A ZIP with one gets the "workers and visitors"
-- note on its crime ratings (DECISIONS.md #32).
city AS (SELECT sum(bc.v + bc.p) / sum(bp.population) AS rate FROM bc JOIN beat_pop bp USING (beat)),
busy AS (SELECT bc.beat FROM bc JOIN beat_pop bp USING (beat), city
         WHERE bp.population < 6000 AND (bc.v + bc.p) / bp.population > 2 * city.rate)
SELECT zb.zip, any_value(homes.rental_homes) AS rental_homes, count(*)::INT AS areas,
       sum(bp.population)::INT AS population,
       count(busy.beat)::INT AS visitor_areas,
       round(avg(bc.v), 1) AS violent_per_area, round(avg(bc.p), 1) AS property_per_area,
       round(1000 * sum(bc.v) / sum(bp.population), 2) AS violent_per_1000,
       round(1000 * sum(bc.p) / sum(bp.population), 2) AS property_per_1000
FROM zb JOIN bc USING (beat) JOIN beat_pop bp USING (beat) JOIN homes USING (zip) LEFT JOIN busy USING (beat)
GROUP BY zb.zip ORDER BY zb.zip""")
seattle_pop = con.sql("SELECT sum(population) FROM beat_pop").fetchall()[0][0]

# Schools (City of Seattle GIS): public (Seattle Public Schools, active or interim sites), charter and
# private. Counts and locations only: no names, ratings or scores. Each school's ZIP comes from the ZIP
# shapes (the point inside the King County ZIP polygon), so it matches the rest of the site.
con.sql(f"""
CREATE TABLE schools AS
WITH s AS (
  SELECT 'Public' AS kind, GRADE AS grades, geom FROM ST_Read('{RAW}/schools_public.geojson')
  UNION ALL SELECT 'Charter', replace(GRADE, ' ', ''), geom FROM ST_Read('{RAW}/schools_charter.geojson')
  UNION ALL SELECT 'Private', NULL, geom FROM ST_Read('{RAW}/schools_private.geojson')),
z AS (SELECT ZIPCODE AS zip, ST_MakeValid(geom) AS geom FROM ST_Read('{RAW}/kc_zipcodes.geojson'))
SELECT row_number() OVER (ORDER BY s.kind, ST_Y(s.geom), ST_X(s.geom))::INT AS school_id, s.kind, s.grades,
       round(ST_Y(s.geom), 6) AS lat, round(ST_X(s.geom), 6) AS lon,
       (SELECT min(z.zip) FROM z WHERE ST_Contains(z.geom, s.geom)) AS zip
FROM s WHERE s.geom IS NOT NULL""")

# Distance to the nearest supermarket (OpenStreetMap shop=supermarket, (c) OpenStreetMap contributors).
# Straight-line (great-circle) miles from each property (the average point of its rows) to the nearest
# store, stores outside the city included. ZIP: the middle value (median) across its properties.
osm = json.loads((RAW / "osm_supermarkets.json").read_text(encoding="utf-8"))["elements"]
stores = sorted({(round(e.get("lat") or e["center"]["lat"], 6), round(e.get("lon") or e["center"]["lon"], 6))
                 for e in osm if e.get("lat") or e.get("center")})
con.sql("CREATE TABLE supermarkets (lat DOUBLE, lon DOUBLE)")
con.executemany("INSERT INTO supermarkets VALUES (?, ?)", stores)
con.sql("""
CREATE TABLE property_super AS
WITH p AS (SELECT building_id, avg(lat) lat, avg(lon) lon FROM rentals WHERE lat IS NOT NULL GROUP BY 1)
SELECT p.building_id,
       round(min(3958.8 * 2 * asin(sqrt(power(sin(radians(s.lat - p.lat) / 2), 2)
             + cos(radians(p.lat)) * cos(radians(s.lat)) * power(sin(radians(s.lon - p.lon) / 2), 2)))), 2) AS supermarket_miles
FROM p CROSS JOIN supermarkets s GROUP BY 1""")
con.sql("""CREATE OR REPLACE TABLE rentals AS
SELECT r.*, ps.supermarket_miles FROM rentals r LEFT JOIN property_super ps USING (building_id) ORDER BY permit_id""")
con.sql("""CREATE OR REPLACE TABLE zips AS
WITH b AS (SELECT DISTINCT building_id, zip, supermarket_miles FROM rentals WHERE supermarket_miles IS NOT NULL),
m AS (SELECT zip, round(median(supermarket_miles), 2) AS supermarket_miles, count(*)::INT AS supermarket_properties FROM b GROUP BY 1)
SELECT z.*, m.supermarket_miles, m.supermarket_properties FROM zips z LEFT JOIN m USING (zip) ORDER BY zip""")

con.sql(f"""
CREATE TABLE build_info AS
SELECT DATE '{TODAY}' AS built_on,
       (SELECT min(offense_month) FROM crime) AS crime_first_month,
       (SELECT max(offense_month) FROM crime) AS crime_last_month,
       (SELECT count(DISTINCT offense_month) FROM crime)::INT AS crime_months,
       (SELECT max(opened_date) FROM housing_records) AS housing_newest_record,
       (SELECT max(registered_date) FROM rentals) AS rentals_newest_registration,
       {seattle_rent}::INT AS seattle_median_rent, {seattle_moe}::INT AS seattle_rent_moe,
       '{RENT_YEARS}' AS rent_years, {seattle_pop}::INT AS seattle_population_2020""")

# --------------------------------------------------------------------------- write + checks
TABLES = {"rentals": "rentals", "housing_records": "housing_records", "rental_records": "rental_records_out",
          "crime": "crime", "crime_types": "crime_types", "beats": "beats", "zips": "zips",
          "zip_beats": "zip_beats", "rents": "rents", "zip_crime": "zip_crime", "schools": "schools", "build_info": "build_info"}
MIN_ROWS = {"rentals": 20_000, "housing_records": 30_000, "rental_records": 20_000,
            "crime": 10_000, "crime_types": 500, "beats": 50, "zips": 25, "zip_beats": 80, "rents": 25, "zip_crime": 25, "schools": 150, "build_info": 1}

print(f"{'file':28s} {'rows':>9s} {'size':>9s}")
total = 0
for name, table in TABLES.items():
    n = con.sql(f"SELECT count(*) FROM {table}").fetchall()[0][0]
    if n < MIN_ROWS[name]:
        raise SystemExit(f"CHECK FAILED: {name} has only {n} rows (expected >= {MIN_ROWS[name]}); nothing written")
for name, table in TABLES.items():
    path = OUT / f"{name}.parquet"
    con.sql(f"COPY {table} TO '{path}' (FORMAT parquet, COMPRESSION zstd)")
    n = con.sql(f"SELECT count(*) FROM {table}").fetchall()[0][0]
    total += path.stat().st_size
    print(f"{name + '.parquet':28s} {n:>9,} {path.stat().st_size/1e6:8.2f}M")
print(f"{'TOTAL':28s} {'':>9s} {total/1e6:8.2f}M   (GitHub: 100 MB per file, ~1 GB per Pages site)")
