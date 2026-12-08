# Feasibility check: "Should I Rent Here? Seattle"

*Checked 2026-12-08 against live Seattle Open Data. Every number below comes from the scripts in `scripts/`
(outputs of the longer runs saved in `data/04_output.txt` and `data/05_output.txt`).*

## Verdict: **GO, with changes**

The data is there, it is fresh, it is small, and it can be pulled by a plain script with no key. The
rental-to-violation join works well on addresses. Three things in the original plan need to change:

1. **Count crime by SPD's `beat` field, not by mapping crime points.** Police hide the location of
   **31.7% of violent crimes** (98.5% of rapes, 96.5% of homicides) but only 2% of property crimes. A point
   map or a point-in-polygon count would undercount violent crime by about a third and look misleadingly
   calm. The `beat` field is filled on 98.9% of rows, including the hidden ones.
2. **Join on normalized address, plus "same geocoded point", not on a 20 m radius.** The 20 m radius mostly
   catches the house next door.
3. **Be careful what you call a "problem".** "Request" records are complaints and questions (many are tenants
   asking about a rent increase or a notice). Only **3.0%** of rentals have a formal violation ("Case"). The
   dashboard has to show these separately, with dates, or it will smear buildings unfairly.

---

## 1. Access

| Dataset | ID | Rows | Plain script, no browser? | Token needed? |
|---|---|---:|---|---|
| Code Complaints and Violations | `ez4a-iug7` | 253,164 | Yes, HTTP 200 | No |
| Rental Property Registration | `j2xh-c7vt` | 29,851 | Yes, HTTP 200 | No |
| SPD Crime Data 2008–Present | `tazs-3rd5` | 1,580,373 | Yes, HTTP 200 | No |

- API base: `https://cos-data.seattle.gov/resource/<id>.json` (SODA 2, SoQL `$select/$where/$group/$order/$limit/$offset`).
- The full pull for this project (all violations, all rentals, 3 years of crime) is **~520k rows in 13
  requests of 50,000 rows, about 3 minutes**, with no token, and returned no 429 (throttled) responses. The
  responses send no rate-limit headers.
- **Get a free app token anyway** for the GitHub Action. Socrata throttles anonymous requests by IP, and
  GitHub runners share IPs with everyone else. `scripts/socrata.py` reads it from the `SOCRATA_APP_TOKEN`
  environment variable (store it as a repository secret). It is never in code.
- Note: the Rental dataset has a `propertycontactname` column (a person's name). The scripts do not
  download it; keep it out of the dashboard.

## 2. Code violations

### Record type values

| `recordtype` | n | `recordtypemapped` |
|---|---:|---|
| Complaint | 195,350 | Request |
| Notice of Violation | 32,419 | Case |
| Citation | 20,931 | Case |
| Tenant Relocation | 4,146 | Request |
| Unfit Building | 318 | Case |

**Confirmed:** `recordtypemapped` separates complaints from enforcement exactly. Request (199,496) =
Complaint + Tenant Relocation. Case (53,668) = Notice of Violation + Citation + Unfit Building.

`recordtypedesc` is a **multi-value field** (e.g. `Emergency , LandLord/Tenant`, and badly joined values like
`Land UseTree ,`): 82 distinct strings. The main values:

| `recordtypedesc` | n |
|---|---:|
| Land Use | 64,446 |
| Weeds | 50,566 |
| Construction | 38,388 |
| *(blank)* | 37,822 |
| LandLord/Tenant | 19,261 |
| Noise | 14,886 |
| Vacant Building | 12,403 |
| Emergency , LandLord/Tenant | 4,324 |
| Emergency | 2,279 |
| Emergency , Vacant Building | 2,163 |
| Tree | 2,085 |
| Shoreline | 1,368 |
| *(70 more combinations, all < 700)* | |

Full list: `python scripts/02_violations_profile.py`.

### Recommended housing filter

```sql
-- core (use this)
   recordtypedesc ILIKE '%LandLord/Tenant%'
OR (recordtypedesc ILIKE '%Emergency%'
    AND NOT regexp_matches(recordtypedesc, 'Vacant Building|Tree|Construction|Shoreline|ECA|Weeds|Land Use'))
OR recordtype = 'Unfit Building'
-- optional: blank recordtypedesc, not Tenant Relocation, description matches
-- heat|hot water|mold|leak|sewage|pest|rodent|rats|mice|roach|bed bug|elevator|tenant|landlord|apartment|
-- smoke detector|electrical|plumbing|toilet|ceiling|evict...
```

| Subset | Records |
|---|---:|
| All records | 253,164 |
| **Core housing filter** | **26,323 (10.4%)** |
| + keyword rescue of blank-description records | +19,167 |
| Core + keyword (what `06_size_estimate.py` ships) | 45,490 |

Core housing records by type: 24,347 Complaints, 1,546 Notices of Violation, 112 Citations, 318 Unfit
Building. About 3,000–3,600 new ones a year (2026 so far: 3,621).

Why: "Emergency" alone is almost all habitability (no heat, sewage leaks, elevator outages for disabled
tenants). "Tenant Relocation" records are license filings ("Owner's Certification of No Displacement"),
not problems. Leave them out, or show them as a separate "redevelopment" signal. "Vacant Building", "Weeds",
"Land Use", "Construction" and "Tree" are not about living conditions. The blank-description group is about
20% of every year and mixes elevators and mold with hedges and spotlights, so the keyword rescue helps.
Spot-check it before relying on it.

**Caveat for the dashboard:** many `LandLord/Tenant` Requests are tenants asking about rent increases,
notices or deposits, not reports of bad conditions. Consider a second tag that sorts records into
*conditions* (heat, mold, leaks, pests…) vs *tenant rights* (notices, rent, eviction) by keyword.

## 3. Join test: rentals ↔ violations

**Normalization** (`scripts/address.py`): uppercase, collapse spaces, drop `.` and `,`; AVENUE→AVE,
STREET→ST, NORTH→N, etc.; take the first number of a range (`1200-1210`→`1200`); strip `#110`, `UNIT 3`,
`APT B`, `STE 200` (word-bounded, so WESTERN and STEWART are safe); and for the "without unit" key, drop
the single letter or `1/2` Seattle writes after the house number (`100 C EXAMPLE AVE E` → `100 EXAMPLE AVE E`).

Both datasets are already mostly in the same city format, so normalization mainly fixes case (`24th` vs
`24TH`) and units. 29,851 registrations sit at 25,609 distinct addresses. 71 rentals have no coordinates.

### Share of rental registrations (n = 29,851) with at least one matching record

| Subset | Exact address | Address w/o unit | Same point (< 1 m) | Within 20 m |
|---|---:|---:|---:|---:|
| Any record, all time | 52.7% | 56.9% | 54.8% | 79.6% |
| **Housing filter, all time** | 25.3% | **26.3%** | 25.8% | 37.7% |
| Any record, last 3 years | 27.5% | 28.6% | 28.2% | 43.5% |
| **Housing filter, last 3 years** | 16.5% | **16.9%** | 16.6% | 22.3% |

**Recommended method = address w/o unit OR same geocoded point (< 1 m):**

| Subset | Rentals matched |
|---|---:|
| Housing filter, all time | 8,163 (27.3%) |
| Housing filter, last 3 years | 5,215 (17.5%) |
| Housing **Cases** (formal violations) only, all time | 893 (3.0%) |
| Housing core + keyword, all time (shipped link table) | 9,730 (32.6%) |

Weighted by units, **72.8% of registered rental units** are in a building with at least one housing record
ever, because big buildings collect complaints. Show counts per unit or per year, not raw counts.

### Address vs 20 m, compared (housing, all time)

| | Matched within 20 m | Not within 20 m |
|---|---:|---:|
| **Matched by address** | 7,794 | 67 |
| **Not matched by address** | 3,471 | 18,519 |

- Address matches are tight: 26,258 record pairs at < 1 m, 884 at 1–20 m, 247 at 20–100 m, 9 > 100 m. The
  far ones are geocoding errors in the source (e.g. `5512 17TH AVE NW` geocoded with zip 98122, 7.5 km
  off), so **the text address is the more reliable key**.
- Of the 3,471 rentals found only by the 20 m method, most matches are 10–20 m away (8,176 record pairs): the
  house next door. **Do not use 20 m.**
- Records at the **exact same point but a different address** (1,562 pairs) are usually the same lot or
  building under a neighboring or corner address. Keep these as matches and label them "same parcel".

### Example matches (from `04_violations_filter_and_join.py`)

| Rental address | Violation address | Type | Desc | Opened | Dist |
|---|---|---|---|---|---:|
| 4801 24th AVE NE | 4801 24TH AVE NE | Complaint | Emergency, LandLord/Tenant | 2025-12-30 | 0.0 m |
| 431 Boylston AVE E | 431 BOYLSTON AVE E | Complaint | LandLord/Tenant | 2018-08-15 | 0.0 m |
| 2415 8th AVE N | 2415 8TH AVE N | Complaint | Emergency, LandLord/Tenant | 2023-02-21 | 0.0 m |
| 1601 N 45th ST | 1601 N 45TH ST | Complaint | LandLord/Tenant | 2024-10-31 | 1.3 m |
| 714 7TH AVE | 714 7TH AVE | Notice of Violation | Emergency | 2013-11-27 | 0.0 m |
| 2602 4TH AVE | 2602 4TH AVE | Complaint | LandLord/Tenant | 2024-01-25 | 0.0 m |
| 1100 UNIVERSITY ST | 1100 UNIVERSITY ST | Complaint | Emergency, LandLord/Tenant | 2026-07-31 | 0.0 m |
| 2001 NW 65TH ST | 2001 NW 65TH ST | Complaint | Emergency, LandLord/Tenant | 2026-08-26 | 0.0 m |
| 2101 E JAMES ST | 2101 E JAMES ST | Complaint | Emergency, LandLord/Tenant | 2026-08-10 | 0.0 m |

*(The sample printed 1601 N 45th ST twice, so 9 distinct examples are shown. Rerun the script with a
different `hash()` seed to see more.)*

### 10 likely misses: same point, different address (probably true matches; recover with the < 1 m rule)

| Rental address | Units | Violation address | Dist | What the record says |
|---|---:|---|---:|---|
| 401 NE THORNTON PL | 12 | 307 NE THORNTON PL | 0.0 m | No water since Sunday due to a leak |
| 2710 WESTLAKE AVE N | 12 | 2706 WESTLAKE AVE N | 0.0 m | 20% rent increase |
| 718 W CROCKETT ST | 2 | 720 W CROCKETT ST | 0.0 m | 90-day notice, landlord moving back in |
| 11502 AURORA AVE N | 70 | 1100 N 115TH ST *(corner)* | 0.0 m | Question about a 14-day notice |
| 220 N 110TH ST | 4 | 218 N 110TH ST | 0.0 m | 10-day notice to comply or vacate |
| 1800 MINOR AVE | 1 | 1808 MINOR AVE | 0.0 m | Tenant rights, had to move out |
| 800 E THOMAS ST | 70 | 802 E Thomas ST | 0.0 m | Half of building affected |
| 919 N 97TH ST | 3 | 923 N 97TH ST | 0.0 m | Rent increase of 10% |
| 4747 16th AVE NE | 28 | 4745 16TH AVE NE | 0.0 m | Notices not served properly |
| 3816 11th AVE W | 1 | 1015 W NICKERSON ST *(corner)* | 0.0 m | Phone inquiry |

### …and what the 20 m method adds (mostly wrong: neighbors)

`6252 FLORA AVE S`↔`6256 FLORA AVE S` (16 m), `604 E HOWELL ST`↔`600 E HOWELL ST` (11 m),
`3107 S GRAHAM ST`↔`3111 S GRAHAM ST` (17 m), `6549 24TH AVE NW`↔`2405 NW 67TH ST` (17 m),
`718 MCGRAW ST`↔`2415 8TH AVE N` (19 m). A few are plausible (`6014 CALIFORNIA AVE SW`↔`6022 CALIFORNIA
AVE SW`, a multi-address lot), but not enough to justify the false positives.

## 4. Crime data (last 3 years: 2023-12-09 → 2026-12-07)

| Measure | Value |
|---|---:|
| Offense rows | 236,778 |
| Distinct reports | 200,766 |
| `latitude` = `REDACTED` | 36,014 (15.2%) |
| `latitude` = `-1.0` | 1,996 |
| Other out-of-Seattle values (e.g. 89.99…) | ~110 |
| **Usable coordinates** | **198,656 (83.9%)** |
| **Has a beat** (not `-`, `OOJ`, `99`) | **234,169 (98.9%)** |
| **Has a neighborhood** | **232,059 (98.0%)** |

**Redaction is not random** (share of rows without usable coordinates):

| Category | Rows | No coordinates |
|---|---:|---:|
| PROPERTY CRIME | 112,563 | 2.1% |
| ALL OTHER | 108,422 | 28.3% |
| VIOLENT CRIME | 15,793 | **31.7%** |
| — Aggravated assault | 9,805 | 31.7% |
| — Robbery | 4,564 | 11.0% |
| — Rape | 1,309 | 98.5% |
| — Homicide | 115 | 96.5% |

`offense_category` has 3 values: PROPERTY CRIME (112,563), VIOLENT CRIME (15,793), ALL OTHER (108,422:
drug, fraud, trespass, simple assault, "not a crime", and so on). For "violent vs property", use
`offense_category`. Simple assault is in ALL OTHER, so say so on the page.

### Boundary file

**Seattle Police Department Beats (Web Mercator)**, City of Seattle GIS
- Hub: <https://data-seattlecitygis.opendata.arcgis.com/> (search "Seattle Police Department Beats")
- Service: <https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Current_Beats/FeatureServer/0>
- GeoJSON download used: `…/Current_Beats/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`
- 55 polygons (`beat`, `sector`, `first_precinct`); includes beat `99` (a 19 km² catch-all, mostly water/edges).
  Last edited July 2023. **The beat codes match the crime data exactly** (only `-` and `OOJ` don't match).
  Polygon and SPD beat field agree on 93.7% of located crimes, steady every year from 2023 to 2026, so it is
  not a redraw. The disagreements are along beat edges, from SPD's hundred-block location blurring.

Backup layer: **Neighborhood Map Atlas Neighborhoods**,
<https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/nma_nhoods_sub/FeatureServer/0>
(94 sub-neighborhoods `S_HOOD` within districts `L_HOOD`). Friendlier names for users; use it for labels or
a second map level.

### Spatial join (DuckDB spatial, `ST_Contains`)

- Rentals assigned to a beat: **29,765 of 29,851** (86 without: 71 lack coordinates, a few fall outside).
  To a neighborhood: 29,730.
- Located crimes assigned to a beat polygon: 198,021 of 198,656.
- Violent crimes per beat, **SPD field: 15,710 vs polygon count: 10,780**. The two agree on which beats
  are high (correlation 0.966), but the polygon count misses 31%.

### Crimes per beat, 3 years (recommended method: SPD `beat` field)

| Beat | Total | Violent | Property | Rentals | Units | Violent ÷ median | Property ÷ median |
|---|---:|---:|---:|---:|---:|---:|---:|
| K3 | 8,833 | 920 | 2,114 | 96 | 5,129 | 3.36 | 1.05 |
| E2 | 6,995 | 615 | 2,539 | 248 | 3,736 | 2.24 | 1.26 |
| R2 | 6,947 | 611 | 3,103 | 412 | 3,792 | 2.23 | 1.54 |
| E1 | 7,483 | 554 | 3,049 | 784 | 9,222 | 2.02 | 1.51 |
| N3 | 5,401 | 538 | 1,672 | 883 | 3,810 | 1.96 | 0.83 |
| D1 | 6,297 | 528 | 2,424 | 556 | 6,322 | 1.93 | 1.20 |
| … | | | | | | | |
| C2 | 3,335 | 114 | 1,958 | 619 | 3,124 | 0.42 | 0.97 |
| O2 | 2,081 | 110 | 955 | 10 | 55 | 0.40 | 0.47 |
| 99 | 1,662 | 38 | 355 | 5 | 5 | 0.14 | 0.18 |

Median beat over 3 years: about 205 violent and 2,000 property offenses (polygon count). There is no
population per beat, so show **"× city median"** rather than per-capita rates, and avoid per-km² (it makes
downtown's tiny beats look extreme). Stretch goal: the crime data has a `census_block_2020` field, so you
could add Census population later.

## 5. Size (Parquet, zstd), prototype output of `06_size_estimate.py`

| File | Rows | Size |
|---|---:|---:|
| `violations_housing.parquet` (core + keyword, with description text) | 45,490 | 3.96 MB |
| — same without the `description` column | | 1.05 MB |
| `rentals.parquet` (with match key and beat) | 29,851 | 1.02 MB |
| `link.parquet` (permitnum ↔ recordnum, method) | 44,315 | 0.27 MB |
| `crime_beat_month.parquet` (beat × month × category) | 29,453 | 0.08 MB |
| `crime_points.parquet` (property crime only, optional) | 110,155 | 2.23 MB |
| `spd_beats.geojson` (simplified ~5 m) | 55 | 0.07 MB |
| **Total** | | **7.6 MB** |

GitHub limits: 100 MB per file, about 1 GB recommended per Pages site, 100 GB/month soft bandwidth. **This is
under 1% of the site limit.** Even all crime since 2008 aggregated by beat × month would stay well
under 1 MB. Raw downloads (31 MB) stay out of git (`.gitignore`).

## 6. Freshness (as of 2026-12-08)

| Dataset | Newest date | Last modified (API header) | Notes |
|---|---|---|---|
| Code complaints/violations | `opendate` 2026-12-15* | 2026-12-08 01:03 UTC | *one future-dated record; `lastinspdate` goes to 2031. Filter out dates in the future. |
| Rental registrations | `registereddate` 2026-12-05 | 2026-12-08 01:04 UTC | Only **active** registrations (earliest 2024-10-07, all "Active Registration"). It's a snapshot, not history. |
| SPD crime | `offense_date` 2026-12-07 22:49 | 2026-12-08 16:25 UTC | Updated daily. Some `offense_date` values are as old as 1900. Filter on the date range. |

All three refresh daily, so a **nightly or weekly GitHub Action** is the right schedule.

---

## Top 3 risks and how to handle them

1. **Hidden crime locations bias the map (high).** One third of violent crime and almost all sexual
   assaults and homicides have no coordinates. *Handle:* aggregate by SPD's `beat` field. Show a beat
   choropleth, not violent-crime dots. If you show dots at all, show property crime only. Put one sentence on
   the page explaining why.
2. **Unfair or misleading property labels (high, and the most interesting part to talk about in an
   interview).** Complaints are allegations; many are tenants asking about rent or notices. Large buildings
   naturally collect more. Some addresses share a parcel. Descriptions are free text written by tenants
   and may contain personal details. *Handle:* show Requests and Cases separately. Show "per 10 units"
   and "last 3 years". Label "same parcel" matches. Link to the official record (`link` field) instead of
   showing the full description, or truncate it. Never show `propertycontactname`. Add a plain-language
   "what this does and doesn't mean" note.
3. **The automated refresh breaks quietly (medium).** Portal domains and dataset IDs can change
   (the API now answers on `cos-data.seattle.gov`; older tutorials use `data.seattle.gov`). Anonymous requests can be throttled on shared runners.
   Columns can change. *Handle:* use an app token in a GitHub secret, keep retries and backoff (already in
   `socrata.py`), and check that row counts and required columns are present before overwriting the
   published Parquet. If the check fails, fail the Action and leave yesterday's data live. Re-download
   the beat polygons only on demand: they change rarely and last changed in 2023.

Smaller items: one future-dated record and 1900-dated crimes (filter on dates); 71 rentals without
coordinates (still joinable by address); keyword rescue needs a spot-check; beat `99` is a catch-all.

## Suggested folder structure

```
should-i-rent-here/
├─ .github/workflows/refresh.yml   # cron: nightly. Runs pipeline, commits data/processed, deploys Pages
├─ pipeline/
│  ├─ socrata.py                   # (from scripts/) paging, retries, SOCRATA_APP_TOKEN from env
│  ├─ address.py                   # (from scripts/) address normalizer and its tests
│  ├─ fetch.py                     # = 03_fetch_raw.py
│  ├─ build.py                     # = 06_size_estimate.py, made the real build: filters, link table, beat aggregates
│  └─ validate.py                  # row-count and column checks. Fails the Action instead of publishing bad data
├─ boundaries/spd_beats.geojson    # committed once, simplified
├─ data/
│  ├─ raw/                         # git-ignored
│  └─ processed/                   # the Parquet files the site reads (≈ 7–8 MB)
├─ model/rent_here.malloy          # sources: rentals, violations_housing, link, crime_beat_month, beats
├─ site/                           # static dashboard pages (lookup page, beat map page, drill pages)
├─ scripts/                        # the feasibility scripts in this folder, kept for reference
├─ requirements.txt
└─ FEASIBILITY.md
```

### Scripts in this folder (reusable)

| Script | What it does |
|---|---|
| `scripts/socrata.py` | Shared client: paging, retries, optional `SOCRATA_APP_TOKEN` |
| `scripts/address.py` | Address normalizer (`python address.py` runs examples) |
| `scripts/01_access_and_freshness.py` | Access, row counts, min/max dates |
| `scripts/02_violations_profile.py` | Server-side GROUP BY of the record-type fields |
| `scripts/02b_violations_samples.py` | Sample descriptions for blank / Emergency / Relocation types |
| `scripts/03_fetch_raw.py` | Downloads the three datasets to `data/raw/*.parquet` (crime: last N years, default 3) |
| `scripts/04_violations_filter_and_join.py` | Housing filter counts, address and distance join test, examples |
| `scripts/05_crime_check.py` | Coordinates, redaction, beat coverage, spatial join, crimes per beat |
| `scripts/06_size_estimate.py` | Builds the shippable files into `data/processed/` and measures them |

Run order: `pip install -r requirements.txt`, then `cd scripts`, then 01 → 03 → 04 → 05 → 06 (02 and 02b
need only the API). The boundary GeoJSON files are downloaded by the two `curl` URLs in section 4. Add them
to `fetch.py` when you build the real pipeline.

### The Malloy model, in one sentence

`rentals` joins `link` (on `permitnum`), which joins `violations_housing` (on `recordnum`); `rentals.beat`
joins `crime_beat_month.beat`. Every join is on a plain key, with no spatial work at query time, so it all runs
in DuckDB-WASM on a static page.
