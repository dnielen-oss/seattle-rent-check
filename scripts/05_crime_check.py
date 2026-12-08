"""Check 4: crime coordinates, beat/neighborhood coverage, spatial join of rentals and crimes to SPD beats.

Reads data/raw/crime.parquet, rentals.parquet, spd_beats.geojson, nma_nhoods_sub.geojson.
"""
from pathlib import Path

import duckdb
import pandas as pd

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
pd.set_option("display.width", 200, "display.max_rows", 100)
con = duckdb.connect()
con.sql("LOAD spatial; SET geometry_always_xy = true;")

con.sql(f"""
CREATE TABLE crime AS
SELECT *,
  CAST(offense_date AS TIMESTAMP) AS offense_ts,
  TRY_CAST(latitude AS DOUBLE)  AS lat,
  TRY_CAST(longitude AS DOUBLE) AS lon
FROM '{RAW}/crime.parquet'""")
con.sql("""
ALTER TABLE crime ADD COLUMN coords_ok BOOLEAN;
UPDATE crime SET coords_ok = coalesce(lat BETWEEN 47.45 AND 47.76 AND lon BETWEEN -122.46 AND -122.22, false);
""")

print("== Crime, last 3 years")
print(con.sql("""
SELECT count(*) offense_rows, count(DISTINCT report_number) reports,
       min(offense_ts)::DATE first_day, max(offense_ts)::DATE last_day,
       count(*) FILTER (WHERE latitude = 'REDACTED' OR longitude = 'REDACTED') redacted,
       count(*) FILTER (WHERE TRY_CAST(latitude AS DOUBLE) = -1 OR TRY_CAST(longitude AS DOUBLE) = -1) minus_one,
       count(*) FILTER (WHERE latitude IS NULL) null_lat,
       count(*) FILTER (WHERE coords_ok) usable_coords,
       round(100.0 * count(*) FILTER (WHERE coords_ok) / count(*), 1) pct_usable,
       count(*) FILTER (WHERE beat IS NOT NULL AND beat NOT IN ('-', '', 'UNKNOWN', '99')) has_beat,
       count(*) FILTER (WHERE neighborhood IS NOT NULL AND neighborhood NOT IN ('-', '', 'UNKNOWN')) has_nhood,
       count(*) FILTER (WHERE NOT coords_ok AND beat IS NOT NULL AND beat NOT IN ('-', '', 'UNKNOWN', '99')) beat_but_no_coords
FROM crime""").df().T.to_string(header=False))

print("\n== Non-numeric / odd latitude values")
print(con.sql("""SELECT latitude, count(*) n FROM crime WHERE lat IS NULL OR NOT coords_ok
                 GROUP BY 1 ORDER BY 2 DESC LIMIT 8""").df().to_string(index=False))

print("\n== offense_category  x  nibrs_crime_against_category")
print(con.sql("""SELECT offense_category, nibrs_crime_against_category, count(*) n FROM crime
                 GROUP BY ALL ORDER BY n DESC""").df().to_string(index=False))

print("\n== Redaction by category (share of rows without usable coordinates)")
print(con.sql("""SELECT offense_category, count(*) n,
                 round(100.0 * count(*) FILTER (WHERE NOT coords_ok) / count(*), 1) pct_no_coords
                 FROM crime GROUP BY 1 ORDER BY n DESC""").df().to_string(index=False))

print("\n== Distinct beat / neighborhood values in the crime data")
print(con.sql("SELECT count(DISTINCT beat) beats, count(DISTINCT neighborhood) nhoods FROM crime").df().to_string(index=False))
print(con.sql("SELECT neighborhood, count(*) n FROM crime GROUP BY 1 ORDER BY 2 DESC LIMIT 6").df().to_string(index=False))

# ------------------------------------------------------------------ boundary layers
con.sql(f"CREATE TABLE beats AS SELECT beat AS poly_beat, sector, first_precinct, geom FROM ST_Read('{RAW}/spd_beats.geojson')")
con.sql(f"CREATE TABLE nhoods AS SELECT L_HOOD, S_HOOD, geom FROM ST_Read('{RAW}/nma_nhoods_sub.geojson')")
print("\n== Beat polygons:", con.sql("SELECT count(*), count(DISTINCT poly_beat) FROM beats").fetchall()[0],
      "| sample:", [b[0] for b in con.sql("SELECT poly_beat FROM beats ORDER BY 1 LIMIT 60").fetchall()])
print("   crime beats not in polygons:",
      [b[0] for b in con.sql("SELECT DISTINCT beat FROM crime WHERE beat NOT IN (SELECT poly_beat FROM beats) ORDER BY 1").fetchall()])

con.sql("""
CREATE TABLE crime_beat AS
SELECT c.offense_id, c.offense_category, c.nibrs_crime_against_category, c.beat AS spd_beat, b.poly_beat
FROM crime c JOIN beats b ON ST_Contains(b.geom, ST_Point(c.lon, c.lat))
WHERE c.coords_ok""")
print("\n== Crime points assigned to a beat polygon:",
      con.sql("SELECT count(*) FROM crime_beat").fetchall()[0][0], "of",
      con.sql("SELECT count(*) FROM crime WHERE coords_ok").fetchall()[0][0], "usable")
print("   polygon beat == SPD beat field:",
      con.sql("SELECT round(100.0*avg((poly_beat = spd_beat)::INT),1) FROM crime_beat").fetchall()[0][0], "%")

con.sql(f"""
CREATE TABLE rentals AS
SELECT permitnum, originaladdress1, TRY_CAST(rentalhousingunits AS INT) units,
       TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon
FROM '{RAW}/rentals.parquet'""")
con.sql("""
CREATE TABLE rental_area AS
SELECT r.permitnum, b.poly_beat, n.L_HOOD, n.S_HOOD
FROM rentals r
LEFT JOIN beats  b ON ST_Contains(b.geom, ST_Point(r.lon, r.lat))
LEFT JOIN nhoods n ON ST_Contains(n.geom, ST_Point(r.lon, r.lat))""")
print("\n== Rentals assigned to an area")
print(con.sql("""SELECT count(*) rentals, count(poly_beat) with_beat, count(S_HOOD) with_nhood,
                 count(*) - count(poly_beat) no_beat FROM rental_area""").df().to_string(index=False))

print("\n== Crimes per beat, last 3 years (top 10 by total), with rental counts")
per_beat = con.sql("""
WITH c AS (
  SELECT poly_beat,
         count(*) total,
         count(*) FILTER (WHERE offense_category = 'VIOLENT CRIME')  violent,
         count(*) FILTER (WHERE offense_category = 'PROPERTY CRIME') property,
         count(*) FILTER (WHERE offense_category NOT IN ('VIOLENT CRIME','PROPERTY CRIME')) other
  FROM crime_beat GROUP BY 1),
r AS (SELECT poly_beat, count(*) rentals FROM rental_area GROUP BY 1),
a AS (SELECT poly_beat, ST_Area_Spheroid(geom) / 1e6 km2 FROM beats)
SELECT c.*, r.rentals, round(a.km2, 2) km2,
       round(c.violent / a.km2 / 3, 1)  violent_per_km2_yr,
       round(c.property / a.km2 / 3, 1) property_per_km2_yr
FROM c LEFT JOIN r USING (poly_beat) LEFT JOIN a USING (poly_beat)
ORDER BY total DESC""").df()
print(per_beat.head(10).to_string(index=False))
print("\n   ... bottom 5:")
print(per_beat.tail(5).to_string(index=False))
print("\n   median violent / property per beat over 3 years:",
      per_beat.violent.median(), "/", per_beat.property.median())

print("\n== Crimes per Neighborhood Map Atlas district (L_HOOD), top 8")
print(con.sql("""
SELECT n.L_HOOD, count(*) total,
       count(*) FILTER (WHERE c.offense_category = 'VIOLENT CRIME')  violent,
       count(*) FILTER (WHERE c.offense_category = 'PROPERTY CRIME') property
FROM crime c JOIN nhoods n ON ST_Contains(n.geom, ST_Point(c.lon, c.lat))
WHERE c.coords_ok GROUP BY 1 ORDER BY total DESC LIMIT 8""").df().to_string(index=False))

print("\n== Redaction by NIBRS crime-against category and top violent subcategories")
print(con.sql("""SELECT nibrs_crime_against_category, count(*) n,
                 round(100.0 * count(*) FILTER (WHERE NOT coords_ok) / count(*), 1) pct_no_coords
                 FROM crime GROUP BY 1 ORDER BY n DESC""").df().to_string(index=False))
print(con.sql("""SELECT offense_sub_category, count(*) n,
                 round(100.0 * count(*) FILTER (WHERE NOT coords_ok) / count(*), 1) pct_no_coords
                 FROM crime WHERE offense_category = 'VIOLENT CRIME' GROUP BY 1 ORDER BY n DESC""").df().to_string(index=False))

print("\n== Counting by SPD's own beat field instead (keeps redacted rows): violent per beat, polygon vs field")
print(con.sql("""
WITH f AS (SELECT beat, count(*) FILTER (WHERE offense_category='VIOLENT CRIME') v_field FROM crime GROUP BY 1),
     p AS (SELECT poly_beat beat, count(*) FILTER (WHERE offense_category='VIOLENT CRIME') v_poly FROM crime_beat GROUP BY 1)
SELECT sum(v_field) violent_by_field, sum(v_poly) violent_by_polygon,
       round(corr(v_field, v_poly), 3) corr_across_beats
FROM f JOIN p USING (beat)""").df().to_string(index=False))

print("\n== RECOMMENDED: crimes per beat by SPD beat field (3 yrs), joined to rentals by polygon")
rec = con.sql("""
WITH c AS (SELECT beat, count(*) total,
                  count(*) FILTER (WHERE offense_category='VIOLENT CRIME')  violent,
                  count(*) FILTER (WHERE offense_category='PROPERTY CRIME') property
           FROM crime WHERE beat IN (SELECT poly_beat FROM beats) GROUP BY 1),
     r AS (SELECT poly_beat beat, count(*) rentals, sum(units) units FROM rental_area JOIN rentals USING (permitnum) GROUP BY 1)
SELECT c.*, r.rentals, r.units,
       round(violent / median(violent) OVER (), 2)  violent_vs_median,
       round(property / median(property) OVER (), 2) property_vs_median
FROM c LEFT JOIN r USING (beat) ORDER BY violent DESC""").df()
print(rec.head(8).to_string(index=False)); print("   ..."); print(rec.tail(4).to_string(index=False))
print("rentals covered by a beat with crime counts:", int(rec.rentals.sum()))
