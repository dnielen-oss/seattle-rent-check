# Data dictionary

The dashboard reads eleven Parquet files in `data/`, built by `scripts/build_data.py` from the raw
downloads in `data/raw/` (`scripts/03_fetch_raw.py`). Sources:

- Rental Property Registration, Seattle Open Data `j2xh-c7vt`: <https://cos-data.seattle.gov/d/j2xh-c7vt>
- Code Complaints and Violations, Seattle Open Data `ez4a-iug7`: <https://cos-data.seattle.gov/d/ez4a-iug7>
- SPD Crime Data 2008–Present, Seattle Open Data `tazs-3rd5`: <https://cos-data.seattle.gov/d/tazs-3rd5>
- Neighborhood Map Atlas Neighborhoods, City of Seattle GIS (names for police beats):
  <https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/nma_nhoods_sub/FeatureServer/0>
- Zipcodes for King County and Surrounding Area – Waterbody Removed, King County GIS:
  <https://services.arcgis.com/Ej0PsM5Aw677QF1W/arcgis/rest/services/ZIPCODE_SHORE_AREA_790/FeatureServer/0>
- Seattle Police Department Beats, City of Seattle GIS:
  <https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Current_Beats/FeatureServer/0>
- Median gross rent, Census Bureau American Community Survey 2020–2024 5-year estimates, table B25064
  (table-based summary file, all geographies, no API key):
  <https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b25064.dat>
- Population, 2020 Census, TIGER/Line 2020 blocks for Washington (`POP20`):
  <https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_53_tabblock20.zip>

**Left out on purpose (privacy):** landlord and contact names, property names (they often hold a
person's name or a mailing address), and the free-text complaint descriptions (written by tenants;
they can contain names and unit numbers). Every record keeps a link to the city's official page instead.

## rentals.parquet: one row per registered rental property (29,851)

| Column | Meaning |
|---|---|
| `permit_id` | Rental registration number (RRIO). Several registrations can share one address. |
| `building_id` | All registrations at one normalized street address (unit letters removed). Condo towers register each unit separately: 1400 HUBBELL PL is 85 registrations, 1 building. 25,609 buildings. |
| `building_registrations`, `building_units` | Registrations and total units in that building. Use `building_units` for "per 10 units" rates. |
| `address` | Street address as registered. |
| `zip` | 5-digit ZIP code. |
| `zip_source` | `Reported` (from the registration), `Filled from nearest rentals` (missing or invalid in the source; the most common ZIP of the 5 nearest rentals, about 3%), or `Unknown`. |
| `units` | Rental housing units in the registration. |
| `registered_date`, `expires_date` | Registration dates. The source lists only active registrations. |
| `lat`, `lon` | Location (city geocode). Missing for 71 rentals. |
| `beat` | SPD beat the rental is inside (point in polygon). Missing for 86. |
| `complaints_all`, `violations_all` | Housing complaints / violations matched to this rental's address or parcel point, all years (since 2003). **Registrations at the same building repeat the same records, so never add these up**: summing gives 40,241 complaints, but there are 24,910 distinct ones. Totals count distinct `record_id`s through `rental_records`. |
| `complaints_3y`, `violations_3y` | The same, opened in the 3 years before the build date. |
| `last_complaint_date`, `last_violation_date` | Most recent matched record of each kind. |
| `record_url` | The registration's page on the city's permit portal. |

## housing_records.parquet: one row per housing complaint or violation (45,262)

Filtered from all code complaints and violations (FEASIBILITY.md section 2): any record typed
LandLord/Tenant; Emergency records not about trees, construction, vacant buildings or land use; Unfit
Building orders; plus untyped records whose description mentions a housing problem.

| Column | Meaning |
|---|---|
| `record_id` | City record number. |
| `record_kind` | `Complaint` (a request someone filed: an allegation, or a question) or `Violation` (the city's own enforcement: Notice of Violation, Citation or Unfit Building order). |
| `record_type` | Complaint, Notice of Violation, Citation or Unfit Building. |
| `record_categories` | The city's category text, e.g. `Emergency , LandLord/Tenant`; `(none)` when blank. |
| `matched_by` | `Record type` (the category says housing) or `Description keywords` (category blank; the description mentions heat, mold, pests…). Keywords only decide *whether* a record is about housing, never whether it is a violation. |
| `included_by_keyword` | True/false version of the same: true for the 18,940 records included because of their description (4,680 of the 6,656 violations). |
| `problem_type` | What the record is about, from keywords: Heat & hot water; Mold, leaks & moisture; Plumbing & sewage; Pests; Garbage & sanitation; Electrical & fire safety; Elevator & access; Doors, windows & security; Structure & repairs; Eviction, notices & rent; Other / not described. Approximate. |
| `problem_group` | `Living conditions`, `Tenant rights` (eviction, notices, rent) or `Other`. |
| `is_emergency` | The city tagged it Emergency (e.g. no heat, sewage). |
| `opened_date` | Date the record was opened. Records dated in the future are dropped. |
| `last_inspection_date`, `last_inspection_result`, `status` | Latest inspection and current status. |
| `address`, `zip`, `zip_source`, `lat`, `lon`, `beat` | Where the problem is (ZIP filled like the rentals' when missing). |
| `record_url` | The record's page on the city's permit portal. |

## rental_records.parquet: which records belong to which rental (44,315 links)

| Column | Meaning |
|---|---|
| `permit_id`, `record_id` | The rental and the housing record. |
| `match` | `Same address` (normalized street address, unit letters removed) or `Same parcel point` (a different address at the exact same geocoded point: usually a corner or neighboring address of the same building or lot). |

## crime.parquet: offenses by beat, month and type (36 complete months)

| Column | Meaning |
|---|---|
| `crime_row_id` | Row key (needed so totals stay right when a beat belongs to several ZIP codes). |
| `beat` | SPD's own beat field on the offense. `Unknown` when blank, `OOJ` = outside jurisdiction. Using this field instead of the map location keeps offenses whose location is redacted. |
| `offense_month` | First day of the month the offense happened. Dec 2023 to Nov 2026 for the current build. |
| `crime_type` | `Violent`, `Property` or `Other` (SPD's Offense Category). Simple assault, drugs, fraud and "not a crime" reports are in Other. |
| `offense_sub_category` | e.g. Aggravated Assault, Robbery, Larceny-Theft, Burglary. |
| `offenses` | Number of offenses (one report can list several). These are **reported** offenses, not all crime. |
| `offenses_no_location` | Of those, how many have a redacted or missing location (31.6% of violent offenses). |

## beats.parquet: SPD beats (55)

| Column | Meaning |
|---|---|
| `beat`, `sector`, `precinct` | Beat code (e.g. `B2`), its sector letter and precinct. Beats `H1`, `H2`, `H3` (SPD Harbor Unit) and `99` (mostly Lake Union) are water beats with almost no rentals; the model flags them `is_water_beat`. |
| `area_km2` | Area in square kilometers. |
| `center_lat`, `center_lon` | Center point, for labels. |
| `shape_geojson` | The beat's outline as GeoJSON text, simplified to about 5 m, for the map. |
| `area_name` | Plain name from the neighborhood(s) the beat covers most (Neighborhood Map Atlas), e.g. `Downtown / International District`; `Water` for water beats. Pages show this, never the beat code. Made by `scripts/area_names.py`. |
| `population_2020` | 2020 Census population: King County blocks whose inside point lies in the beat. All 55 beats hold 753,574 people (2% above Seattle's official 737,015: a few beats reach past the city line). |

## build_info.parquet: one row

`built_on`, `crime_first_month`, `crime_last_month`, `crime_months` (36: "per year" = total × 12 ÷ this), `housing_newest_record`, `rentals_newest_registration`,
`seattle_median_rent` and `seattle_rent_moe` (Seattle city's median gross rent and its 90% margin of error, dollars a month: 2,030 ± 22), `rent_years` (`2020–2024`), `seattle_population_2020` (sum of `beats.population_2020`).

## crime_types.parquet: crimes by beat and type (36 complete months)

| Column | Meaning |
|---|---|
| `type_row_id` | Row key. |
| `beat` | SPD's beat field, as in crime.parquet. |
| `crime_type` | Violent, Property or Other. |
| `plain_type` | The police department's detailed description in plain words, e.g. `Theft from cars` (Theft From Motor Vehicle), `Burglary`, `Car theft`, `Fraud` (all fraud kinds together). |
| `offenses` | Reported crimes. "Not Reportable to NIBRS" records (a record-keeping label) are left out, so totals are a little lower than crime.parquet. |

## zips.parquet: ZIP code shapes (30 ZIP codes with rentals)

| Column | Meaning |
|---|---|
| `zip` | 5-digit ZIP code. |
| `area_km2` | Land area. |
| `shape_geojson` | Outline from King County GIS (large water bodies removed), simplified to about 10 m. |
| `neighborhoods` | Main neighborhoods, e.g. `Fremont, Wallingford, Greenwood`: up to 3 Neighborhood Map Atlas sub-neighborhoods holding the most of the ZIP's rental homes, each with at least 5% of them. Shown in the "Your selection" panel. |

## rents.parquet: typical rent by ZIP code (30 ZIP codes)

| Column | Meaning |
|---|---|
| `zip` | 5-digit ZIP code (Census ZIP code area, ZCTA, which closely matches the ZIP code). |
| `median_rent` | Median gross rent, dollars a month, ACS 2020–2024: half of renters pay more, half less, including utilities. All renters, not only recent movers. |
| `rent_moe` | 90% margin of error, dollars. Large for small ZIP codes (98164: ±397). |

Rent is per ZIP code, never per building. Pages call it "typical rent". The model adds
`rent_is_approximate` (margin over 10% of the rent: 98134, 98136, 98164, 98178) and `rent_group`
(0–4, five equal groups of the other 26 ZIP codes, for the map colors).

## schools.parquet: schools in Seattle (187)

Source: City of Seattle GIS (services.arcgis.com/ZOyb2t4B0UYuYNYH), three official layers downloaded
by `scripts/03_fetch_raw.py schools`:
`Public_School` (Seattle Public Schools buildings, kept where `SITE_USE` is Active or Interim: 106),
`Charter_School` (public charter schools: 4) and `Private_School` (private schools in the City of Seattle: 77).

| Column | Meaning |
|---|---|
| `school_id` | Row number (by kind, then location). Not a school code. |
| `kind` | `Public`, `Charter` or `Private`. Pages count charter schools as public. |
| `grades` | Grades taught, like `K-5` or `9-12`. Empty for private schools (not in that layer). |
| `lat`, `lon` | School point, WGS84, rounded to 6 decimals. |
| `zip` | The King County ZIP shape (kc_zipcodes) the point sits in. All 187 fall in a Seattle ZIP. |

Names, phones and websites are left out on purpose: counts and locations only, no ratings.
SPS closed, leased and admin sites are left out. Pages: the ZIP line in "Your selection", "What's nearby" on
the property page, and the "Also show: Schools" dot layer on the main map.

## Supermarket distance (columns on rentals.parquet and zips.parquet)

Source: OpenStreetMap, every `shop=supermarket` (nodes, ways and relations; a way's center point) in a box
a few miles past the city limits (47.40–47.82 N, 122.50–122.15 W), downloaded through the Overpass API by
`scripts/03_fetch_raw.py supermarkets` into `data/raw/osm_supermarkets.json`. © OpenStreetMap contributors (ODbL).
223 stores on 2026-12-10, 103 of them inside the city. Stores are used only for the distances; none is published.

| Column | Meaning |
|---|---|
| `rentals.supermarket_miles` | Straight-line (great-circle, haversine, Earth radius 3,958.8 mi) miles from the property to the nearest store, rounded to 2 decimals. The property point is the average of all its registrations' points, so every registration of one building has the same value. Empty for 49 properties with no map point. |
| `zips.supermarket_miles` | The middle value (median) of `supermarket_miles` across the ZIP's rental properties (each property once). |
| `zips.supermarket_properties` | Properties behind that value. Pages show the ZIP distance only for 10 or more (hides 98164, 98155, 98168, 98134). |

Pages round to one decimal ("0.7 miles"; under 0.05 shows "under 0.1 miles").

## Building size (model field `rentals.building_size`)

From `building_units`, all homes registered at the address: `Houses (1 home)` (1 or unknown),
`Small buildings (2–19 homes)`, `Large buildings (20+ homes)`. Used by the "Building size" filter.

## crime_types.parquet: added columns (for "Which crimes went up or down?")

| Column | Meaning |
|---|---|
| `offenses_last_12` | Crimes of this type in this beat in the last 12 complete months. |
| `offenses_prev_12` | The same for the 12 months before those. |

Model measures (rent_here.malloy, crime_types): `last_12_count`, `prev_12_count`, and `change_share`
= (last 12 − previous 12) / previous 12.

## Model sources: defined in Malloy, not stored as files (DECISIONS.md #51)

These used to be Parquet files (`zip_beats`, `zip_crime`) or JavaScript on the pages. They are now
sources in `datasets/seattle_rentals/rent_here.malloy` and `givens.malloy`, built from the files above
every time they are queried, so each rule is written once.

| Source | One row per | Built from | What it adds |
|---|---|---|---|
| `zip_beats` | ZIP code × police area (103) | rentals | The 5% rule: an area counts for a ZIP when it holds 5% of the ZIP's rentals, or 10 rentals if that is fewer. `rentals`, `units`, `buildings`, `zip_homes`. |
| `area_crime` | police area (55) | crime, beats | `violent_per_year`, `property_per_year`, `population`, `crimes_per_1000`, `seattle_crimes_per_1000` (all crime ÷ all residents of areas with residents: 56.8), `is_visitor_area` (under 6,000 residents and over twice Seattle's rate: K1–K3, M1–M3, O1–O3), `violent_group` / `property_group` (0–4 among the 51 land areas, for map colors). Measures `avg_violent_per_area`, `avg_property_per_area` (the "Seattle average"). |
| `zip_crime` | ZIP code (30) | zip_beats, area_crime | `rental_homes`, `areas`, `population`, `visitor_areas`, `violent_per_area`, `property_per_area`, `violent_per_1000`, `property_per_1000`, `is_rated` (500+ rental homes: 23 ZIP codes), `violent_rating`, `property_rating` (0 much lower … 4 much higher, five equal groups of rated ZIP codes; null = not rated). |
| `rents` | ZIP code (30) | rents.parquet | `rent_is_approximate`, `rent_group` (see above). |
| `zip_housing_ratings` | ZIP code | rentals, with the Building size filter | Counts, `violations_per_1000_3y` / `_all`, `complaints_per_1000_3y` / `_all`, `is_rated` (500+ rental homes), `violation_rating` (0–4 by violations per 1,000 homes in the last 3 years). |
| `zip_problem_types_3y`, `zip_problem_types_all` | ZIP code × problem type | rentals → records, with the Building size filter | Counts, the ZIP's and Seattle's totals, shares, ranks in the ZIP and in Seattle ("Other / not described" is never ranked), `*_vs_seattle` (the ZIP's share over Seattle's), `enough_*` (10+ records of that kind). |

Still made in `scripts/build_data.py`, because they need maps, outside files or distances: ZIP fill-in,
which police area and ZIP each point falls in, area names, 2020 population per area, neighborhoods per
ZIP, rental ↔ record matching, problem-type keyword guesses, plain crime type names and their
12-month counts, supermarket distance (straight-line) and each school's ZIP.
