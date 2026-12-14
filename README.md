# Seattle Rent Check

**Should I rent here?** A free website for people looking for a rental in Seattle. Pick a ZIP code
or search an address to see, next to the rest of Seattle:

- **Housing problems** at registered rental properties: complaints (reports the city hasn't checked
  yet) and violations (problems a city inspector confirmed), since 2003 or in the last 3 years.
- **Reported crime** in the police areas around a ZIP code, per year and per 1,000 residents.
- **Typical rent** per ZIP code, schools and the distance to the nearest supermarket.
- A page for each rental property with its full record, and a link to search rentals in that ZIP
  on Zillow.

The ratings compare ZIP codes with each other. They describe what was reported, not how a particular
building or street feels to live in.

Pages: **Where to Rent** (map and ratings), **Rentals**, **Housing Problems**, **Crime**, and a page
for each property.

What testers found and what changed because of it: [USER_TESTING.md](USER_TESTING.md).

## Data sources

| Data | Source |
|---|---|
| Rental Property Registration, Code Complaints and Violations, SPD Crime Data | [Seattle Open Data](https://data.seattle.gov) (City of Seattle) |
| Police beat outlines, neighborhood names (Neighborhood Map Atlas), school locations | City of Seattle GIS |
| ZIP code outlines | King County GIS |
| Typical rent (median gross rent, ACS 5-year, table B25064) and 2020 population (Census blocks) | U.S. Census Bureau |
| Supermarket locations | © OpenStreetMap contributors, available under the Open Database License (ODbL) |

Map tiles: © OpenStreetMap contributors © CARTO.

What is left out on purpose: landlord and contact names, property names (they often contain a
person's name) and the free-text complaint descriptions (written by tenants). See
[data_dictionary.md](data_dictionary.md) for every field and [DECISIONS.md](DECISIONS.md) for why
things are built the way they are.

## How it works

- `scripts/03_fetch_raw.py` downloads the sources into `data/raw/` (not committed).
- `scripts/build_data.py` cleans and joins them into small Parquet files in `data/`: rentals
  matched to their housing records, crime by police area and month, shapes, rent, schools.
- `datasets/seattle_rentals/` is a [Malloy](https://www.malloydata.dev/) semantic model: every
  measure, rating and rule is defined there once (`rent_here.malloy`, `givens.malloy`).
- `datasets/seattle_rentals/dashboards/` holds the pages (React + Malloy queries), built with
  [malloyyo](https://www.npmjs.com/package/@malloydata/malloyyo). The built site is static: it runs
  the queries in the browser with DuckDB-WASM, reading the Parquet files over the web.

## Run it yourself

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

Never put a token or key in a file: scripts read them from environment variables only.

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

## Future ideas

- **More areas beyond Seattle.** Suggested by a tester (see [USER_TESTING.md](USER_TESTING.md)). Other
  cities would need their own open data on rental registrations, code complaints and violations, and
  crime, matched to the same ZIP code and area maps.
