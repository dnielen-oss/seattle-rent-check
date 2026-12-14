# Seattle Rent Check

A free dashboard that shows renters the housing problems, crime and rent around any Seattle ZIP code
or rental property, before they sign a lease.

### 👉 [Open the live dashboard](https://dnielen-oss.github.io/seattle-rent-check/)

[![The Where to Rent page: filters, the "At a glance" cards and the crime and housing problems map](docs/screenshot.png)](https://dnielen-oss.github.io/seattle-rent-check/)

## Project overview

Looking for a rental is hard when you don't know the city. Seattle publishes a lot of useful data:
every registered rental, every housing complaint and violation, and every reported crime. But it is
spread over several portals and hard to read. Seattle Rent Check puts it together in one place, in
plain language.

It is made for **renters**, especially **students and people new to Seattle** who don't yet know which
areas fit their budget or what to watch out for. Pick a ZIP code, a budget or an address, and every
page compares what you picked with the rest of Seattle.

## Questions it answers

- **Which ZIP codes fit my budget?** Set a Max rent to see the ZIP codes whose typical rent fits, with
  their rents.
- **How does an area compare on crime and housing violations?** Each ZIP code is rated from "much
  lower" to "much higher" than other Seattle ZIP codes on violent crime, property crime and violations.
- **Has a specific property had violations?** Search an address to see every complaint and violation
  the city recorded there.
- **What problems are most common, and when?** For example mold and leaks, heat and hot water, which
  peak in winter, and how crime and housing problems change over time.

## Dashboard features

**Shared on every page**
- **Filter bar:** ZIP code, address search, building size, years (last 3 years or since 2003) and Max
  rent, with Clear filters. Filters carry over between pages and are saved in the page address, so a
  view can be shared as a link.
- **"Your selection" panel:** what you picked and how it rates: a ZIP code's main neighborhoods, its
  three ratings, schools, the distance to a supermarket and a link to its rentals on Zillow. With a
  Max rent set, it lists the ZIP codes in budget as buttons.
- **"How to use this page":** three steps; each jumps to its part of the page.

**Where to Rent** (main page)
- Four cards: typical rent, rental properties, violations and violent crime.
- One map with layers: crime by police area or rent by ZIP code, a dot for each property with a
  violation (or a glow for complaints), and schools.
- The properties with the most violations, each linking to its own page.

**Rentals**
- Where the rentals are and what they cost, on a ZIP code map.
- What kinds of buildings renters live in, and how often each size had a violation.
- Whether pricier ZIP codes have fewer housing problems.

**Housing Problems**
- Whether violations are going up, the most common problems, and the violations still open.
- A ZIP code map of violations or complaints per 1,000 homes.
- Trends by year, problem types, the months heat problems happen, and how problems differ by building
  size.

**Crime**
- Which police areas have the most violent or property crime, on a map and in a ranked list.
- Whether crime is going up, by month and by season.
- What kinds of crime are reported, and which went up or down.

**Property pages** (one for each rental property)
- Violations and complaints in the last 3 years and since 2003, each linked to the city's own record.
- Typical rent in its ZIP code, crime nearby, and what's nearby (schools, a supermarket).
- Its rental registrations with the city.

## Data sources

| Dataset | Source | Used for | Link |
|---|---|---|---|
| Rental Property Registration | Seattle Open Data (City of Seattle) | Rental properties, homes per property, building size | [data.seattle.gov](https://data.seattle.gov/d/j2xh-c7vt) |
| Code Complaints and Violations | Seattle Open Data (City of Seattle) | Housing complaints and violations at rentals | [data.seattle.gov](https://data.seattle.gov/d/ez4a-iug7) |
| SPD Crime Data | Seattle Open Data (Seattle Police Department) | Reported crime by police area and month | [data.seattle.gov](https://data.seattle.gov/d/tazs-3rd5) |
| Median gross rent (ACS 5-year, table B25064) | U.S. Census Bureau | Typical rent per ZIP code | [data.census.gov](https://data.census.gov/table/ACSDT5Y2024.B25064) |
| 2020 Census blocks (TIGER/Line) | U.S. Census Bureau | Residents per police area, for crime per resident | [census.gov](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html) |
| Police beats, Neighborhood Map Atlas, schools | City of Seattle GIS | Police area outlines and names, school locations | [Seattle GIS Open Data](https://data-seattlecitygis.opendata.arcgis.com/) |
| ZIP code outlines | King County GIS | ZIP code maps, and the ZIP code of each property | [King County GIS Open Data](https://gis-kingcounty.opendata.arcgis.com/) |
| Supermarkets (shop=supermarket) | © OpenStreetMap contributors, ODbL | Distance to the nearest supermarket | [openstreetmap.org](https://www.openstreetmap.org/copyright) |

Map tiles: © OpenStreetMap contributors © CARTO. Every field is described in
[data_dictionary.md](data_dictionary.md).

## Methodology

**Data preparation** (`scripts/build_data.py`, with DuckDB)
- **Filters:** from the city's code records, only housing records are kept: landlord–tenant records,
  emergency and unfit-building records, and others whose description names a housing problem. Crime
  covers the last 36 complete months.
- **Matching without a shared ID:** rental registrations and housing records have no ID in common.
  They are matched by a cleaned-up address (spelled-out street words shortened, unit numbers removed),
  or by the same map point.
- **Units grouped into properties:** a "property" is every registration at one address (condo towers
  register each unit separately). Each housing record is counted once per property, never once per
  unit.
- **Problem types** ("Mold, leaks & moisture", "Heat & hot water"…) are keyword guesses from the
  record's description, so they are approximate. The descriptions themselves are not published.

**The Malloy semantic model** (`datasets/seattle_rentals/`)
- **Three layers:** *base sources*, one per data file, each with a plain-language description;
  *derived sources* defined in Malloy (which police areas count for a ZIP code, crime per area, the
  ZIP code ratings); and *filter-dependent sources* that follow the Building size filter. Every rate,
  share and rating is defined once in the model; the pages only display it.
- **Access modifiers:** raw columns and helper sources are `internal`, and `index.malloy` exports only
  the public sources, so the pages and AI tools see a clean surface.
- **`#(agent)` rules** tell AI tools how to use the data correctly: for example, never add complaints
  to violations, count each record once per property, and say "in the areas around this ZIP code".

**Ratings**
- ZIP codes with 500 or more rental homes are ranked and split into **five equal groups**: much lower,
  lower, about average, higher, much higher.
- **Crime is per resident:** crimes a year in the police areas around the ZIP code (areas holding at
  least 5% of its rentals) per 1,000 residents (2020 Census). **Violations** are per 1,000 rental homes,
  last 3 years.
- **Workers-and-visitors note:** areas where few people live but many work or visit (downtown, SODO,
  the Industrial District) have high crime per resident. The site says so wherever that applies.

## Interpretation and limitations

- **Patterns, not cause and effect.** The site shows where things were reported. It doesn't explain
  why, and it doesn't describe how a particular building or street feels to live in.
- **Complaints aren't verified.** A complaint is a report someone filed; only a violation means a city
  inspector found a problem.
- **Crime is reported crime.** Not every crime is reported, and one report can list several offenses.
- **Rent is per ZIP code**, not per property: the Census 2020–2024 average of rent paid. Some small ZIP
  codes have a wide margin and are marked "approximate".
- **Supermarket distance is a straight line**, so the walk or drive is longer.

## Privacy

Left out on purpose:
- **Names:** no landlord, owner, contact or tenant names, and no property names (they often contain a
  person's name).
- **Descriptions:** the free-text complaint descriptions, which tenants write, are never published.
- **Unit numbers:** addresses show only the building. A complaint at one unit would point to one
  household, so units are merged into their building's address (DECISIONS.md #53).

## Automatic refresh

The live site is https://dnielen-oss.github.io/seattle-rent-check/. GitHub Pages serves `docs/`, and
the pages read the Parquet files in `data/` straight from this repository, so a commit updates the site.

A GitHub Action ([.github/workflows/refresh.yml](.github/workflows/refresh.yml)) runs every day at
3:17 AM Seattle time, and from the **Actions → Refresh data → Run workflow** button.

- **Daily:** code complaints and violations, rental registrations and crime (Seattle Open Data).
- **Monthly** (first run of the month, or tick "refresh_all" on a manual run): Census rent and
  population, school layers, ZIP and police area shapes, neighborhood names and OpenStreetMap
  supermarkets. In between they are kept in the Actions cache.
- Each run rebuilds `data/*.parquet` and the site in `docs/`, then commits them. The "Updated" date in
  "About this data" comes from the build, so it moves on its own.
- **Safety checks** ([scripts/check_data.py](scripts/check_data.py)): if a download fails, an expected
  column is missing, or a table has fewer than 80% of the rows it had in the last commit, the run
  stops before committing and the live site keeps the previous data. The reason is shown as an error
  in the run log. GitHub emails the repo owner when a scheduled run fails.
- **No token needed.** The refresh downloads Seattle's public data without an app token. One run a
  day (three datasets, a few dozen requests) stays well within the public limits. If a request is
  throttled, the download waits and tries again up to 5 times (about 6 minutes); if it still fails,
  the safety checks stop the run and the site keeps the previous data.
- *Optional:* a free Socrata app token can be added later as the repository secret
  `SOCRATA_APP_TOKEN` (Settings → Secrets and variables → Actions); the scripts use it if it is set.
  Never put a token in a file.

## Technologies used

- **Python** (pandas, requests) and **DuckDB** (with its spatial extension) to download, clean and
  match the data
- **Parquet** files for the prepared data
- **Malloy** for the semantic model, and **malloyyo** to build the dashboard from it
- **React / JSX** for the pages, **Vega-Lite** for the charts and **Plotly** for the maps
- **DuckDB-WASM** to run the queries in the visitor's browser (no server)
- **GitHub Actions** for the daily refresh and **GitHub Pages** for hosting
- **Claude Code** as a coding assistant

## Repository structure

```
seattle-rent-check/
├── datasets/seattle_rentals/    the Malloy model and the dashboard
│   ├── storage.malloy           where the data files are (one table per Parquet file)
│   ├── rent_here.malloy         base and derived sources: every measure, rule and rating
│   ├── givens.malloy            the filters, and sources that follow the Building size filter
│   ├── index.malloy             what the model exports to the pages and AI tools
│   └── dashboards/              one .jsx page and one .malloy query file per page
│       └── shared/              filter bar, "Your selection", maps, charts, colors
├── scripts/
│   ├── 03_fetch_raw.py          downloads the sources into data/raw/ (not committed)
│   ├── build_data.py            cleans and matches them into data/*.parquet
│   ├── address.py               the address clean-up used for matching
│   ├── check_data.py            safety checks for the automatic refresh
│   ├── bundle_site.py           builds the site into docs/
│   └── 01_… 06_….py             first data checks, kept for reference (see FEASIBILITY.md)
├── data/                        the prepared Parquet files the site reads
├── docs/                        the built site served by GitHub Pages (and screenshot.png)
├── .github/workflows/refresh.yml  the daily refresh
├── DECISIONS.md                 every design and data decision, and why
├── USER_TESTING.md              what testers found and what changed
└── data_dictionary.md           every table and field
```

### Run it yourself

You need Python (built with 3.14), Node.js (built with 26) and malloyyo 0.2.81
(`npm install -g @malloydata/malloyyo@0.2.81`).

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # on macOS/Linux: .venv/bin/pip
npm install

.venv/Scripts/python scripts/03_fetch_raw.py         # download (several minutes)
.venv/Scripts/python scripts/build_data.py           # build data/*.parquet

# build the site and serve it locally
.venv/Scripts/python scripts/bundle_site.py --data-url http://localhost:8010/data --out site_local
.venv/Scripts/python -m http.server 8010
# open http://localhost:8010/site_local/
```

Check the model and pages with `malloyyo lint` in `datasets/seattle_rentals/`.

## Documentation

- [DECISIONS.md](DECISIONS.md): every design and data decision, numbered, with the reason for it
- [USER_TESTING.md](USER_TESTING.md): what each tester did, what they found, and what changed
- [data_dictionary.md](data_dictionary.md): every data file, field and model source

## Future ideas

- **More areas beyond Seattle.** Suggested by a tester (see [USER_TESTING.md](USER_TESTING.md)). Other
  cities would need their own open data on rental registrations, code complaints and violations, and
  crime, matched to the same ZIP code and area maps.
