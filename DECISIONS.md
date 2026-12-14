# Decisions

Each important choice in "Should I Rent Here? Seattle", why I made it, and what it costs. Newest at
the bottom. Numbers are from the build of 2026-12-08.

---

## 1. Leave out names and complaint descriptions (privacy)

**Decision.** The published data has no landlord or contact names, no property names, and no
free-text complaint descriptions. Every record links to its official page on the city's portal instead.

**Why.**
- The rental registrations include a contact-name column. It's never even downloaded.
- The property-name field often holds a person's name ("Manisha Joshi", "Chu - Owner") or a mailing
  address, so it can't be published safely. Rentals are labeled by street address.
- Complaint descriptions are written by tenants and can name people and units. One I sampled named a
  tenant in a specific unit. A dashboard that ranks buildings shouldn't republish that.

**Cost.** Readers can't see what each complaint said. I replaced the text with a short "problem type"
(decision 5) and the link to the official record, where the city decides what to show.

## 2. Count crime by SPD's beat field, and never map crime as dots

**Decision.** Crime is counted per police beat using the beat SPD records on each offense, then drawn
as shaded beats. There is no map of individual crime locations.

**Why.** SPD hides the location of many offenses: **31.6% of violent offenses** (98.5% of rapes, 96.5% of
homicides) but only 2% of property crimes. A dot map or a count of dots per area would undercount
violent crime by about a third and make some areas look safer than they are. SPD's beat field is filled
in on 98.9% of offenses, including the hidden ones.

**Cost.** Beats are coarse (55 for the city, a few km² each), so crime can't be shown street by street.
All numbers are **reported** offenses, not all crime.

## 3. Crime for a ZIP code means "the police beats covering this ZIP"

**Decision.** When a ZIP is selected, the crime numbers cover every beat that contains at least one
rental in that ZIP, labeled "Crime in the police beats covering this ZIP".

**Why.** Crime data has beats, not ZIP codes, and beat lines don't follow ZIP lines. A ZIP touches a
median of 4 beats and up to 8 (98101). The only honest choice is to say what the number covers.

**Cost.** A ZIP's crime number reaches beyond the ZIP, and two neighboring ZIPs can share beats.

## 4. Fill missing ZIP codes from the nearest rentals

**Decision.** 955 rentals (3%) have no ZIP or an invalid one ("98", "0", "90105"). They get the most
common ZIP among their 5 nearest rentals that have a valid ZIP, and are flagged
`zip_source = Filled from nearest rentals`. Housing records are filled the same way. 19 rentals stay
Unknown.

**Why.** Without a ZIP these rentals would disappear when someone filters by ZIP. Seattle's GIS hub
has no ZIP boundary file, and the King County ZIP layers I found were personal re-uploads, not
official sources. Rentals are dense, so the nearest-rentals guess is reliable except right on a ZIP edge.

**Cost.** A few rentals near ZIP edges may land in the neighboring ZIP. The flag makes this visible.

## 5. Problem types come from keywords

**Decision.** Each housing record gets a problem type (Heat & hot water; Mold, leaks & moisture;
Pests; …; Eviction, notices & rent) by searching its description and category for keywords. Physical
problems are checked before tenant-rights words, except the city's own tenant-rights shorthand
(POTA, TRAO, INRENT), which is checked first.

**Why.** The city's categories are too broad ("LandLord/Tenant" covers both a broken furnace and a
rent-increase question), and I can't publish the descriptions themselves (decision 1). Keywords give
readers a sense of *what* the problems are.

**Cost.** It's approximate. In spot checks most records were right, but about 8% end up in "Other / not
described" and some records mention several problems but get only one type.

## 6. Keywords decide only *whether* a record is about housing, never whether it's a violation

**Decision.** A record counts as a **confirmed violation** only when the city's own type says so
(`recordtypemapped = Case`: Notice of Violation, Citation, Unfit Building order). Everything else is a
**complaint**. Keywords are used only to include records whose category is blank, and those records
are flagged `included_by_keyword`.

**Why.** Complaints are allegations or questions. Violations are the city's finding. Mixing them would
smear buildings. Checked: every "Violation" in the data is a city `Case`, and every "Complaint" is a
`Request`.

**What the keyword records add.** Most violations have a blank category, so including them by keyword
matters:

| | Typed category only | + included by keyword |
|---|---:|---:|
| Violations, all years | 1,976 | 6,656 |
| Violations, last 3 years | 278 | 867 |
| Rentals with a violation, all years | 893 | 2,553 |
| Rentals with a violation, last 3 years | 266 | 644 |
| Complaints, all years | 24,347 | 38,834 |

(Counts before the keyword fix in #11; after it: 6,639 violations, 4,663 of them included by keyword.)

Spot checks of keyword-included violations found real housing problems (severe mold, a collapsed roof,
rodent infestations, broken heat), so they're included and flagged.

## 7. Count each housing record once, and rank buildings, not registrations

**Decision.** Citywide and ZIP totals count **distinct records**. The ranked list and the detail page
work per **building** (all registrations at one normalized address), and "per 10 units" divides by the
building's total units.

**Why.** Condo towers register each unit separately: 1400 HUBBELL PL is 85 registrations of 1–2 units.
Every registration there matches the building's 6 complaints. Adding up rentals' counts would give
40,241 complaints instead of the real 24,910 (+62%). Ranking registrations would show each 1-unit condo
at 60 complaints per 10 units, while the 94-unit building has 0.6.

**Cost.** A building page lists all records at the address, even if a problem was in one unit.
Single-house rentals with a few violations rank high, because one unit makes the rate jump, so the list
shows the count beside the rate.

## 8. A 36-month crime window, complete months only

**Decision.** Crime covers the 36 complete months before the build (now Dec 2023 – Nov 2026). "Per
year" means the 36-month total ÷ 3. The current, unfinished month is left out.

**Why.** Three years smooths out a single bad month or a one-off event while staying recent. Complete
months keep every month comparable in trend charts and make "per year" exact.

**Cost.** The newest days aren't shown until their month ends. Older changes (e.g. a beat that got
safer four years ago) aren't visible.

## 9. Show the top 300 buildings

**Decision.** The ranked list shows the top 300 buildings by violations per 10 units, for all of Seattle
and for any ZIP with more than 300. The page says when the list is cut.

**Why.** The static site renders up to 1,000 rows per table and is slow beyond a few hundred. 14 ZIPs
have more than 1,000 rentals (98103 has 3,024), so a full list wouldn't fit anyway. Most buildings have
no violations, so the top 300 covers the ones a renter would want to check.

**Cost.** A building outside the top 300 isn't in the list. In small ZIPs every building with a
violation fits; in the 14 large ZIPs some won't. An address search could fix this later.

## 10. The building page opens through a `# drill` link

**Decision.** Clicking a building in the ranked list opens `building.html?$BUILDING=<address>`, using
malloyyo's `# drill` tag on the `building` dimension. The page shows that building's records.

**Why.** Drill is malloyyo's built-in way to link pages, and it keeps the filter in the web address, so
a building's page can be bookmarked or shared. Tested on 2026-12-08 in the dev preview **and** in the
built static site (the one GitHub Pages will serve): the click opened the right page with the building
filled in, and the records matched the database.

**Cost / fallback.** Drill only works in tables drawn by malloyyo's renderer. If a custom (JSX) list is
needed later, it can link to the same `building.html?%24BUILDING=…` address directly.

## 11. Checking the keyword-included records by hand (50-record sample)

**What I did.** I drew a random sample of 50 records that were included because of their
description (`included_by_keyword`): 25 complaints and 25 violations, spread evenly over 2004–2025.
I read each one's description (in the raw city data; descriptions are not published) and marked
whether it's really a housing-condition problem.

**Result: 48 of 50 (96%) were real housing-condition problems:** no heat, sewage backups, mold, roaches
and rodents, leaks through ceilings, broken windows, exposed wiring. The 2 that weren't:
- a broken safety mechanism on an apartment complex's **parking gate**,
- a dispute about **people living in an attic** (a real tenant problem, but not a physical condition).

**Pattern in the misses.** Both got in only through the broad words *apartment / tenant / landlord*.
3,193 records were included by those words alone. In a sample of 20 of them most were still real
problems (a sinking floor, sewer backups, water shut off, a blocked fire exit), so dropping the words
would lose more than it saves. The non-housing ones were about **noise** (an outdoor music event),
**short-term rentals** (Airbnb) and **parking/garage doors**.

**Fix.** A blank-category record about noise, parties, Airbnb or parking is now left out unless it also
names a condition (heat, mold, leaks, pests, water, wiring…). That removed 227 records (45,490 → 45,263).
On the same sample, 48 of the 49 records still included are housing-condition problems (98%).

**Problem types (also checked).** The type was more often wrong than the inclusion. "Heat & hot water"
was triggered by any mention of a heater or hot-water tank, even in records about roaches or ceiling
leaks. Now it needs an actual lack of heat or hot water ("no heat", "furnace", "no hot water",
"heater broken"), and a new **Garbage & sanitation** type catches garbage and filth. Wrong types in the
sample fell from about 7 to about 4. The rest are records listing several problems, where the one
type shown is a secondary one. Problem types stay labeled as approximate.

## 12. The building list uses plain links, not `# drill` (main page) *(replaced by #20)*

**Decision.** On the main page, each building in the ranked list is a plain link to
`building.html?$BUILDING=<address>`, the same address `# drill` produces (built with malloyyo's own
`filters.oneOf()`, the function drill uses).

**Why.** The main page is a custom (JSX) page, because the maps and charts need it. malloyyo
deliberately doesn't let custom pages use its drill-enabled table (`Panel`). Drill itself works on the
built site (decision 10), so the link goes to exactly the page drill would open. Tested 2026-12-08 on the
built static site: clicking 720 N 80TH ST in the 98103 list opened its page with the right records.

**Cost.** Inside `malloyyo dashboard dev` the links don't work (its preview can't follow links between
pages). They work on the built and published site, which is what visitors use.

## 13. Default to the last 3 years, and keep the crime map citywide

**Decision.** The main page opens on housing records from the **last 3 years**, with a switch to
**all years (since 2003)**. The switch covers the headline numbers, the heat map and the building
ranking, and it's kept in the page address so a view can be shared. The beat map always shows all 51
land beats, with the selected ZIP's beats outlined.

**Why.** A renter cares about how a building is run now. 3317 NE 135TH ST has 9 violations, all from
2004–2008, and shouldn't top today's list. Three years also matches the crime window. Keeping the beat
map citywide lets you compare the ZIP's beats with the rest of Seattle instead of seeing them alone.

**Cost.** In the last 3 years only 477 buildings had a confirmed violation, so in most ZIPs the bottom of
the top-300 list is buildings ranked by complaints, or with none. The page says so. The all-years view
shows the longer history.

## 14. Water beats are drawn gray and left out of comparisons

**Decision.** SPD beats H1, H2, H3 (the Harbor Unit: Puget Sound and Lake Washington) and 99 (mostly
Lake Union) are drawn in light gray on the map. They're left out of the color scale and of "×
the median beat", and labeled as water beats when you hover over them.

**Why.** They're almost entirely water: H1 alone is 92 km² of Puget Sound. They have no rentals (99 has 5,
probably houseboats), and H2/H3 had no offenses at all in 3 years. Shading them would paint the Sound as
"safe" and pull the median down. The other 51 beats are the land beats.

---

# Design pass (2026-12-08): main page and building page

## 15. Reuse my earlier dashboards' look, and "Should I File?"'s way of guiding people

**Decision.** The pages use the frame and card style of my CFPB Consumer Complaints dashboard:
- a navy header with page tabs,
- a sticky white filter bar,
- a centered 1240 px column on a light-gray background,
- white cards with 10 px corners and the same text colors.

The guidance follows its "Should I File?" page:
- "How to use this page" in 3 numbered steps near the top,
- every section heading is a renter's question, with a one-line answer computed for the current selection,
- big plain numbers,
- a verdict box with a colored left border on the building page,
- detailed caveats moved to "About this data" at the bottom.

**Why.** "Should I File?" won both of my user tests on that project partly because it *told people what to
do* ("it tells you to use the filters"), and its testers asked for bigger numbers and plain words. The
people using this site are renters, many new to Seattle, not data people. A consistent look also makes
my portfolio read as one body of work.

**Cost.** The page is long (about 4,600 px at laptop width, mostly the 50-row building table).

## 16. One combined map instead of two

**Decision.** Crime and housing problems are on one map, taller than wide and opened on Seattle's city
limits:
- **police beats are softly shaded** by violent or property crime per year,
- **housing problems are drawn on top** as strong green squares about 250 m wide,
- a switch shows Both / Crime only / Housing problems only, next to the Violent / Property and
  Confirmed violations / Complaints switches,
- the selected ZIP's beats are outlined in amber,
- hovering a beat or square shows a one-sentence summary.

**Why.** A renter asks one question, "what's this area like?", so both answers belong in one picture.
Soft shading for the large areas and strong color for the small squares keeps both readable at once.

**Fix for "Style is not done loading".** The map is created once with an empty map layer, and every data
update waits until the map's style has loaded, one update at a time, including when filters change. If
drawing still fails, visitors see one plain sentence ("The map couldn't finish drawing. Please reload
the page."), never raw error text. The same applies to every query on the page. Tested by switching
the ZIP three times in quick succession: no errors.

## 17. One meaning = one color

| Meaning | Color | Where |
|---|---|---|
| Crime: violent | dark reddish purple `#8E3B78` | tiles, beat shading, chart, hover text |
| Crime: property | light reddish purple `#C27BAE` (text `#9E4A85`) | same |
| Housing: confirmed violation | dark bluish green `#00684F` | tiles, squares, tables |
| Housing: complaint | light bluish green `#5DBB9C` (text `#23785F`) | same |
| The thing you picked (ZIP's beats, current tab) | amber `#E69F00` | outlines, tab underline, row hover |
| Verdict boxes | green / slate / gold left border | building page only, as on "Should I File?" |
| Everything else | grays and the navy frame | |

**Why.** The two families come from the Okabe-Ito colorblind-safe palette (reddish purple and bluish
green), so they stay apart for the common kinds of color blindness, and they avoid the political
red-vs-blue look. Complaints and violations are two shades of one family, because they're two strengths
of the same signal. Amber stays free for "what you picked", as in my CFPB dashboard. The "EMERGENCY" tag
was purple at first, which would have meant "crime", so it's a gray badge now.

## 18. Numbers people can grasp

**Decision.**
- The tiles use **"X in 100 buildings"** (e.g. "2 in 100 buildings had a confirmed violation since Dec 2023")
  and **per 1,000 rental units** (e.g. "3.4 confirmed violations per 1,000 units").
- Crime is "**per year**", compared with **a typical beat** (the middle of the 51 land beats): "0.8 times a
  typical beat", "less than half a typical beat".
- The building table keeps **per 10 units** as its rate column.

**Why.** "0.03 per 10 units" is unreadable; "2 in 100 buildings" isn't. Per 1,000 units works for areas
with thousands of units. For a single building, per 1,000 units would turn one violation in a 1-unit
house into "1,000", so the building table uses per 10 units. The table's main columns are counts anyway
(decision 19).

## 19. Rank buildings by number of confirmed violations, then complaints

**Decision.** The list ranks buildings by **confirmed violations**, then **complaints**, then address,
with the rate per 10 units as a column. It shows **50 at a time** with a "Show 50 more buildings" button,
up to 300. A **Find a building** search box in the filter bar covers every other address.

**Why.** Ranking by rate put 1-unit houses with one or two violations at the top ("20 per 10 units"),
which mostly reflects building size. Counts first puts the places with the most confirmed problems on
top (800 Seneca St: 7 violations, 104 complaints in 3 years), and the rate column still shows size. The
old scroll box was hard to use; a plain table with a button isn't.

**Search.** malloyyo 0.2.81 has a `Search` control, but it filters the page instead of picking a
building. So the search box is custom: as you type (3+ letters), it runs a small query (`building_search`,
a "contains" filter on the address) and lists up to 8 matching buildings. Spelled-out words are
shortened the way the city writes addresses ("720 north 80th" finds 720 N 80TH ST). Enter or a click
opens the building.

## 20. Page links use `useGoTo()`; tabs live in the navy header

**Decision.**
- Every link between pages (building rows, search results, Back, the tabs) uses `useGoTo()` from my CFPB
  dashboard. It sends malloyyo's own "navigate" message, the one `# drill` uses, carrying the filters.
- The tabs are in the navy header, as on the CFPB dashboard, and `scripts/finish_site.mjs` hides
  malloyyo's own black top bar after each build.
- The building page keeps the ZIP you came from, so "Back to ZIP 98103" returns there.

**Why.** Plain links (decision 12) worked on the built site but not in the dev preview; `useGoTo()` uses
the host's navigation, like drill. My NYC dashboard's `add_tabs.mjs` turned malloyyo's bar into tabs;
with the navy header that would have made two rows of tabs, so the CFPB approach (hide the bar) fits
better.

**A malloyyo detail worth knowing.** A page keeps a filter in its address only if its main query uses it.
The building page didn't use the ZIP, so the ZIP vanished and "Back" went to all of Seattle. The building
query now mentions `$ZIP` in a count that filters nothing (`count() { where: zip ~ $ZIP }`), which keeps it.

**Tested on the built site:** the search opened 720 N 80TH ST, its Back link returned to 98103, and list
rows open their buildings. *Not tested in the dev preview:* the in-app browser I test with blocks the
preview's sandboxed frame, so the custom pages don't show there at all. `useGoTo()` is the same code
that works in the CFPB dashboard's dev preview.

---

# Wording pass (2026-12-08)

## 21. Write for someone skimming on a phone

**Decision.** Every piece of text on the two pages was rewritten to be short and direct:
- **Short sentences:** none on the page is longer than 15 words, checked automatically on all of Seattle,
  ZIP 98103 and a building page.
- **The point first**, with at most one comparison per number.
- **Caveats live in "About this data"** at the bottom.

Plain words replace the technical ones:

| On the page | Instead of |
|---|---|
| area, "nearby" | police beat |
| crimes | offenses |
| homes | rental units |
| rental buildings, city rental records | registrations, rental inspection program |
| violation (after "Words to know") | confirmed violation |
| Seattle average | typical / median beat |

- **"Words to know"** keeps only Complaint ("Someone reported a problem. Not checked yet.") and Violation
  ("A city inspector checked and found a problem.").
- **About this data explains beats once**: "Crime is counted in the police department's 51 areas, called
  beats", and that "nearby" means the beat a building is in.
- **Why areas, not dots** also moved there from the map.
- **Big numbers are rounded** in labels ("203,000 homes", "38,000 property crimes"). Per 1,000 homes shows
  whole numbers ("3 per 1,000 homes").
- **The building list** shows 20 at a time, without the per-10-units column (it wasn't used for ranking).

**Why.** The people using this are renters, often on a phone, not data people. Shorter text also makes
the page about 1,300 px shorter (about 3,300 px at laptop width).

## 22. "Seattle average" is a real average now (not the median)

**Decision.** Crime comparisons use the **average of the 51 land beats** (about 103 violent and 740
property crimes a year), not the median (92 violent). The ratio is put in words: "about half the
Seattle average", "about three-quarters of the Seattle average", "about 3 times the Seattle average".

**Why.** The page now says "Seattle average", and calling a median an average would be untrue. Using the
mean keeps the words honest. A few comparisons shifted slightly (720 N 80th St's area: 0.5 times the
median → "about half" the average; 98103's areas: 0.8 times the median → "about three-quarters" of the average).

**Cost.** A few very busy downtown areas pull the average up, so most areas are "below average". About
this data says what the average is.

---

# Explore pages (2026-12-08)

## 23. Housing trends start in 2018: the city changed what it records

**Decision.** The "Are housing problems getting better or worse?" charts start in **2018**. "About this
data" on the Housing page and the main page says why.

**Why.** Complaints at rentals were flat at about 250–320 a year until 2016, then jumped to 1,240 in 2018.
Almost all of the jump is one category the city started using: "LandLord/Tenant" complaints went from 0
(2015) to 184 (2017) and 915 (2018). That's a change in recording, not a 5× rise in problems, so years
before and after aren't comparable. Living-condition complaints grew more gradually (367 in 2017 → 1,895
in 2026).

**What the page says.** Last 3 years vs. the 3 before (2024–26 vs. 2021–23): violations up 48% (599 vs.
404) and complaints up 58% (10,504 vs. 6,647), both checked in DuckDB. 2020–2022 were unusually low
(the pandemic years), and older years only include buildings that are rentals today.

## 24. How the Explore pages are built

**Decision.** Three pages in the header tabs, next to the main page, with the same frame, colors and
wording rules (#15–#22). Each has question headings, a one-sentence answer computed from the data,
2–4 charts and "About this data".

- **Housing problems:**
  - violations and complaints each year since 2018,
  - problem types (violations dark green, complaints light green),
  - ZIP codes ranked by violations per 1,000 homes, with a line for Seattle as a whole.
- **Crime:**
  - violent and property crimes each month,
  - areas ranked by violent or property crime per year (switch), with a dashed Seattle-average line.
- **Rentals:**
  - buildings and homes by building size,
  - rental homes by ZIP,
  - "X in 100 buildings had a violation" by size.

Details that matter:
- **The picked ZIP is amber everywhere:** its bar in the ZIP rankings, and its areas in the crime ranking
  (added below the top 12 if needed). The tabs keep the ZIP when you switch pages (tested: Rentals → Crime
  with 98103 drew its 6 areas in amber).
- **Areas are labeled by their ZIP** ("Area K3 · near 98104"), the ZIP with most of the area's rental
  buildings, because beat codes mean nothing to renters.
- **ZIP codes with fewer than 500 rental homes aren't ranked** for violations per 1,000 homes; a handful
  of records would put them on top.
- **Counts with no crime or housing meaning** (buildings, homes) are neutral gray, per #17.
- **Every chart is drawn from rows the page already has**, so a failed query shows the friendly message.
  malloyyo's chart component prints raw error text when it runs a query itself; the main page's crime
  charts were switched over too.

**Checked.** Each page's answers were compared with DuckDB:
- 98199 has the most violations per 1,000 homes (5.9; 98118 is close at 5.7),
- 98109 has the most rental homes (19,205),
- 61% of rental buildings have 1 home, and 57% of homes are in buildings with 50+.

No banned words, and no sentence over 15 words outside "About this data".

**Cost.** "Bigger buildings had more violations" is true per building but not per home: a 50+ building has
50+ homes' worth of chances. "About this data" on the Rentals page says so.

## 25. Explore pages, second version: cards, maps and a different chart for each question

**Decision.** Each Explore page starts with 4 cards specific to that page (none repeats the main page's
tiles). Location is always a map, and each page uses a mix of chart types with at most one bar chart.

- **Housing problems:**
  - Cards: change in violations vs. the 3 years before (+48%), most common violation (Mold, leaks &
    moisture, 30%), most common complaint (Eviction, notices & rent, 44%), violations still open (311,
    164 of them opened in the last 3 years).
  - Charts: one trend with two panels sharing the year axis; a dot plot of each problem's share of
    violations vs. complaints; a ZIP map shaded by violations per 1,000 homes, with a top-5 list.
- **Crime:**
  - Cards: property crimes a year (37,674), violent crime vs. last year ("Same", −1%), most common crime
    (Theft from cars, 8,500 a year, 12%), area with the most violent crime (Downtown / International
    District, 308 a year).
  - Charts: a month-by-type heat grid (each type against its own usual month); a map of the 51 areas
    with a Violent / Property switch and a top-5 list; a treemap of crime types.
- **Rentals:**
  - Cards: rental homes (202,691), single-home rentals (61% of buildings), homes in buildings with 50+
    (57%), ZIP with the most rental homes (98109, about 19,000).
  - Charts: two 100% bars (buildings vs. homes by building size); a ZIP map of rental homes; a lollipop
    chart of buildings with a violation, out of 100, by size.

**Facts that needed new data.**
- **Most common type of crime:** SPD's subcategory ("LARCENY-THEFT") is too vague, so the build now keeps
  the detailed description in `crime_types.parquet`, with plain names (Theft From Motor Vehicle → "Theft
  from cars"). "Not Reportable to NIBRS" is a record-keeping label and is left out.
- **Violations still open:** "open" = any status other than Completed, Compliance Achieved, Closed or
  Withdrawn. 311 violations at rentals are open, but only 164 were opened in the last 3 years; one has
  been "Initiated" since 2008. The card says how many are recent.
- **"Single houses":** the data doesn't say what kind of building a rental is, only how many homes it has.
  The card says "Single-home rentals: 61% of rental buildings have 1 home", with the context line
  "Mostly houses, ADUs and condos".

**Police areas by name.** Pages never show beat codes. Each beat is named after the Neighborhood Map Atlas
sub-neighborhood(s) covering most of it (`scripts/area_names.py`, measured by overlapping area). A second
neighborhood is added when it covers at least half as much, and the district goes first when renters
know it ("Downtown / International District", "Capitol Hill / Broadway"). Repeats get their next
neighborhood, so all 51 names are unique. The main page's map hover uses the names too.

**ZIP maps use King County GIS**, the county's official "Zipcodes for King County and Surrounding Area –
Waterbody Removed" layer, not Census ZCTAs. It covers every ZIP in the rental data, and with water
removed the shapes follow the shoreline. ZIP codes with fewer than 500 rental homes are gray on the
violations map.

**Checked** in DuckDB: every card and answer above (open 311/164; 30%/44%; Theft from cars 8,529 a year,
12.1%; Downtown / International District 308; violent crime 5,086 vs. 5,163; 61%/57%; 202,691 homes). No
console errors, no banned words, no beat codes, and no sentence over 15 words outside "About this data".

## 26. "Seattle Rent Check": one filter bar, a building size filter, the same card shape everywhere

- **Name and frame.** The site is now "Seattle Rent Check"; the main heading asks "Where should I rent in
  Seattle?". Tabs are centered in the navy header. The "All of Seattle" label is gone from every page.
- **Filter bar.** A tinted bar titled "Filter this page" with 42 px controls on one row, plus a "Clear
  filters" button on every page. Clear resets ZIP, search, size and years, and the maps zoom back to all of
  Seattle (the map re-centers whenever its view key changes).
- **Building size filter**: Houses (1 home), Small buildings (2–19), Large buildings (20+), from each
  building's total homes. It applies wherever rentals or housing problems are counted, including the
  Seattle comparison numbers. The main map's squares now count only records at rentals, so they follow it
  too. The "most violations" ZIPs on the main map became 98122 and 98102.
- **Cards**: every card has a label for what it counts, the big number and one plain line.
- **Maps** use CARTO Voyager tiles with lighter shading (crime 35%) so streets show through.
- **Charts**: every chart shows exact numbers on hover (malloyyo puts Vega tooltips in a slow native
  `title`; `TipBox` in `shared/charts.jsx` shows them at once). The season grid prints counts in its cells
  and has a legend. Its column labels are one line ("Winter '24") because two-line labels overlapped the
  cells. The treemap has a color legend and numbers. The Rentals "kinds" chart compares each size group's
  % of buildings with its % of homes (houses 61% of buildings, 8% of homes; large 7% and 72%).
- **Words**: "median" is no longer on any page outside About ("Rent paid by renters"). The crime types
  "Other offenses" and "Family offenses, nonviolent" are renamed "All other crimes" and "Family crimes,
  nonviolent".

## 27. Rent: Census ACS median gross rent by ZIP (not HUD Small Area Fair Market Rents)

Two sources were compared:

| | ACS 5-year, table B25064 by ZCTA | HUD Small Area Fair Market Rents |
|---|---|---|
| What it is | What renters actually pay, including utilities (half pay more) | A payment standard for vouchers, set near the 40th percentile of recent movers' rent |
| By bedrooms | No (all units) | Yes |
| Download | census.gov table-based summary file, no key | huduser.gov blocks scripts (bot check, HTTP 202) |

ACS is used: it describes real rents for all renters, and it can be downloaded reproducibly without a key.
The Census API now needs a key, so the build reads the 2020–2024 summary file (`acsdt5y2024-b25064.dat`).
The 2021–2025 file isn't published yet. HUD's site wasn't bypassed.

- Seattle city: **$2,030 ± $22** a month. ZIP values range from $1,457 to $2,638 (98164, tiny).
- Rent is per ZIP code (ZCTA), never per building. The building page says so in its rent line.
- Where rent shows: a main page card (ZIP vs Seattle), the ZIP summary sentence, a "Rent" layer on the main
  map (ZIP codes in navy, all of Seattle even with a ZIP picked), the Rentals map's rent layer, and the
  building page.
- Rankings ("Highest typical rent") only use ZIP codes with 500+ rental homes. 98164 has 10 rental homes
  and a ±$397 margin, so it would otherwise top the list. Hover shows every ZIP's margin of error.
- Rent colors go in straight steps from the lowest to the highest rent. With the old 0-based ramp every
  ZIP looked almost the same dark blue.

## 28. Ratings for a ZIP code: five groups, three separate ratings, crime per 1,000 residents

When a ZIP is picked, the main page shows three ratings side by side: violent crime, property crime and
housing violations. Each is "Much lower / Lower / About average / Higher / Much higher than most of
Seattle". They are never combined into one score. The wording is neutral, never "safe" or "dangerous".

- **Groups**: the 23 ZIP codes with 500+ rental homes are ranked and split into five equal groups
  (fifths). The other 7 (98134, 98146, 98155, 98164, 98168, 98177, 98178) show "Not enough data". Most of
  them lie mostly outside Seattle.
- **Comparison line**: each card compares with the middle ZIP code, not the citywide rate. The citywide
  violation rate (3.0) sits below the middle ZIP (3.1), so "Lower … Seattle: 3.0" read as a contradiction.
- **Violations**: violations at rentals in the last 3 years per 1,000 rental homes, with the building size
  filter (a ZIP needs 500 homes of that size).
- **Population**: Census 2020 counts from TIGER/Line 2020 blocks for Washington (`POP20`, no API key).
  Each block goes to the police area that contains its inside point. The 55 areas hold 753,574 people,
  2% above Seattle's official 737,015, because a few areas reach past the city line.
- **Crime, two ways** (`zip_crime.parquet` keeps both). Each uses the police areas holding the ZIP's
  rentals, the same areas as the ZIP filter:
  - (a) crimes a year in the average area around the ZIP;
  - (b) crimes a year per 1,000 residents of those areas.

  They disagree often. Violent crime: 14 of 23 ZIPs change group, 2 by two steps. Property crime: 18 of 23
  change, 8 by two or more steps.

  | ZIP | Violent (a) | Violent (b) | Property (a) | Property (b) |
  |---|---|---|---|---|
  | 98101 Downtown | Higher | Much higher | Lower | Much higher |
  | 98104 Pioneer Sq / ID | Much higher | Much higher | About average | Much higher |
  | 98121 Belltown | Higher | Much higher | Higher | Much higher |
  | 98144 | Much higher | Much higher | About average | Much higher |
  | 98109 SLU / Queen Anne | Higher | About average | Much higher | Higher |
  | 98105 U District | About average | Much lower | Much higher | Lower |
  | 98108 | About average | Higher | Much lower | Higher |

  Downtown's police areas are small, so per area (a) its property crime looks "Lower" or "About average",
  which is misleading. Per resident (b) downtown is "Much higher" on both, but its rate is inflated by
  workers and visitors, who aren't residents. (b) is used for now because it is the usual crime rate and
  doesn't depend on how the police drew area lines. About explains the downtown effect. **Confirmed: per
  resident** (`CRIME_RATING` in `overview.jsx`; the per-area numbers stay in the data for #30).
- With a ZIP picked, the map sentence and the "Violent crimes a year nearby" card no longer say "about the
  Seattle average" (method a), so they can't contradict the rating.

## 29. Most common problems by ZIP: a list and a hover, not a map color

- **Housing page**: the ZIP map has a Violations/Complaints switch. Hovering a ZIP lists its top 3 problem
  types with counts for that kind and period.
- **Main page**: with a ZIP picked, a "Most common problems here" card sits next to the ratings. It
  follows the map's Violations/Complaints switch and the years filter. Each type's share is compared with
  Seattle's share ("2× the Seattle share", "about the Seattle share", "half the Seattle share").
- **Not a map color**: most ZIPs share the same top type, so coloring by it would mislead. Last 3 years,
  ZIPs with 10+ records: eviction notices top complaints in all 25; mold tops violations in 13 of 18.
- **Minimum 10 records** of that kind in the period; otherwise "Too few records to compare."
  "Other / not described" is left out of the top 3 but counts in the shares' totals.
- Types are keyword guesses (#7), so the card notes once that they are approximate.
- **Checked** in DuckDB: 98103, last 3 years: violations mold 13, heat 10, eviction notices 7; complaints
  eviction notices 289, mold 71, then a three-way tie at 27. 98164 shows "Too few records".

## 30. A "workers and visitors" note on crime ratings

Crime per resident runs high where few people live but many work, shop or go out. The two crime rating
cards of those ZIP codes say: "Many people work in or visit this area, so crime per resident runs high."
About this data has the full explanation.

**Which ZIPs** (decided by the data, so it updates with each refresh): the note shows when
- the per-resident group is at least 2 steps above the per-area group (#28) for violent or property
  crime, **or**
- the police areas around the ZIP average fewer than 11,000 residents.

Today that is 5 of the 23 rated ZIP codes:

| ZIP | Residents per area | Why |
|---|---|---|
| 98104 Pioneer Square / ID | 7,352 | few residents; property About average → Much higher |
| 98101 Downtown | 8,854 | few residents; property Lower → Much higher |
| 98121 Belltown | 10,612 | few residents (both crimes move one step up to Much higher) |
| 98144 | 11,726 | property About average → Much higher (its areas include Downtown / International District, 5,727 residents) |
| 98108 | 12,605 | property Much lower → Higher (its areas include the Industrial District, 357 residents, and Georgetown, 2,628) |

98122 (12,291 residents per area) moves only one step and has no note. One quirk: a ZIP's areas include
every police area holding even one of its rentals, so 98108's list includes the University District (one
stray rental). That adds residents and lowers its rate a little; it doesn't change its group.

## 31. Rents with wide margins are shown as approximate

ACS rents are survey estimates. Where the 90% margin of error is more than 10% of the rent, the page shows
"$1,965 ± $210 (approximate)" instead of a plain number (main page card and ZIP sentence, map hovers,
Rentals answer, building page). These ZIPs are gray on both rent maps and left out of the color scale
and the "Highest typical rent" list, so they can't drive a comparison. Today that is 4 ZIP codes: 98164
(±15%, 10 rental homes), 98178 (±10.9%), 98136 (±10.7%, West Seattle, 1,793 rental homes) and 98134
(±10.2%). Before, 98164 and 98134 set the top and bottom of the rent colors. The color scale now runs from
$1,465 to $2,483. There is no rent rating; rent never feeds the three ZIP ratings.

## 32. Clickable map lists, top problem per ZIP, 5% rule for a ZIP's police areas

- **Clickable lists** next to every map (main, Housing, Crime, Rentals), built once in `shared/ranked.jsx`.
  Hovering an item outlines it on the map in navy. Clicking it outlines it in amber, zooms to it and pins
  its details. ZIP items get a "Filter page to this ZIP" link. Clicking again or "Clear filters" goes back
  to all of Seattle; the pick is kept in the page address (`pick`). The main map's list follows its layer:
  areas for crime, ZIPs for housing problems and rent.
- **Most common problem per ZIP** ("mostly Mold, leaks & moisture") in ZIP lists, ZIP hovers and the
  selected-ZIP sentences. It follows the Violations/Complaints switch; the Rentals page has none, so it
  uses violations. Fewer than 10 records: "too few to say".
- **One decimal** for "per 1,000 homes" in lists and sentences. The crime legends show 0 to the maximum.
- **A police area counts for a ZIP** only if it holds at least 5% of the ZIP's rentals, or 10 rentals if
  that is fewer (121 → 103 links). Rating groups that changed: 98102 property Higher → Much higher;
  98105 property Lower → About average; 98106 property Much lower → About average; 98107 violent Much
  lower → Lower; 98108 property Higher → About average; 98115 property About average → Lower; 98119
  violent Lower → About average, property About average → Higher; 98122 violent Higher → Much higher;
  98126 violent About average → Lower; 98133 property Lower → Much lower; 98136 violent Lower → Much
  lower; 98144 violent and property Much higher → Higher (it no longer includes Downtown / ID).
- **Workers-and-visitors note, new rule**: a ZIP gets it when one of its areas has fewer than 6,000
  residents and more than twice Seattle's crime per resident (`zip_crime.visitor_areas`). Today: 98101,
  98104, 98121, 98108. The #30 rule would have dropped 98121 after the 5% rule.
- **Checked** in DuckDB: 98199 16 violations / 2,730 homes = 5.9; 98102 mostly heat (16 vs 14 mold).
  No console errors on any page.

## 33. "Your selection" panel, specific how-to steps, and violation types on the cards

**One place to read details.** A "Your selection" panel sits under the filter bar on every page and stays
pinned with it while scrolling, so it is visible when you click something on a map further down. It
shows, first match wins:
1. a ZIP or area clicked on a map or in a map's list;
2. the ZIP filter (on the building page, the building's ZIP);
3. Seattle, with "Pick a ZIP code above to compare it with Seattle."

- **For a ZIP code:** its main neighborhoods, the three ratings (violent crime, property crime,
  violations; never combined), typical rent vs Seattle, the top 3 housing problem types (with "2× the
  Seattle share" when a type is clearly bigger), and the workers-and-visitors note.
- **For a police area:** crimes a year vs the Seattle average, 2020 residents, crime per 1,000
  residents, and the note for work-and-visit areas.
- **Per page:** each page shows the facts that fit it. Crime shows ratings only; Housing shows ratings
  and problems; the main, Rentals and building pages show everything.
- **Clicking:** clicking a shape on a map now picks it, like clicking its list item. The pinned card on
  the map is gone: the panel replaces it. Hover cards stay for quick looks.
- **Size:** the panel is one row (about 100 px) with a "Hide" button, so the pinned area stays small at
  laptop height.
- **Main page:** the separate "How 98101 compares" and "Most common problems here" cards are gone; the
  panel shows the same facts. The explanation of the ratings stays in About this data.
- **Data:** queries are `panel_*` in every page's .malloy, so the panel works the same everywhere.

**Main neighborhoods per ZIP** (`zips.neighborhoods`): up to 3 Neighborhood Map Atlas names that hold
the most of the ZIP's rental homes, each with at least 5% of them. By rental homes, not land area,
because that is where renters live: 98103 → "Fremont, Wallingford, Greenwood".

**How to use this page** now names what to look at and why, and mentions the cards. Each step is a
link that scrolls to its section, just below the pinned bar. Step 1 puts the cursor in the ZIP menu.
The main page has 4 steps; Housing, Crime and Rentals each have their own 4.

**Violation types on the cards.**
- Main page: the "Properties with a violation" and "Violations" cards add "Most common: Mold, leaks &
  moisture (30%), then Heat & hot water (14%)." It follows the ZIP, building size and years filters.
  Shares are of all violations, so they match the Housing page.
- Housing page: its "Most common violation" and "Most common complaint" cards add the second type.
- Building page: the Violations and Complaints cards add the building's own most common type
  ("Most common: Mold, leaks & moisture (2 of 3)").
- ZIP lists, hovers and sentences already show "mostly …" (#32).
- Wording asked for in the request: step 4 says "list" and "property", and the main card is
  "Properties with a violation". The rest of the site still says "building".

**Checked** in DuckDB:
- Seattle, last 3 years: mold 185 (30.3%), heat 85 (13.9%), eviction notices 75 (12.3%).
- 98103: violent and property crime "Lower"; violations 3.38 per 1,000 homes, "Higher" among the 23 ZIPs.
- Banned words: none visible outside About on any page. Console: no errors.

## 34. Main map: two clear control rows, property dots, and a complaint glow

**Controls.** "Show: Both / Crime / Housing problems / Rent" mixed two questions: crime and rent both
color the areas, and "Both" sat next to four options. It is replaced by two rows:
- **"Color areas by: Crime / Rent / Plain map"**: crime keeps its Violent / Property switch.
- **"Housing problems: Show / Hide"**: with the Violations / Complaints switch.

Each legend shows only when its layer is on the map. Housing problems can now show on top of rent too.
No other map used the old control: the Explore maps each show one thing.

**Dots instead of 250 m squares.**
- **What a dot is:** one dot per rental property with at least one violation in the period. It
  follows the ZIP, building size and years filters.
- **Look:** dot size grows with the square root of its violations (4 to 18 px), so one big building
  can't hide its neighbors and dots stay small when zoomed out. They are housing green with a white
  outline. Map dots can't have a stroke, so the outline is a white dot 3 px larger underneath. The
  legend reads "Dot size: number of violations".
- **Hover:** address, violations, complaints and the most common violation type.
- **Click:** opens the property's page.

**5,000-row limit: dots for violations, a glow for complaints.** Properties with a record:

| | Last 3 years | Since 2003 |
|---|---|---|
| Violations | 477 | 1,986 |
| Complaints | 3,593 | 6,705 |

Violation dots fit in both periods. Complaints break the limit since 2003, and 3,600 dots would cover
the map in the last 3 years anyway. So complaints are always a smooth glow (Plotly `densitymap`),
weighted by complaints and built from the 250 m block counts (1,316 blocks, last 3 years). Using one
look for complaints in both periods keeps the switch predictable.

**List beside the map.** With a ZIP picked, "Most violent crime" lists the areas around that ZIP
("Most violent crime around 98101"), not the citywide top 5.

**Checked** in DuckDB:
- Dots: 477 citywide and 17 in 98101, last 3 years (the card's "17 buildings" agrees); 1,986 since 2003.
- 800 Seneca St: 7 violations, 104 complaints; most common: Structure & repairs (2 of 7).
- Clicking its dot opens its page. Banned words: none visible outside About. Console: no errors.

## 35. "Property" on the page, "building" only for physical size

Visitors now read "property/properties" wherever they saw "building/buildings": the cards ("Rental
properties", "Properties with a violation"), the property list and its table heading, map hovers, the
property page (tab title "Property record"), the Rentals page ("Rental properties", "How many
properties had a violation?") and About this data.

"Building" stays only where it means physical size: the "Building size" filter, the size groups
("Small buildings (2–19 homes)", "Large buildings (20+ homes)"), "Rental homes in buildings with 50+",
"Bigger buildings have more homes", and "buildings found unfit to live in".

Code names, query names and the page address (`building.html?$BUILDING=…`) are unchanged, so old
links keep working.

## 36. One job per part, short steps, and the "Puget Sound" palette

**No repetition.** Each part of a page has one job:
- **"Your selection" panel:** what you picked and how it rates. With no ZIP it is one slim line:
  "Showing all of Seattle. Pick a ZIP code to see how it rates." With a ZIP it shows the neighborhoods,
  the three ratings and the workers-and-visitors note, with no rent or problem types. While its data
  loads it shows "…", not "Not enough data".
- **Cards:** the numbers.
  - The main page has 4 equal cards: Typical rent, Rental properties, Violations, Violent crimes a year.
  - "Properties with a violation" is folded into the Violations card ("About 29 in the last 3 years,
    at 16 in 100 properties"), followed by "Most common: …".
  - When the share of properties and the rate per home point opposite ways and the ZIP is mostly large
    buildings (more than 1.5× Seattle's homes per property), the card adds "Mostly large buildings here:
    more have a violation, fewer per home." 98101 shows it. A matching line covers ZIPs of mostly houses.
- **Headings and sentences:**
  - "At a glance: all of Seattle" is just "At a glance".
  - Map and chart sentences describe the map or chart, not the cards' numbers ("The amber outline
    marks the areas around 98101…", "Darker boxes are seasons with more of that crime than usual.").
  - The Crime and Housing ZIP sentences no longer compare per area ("about the Seattle average"),
    which could contradict the per-resident or ranked rating in the panel. They now state the numbers.
- **Property page:** the verdict judges ("The city found violations here in the last 3 years") and
  the cards count. The repeated crime box is gone.
- **Rentals cards:**
  - "Rental properties that are houses" (already the chart's bars) is now "Typical rent".
  - "ZIP with the most rental homes" (already the list's first item) is now "Homes per property".

**Steps.** Three short steps per page, as links to their sections, in equal columns. They wrap rather
than being cut off: at 1024 px they fit on one line, and on a phone they stack and step 3 takes two
lines. The map tip is a small hint next to the map controls.

**Phones.** Under 640 px the header, filters and panel scroll away instead of staying pinned (pinned,
they covered most of the screen), and the cards stack in one column.

**Palette: "Puget Sound"** (Seattle-inspired colors only; no team names or marks). All colors live in
one palette in `shared/ui.jsx` (`PALETTE = "P"`), used by every page, map and chart.

| Role | Color |
|---|---|
| Header bar | #2C5F7C; tab underline ice blue #A8DDEB |
| Headings, pressed buttons | #1F4E6E |
| Page and cards | white |
| Filter bar | ice #E6F2F7 |
| Accent (links, focus) | #1E6E8E |
| Crime | violent #7E3A86, property #B98ABF (text #8C4A94) |
| Violations | #12735A |
| Complaints | #6DC4A2 (text #1A7A5F) |
| What you picked | amber #E69F00, used only for that (no longer the current-tab underline) |
| Rent | #E3F1F7 → #6FA8C4 → #1F4E6E |
| "Too few" gray | #DCE4EA |

- **Contrast:** every text color is at least 4.5:1 on white and on the filter bar. The first accent,
  #2E86AB, was 3.6:1, so it is #1E6E8E.
- **Other option:** an "Evergreen" option (forest green and slate on warm off-white, with teal housing
  and wine crime) was compared and not chosen. It stays in the palette code.
- **An earlier mistake:** a first pair of options looked identical. Several frame colors (cards, panel,
  page, header text) were still fixed, so only small hue shifts showed. All frame colors are in the
  palette now.

## 37. One number per meaning across pages, and a Zillow link

**Counts that differed, and why.**
- **Rental properties: 25,609 (main) vs 25,607 (Rentals).** The Rentals size chart leaves out
  properties that list 0 rental homes (8211 20th Ave NE, 3637 48th Ave SW). Its card reused that
  total. The Rentals cards now use all 25,609 (query `rentals_total`); only the size chart leaves the
  2 out, as its About says.
- **Violations "in the last 3 years": about 610 (main) vs 599 (Housing).** The main page counts the last
  36 months (608); the Housing trend counts calendar years 2024–2026 (599, vs 404 in 2021–2023). The
  Housing card and trend sentence now name their years instead of saying "last 3 years".
- **Areas around a ZIP: 6 (main) vs 8 (Crime) for 98101.** The Crime page still used every area holding
  any of the ZIP's rentals. It now uses the 5% rule (`zip_beats`, #32), like the main page, the ratings
  and the crime cards.
- **Checked, same everywhere:** rental homes (202,691, "about 203,000"), property crimes a year
  (37,674, "about 38,000"), typical rent ($2,030), 98103's properties (2,863) and 98101's 17 properties
  with a violation (card, dots and list).

**Zillow link.** When a ZIP is shown in the "Your selection" panel (also on the property page, for the
property's ZIP), a small link reads "See rentals in 98103 on Zillow ↗". It opens Zillow's own rental
search for that ZIP (`https://www.zillow.com/homes/for_rent/98103_rb/`) in a new tab. Nothing from
Zillow is copied or stored.

**Checking the link:**
- Every link is built the same way from the 5-digit ZIP code.
- Opened in a browser, the 98103 link showed "Rental Listings in 98103".
- A second automated visit was refused by Zillow's bot check, so the other ZIP codes were not opened
  one by one. The bot check was not bypassed.

**Checked:** numbers above in DuckDB and on the pages; no console errors; no banned words outside About.

## 38. A compact "How to use this page" box

- **Look:** it uses the filter bar's ice blue (#E6F2F7) with a thin #BFD8E3 border and a navy left
  edge, so it reads as its own box rather than part of the filter bar.
- **Spacing:** less padding (10 px), a smaller gap under the heading, and steps packed side by side
  instead of spread across the full width. Complaint and Violation sit on one row just under the steps.
- **Size:** text size is unchanged (16 px steps). The main page box went from 175 px to 118 px tall,
  the Explore boxes are 83 px, and steps fit on one line at 1440 and 1024 px. Under 900 px the steps
  stack and wrap.

## 39. Map shading in five clear steps (crime and rent)

The smooth 0–310 crime ramp made most areas look like the same purple, because a few busy downtown
areas set the top of the scale. Every crime map (main page and Crime page, violent and property) and
both rent maps (main page and Rentals) now use five clear steps instead.

- **Groups:** the same five equal groups as the ratings (Much lower / Lower / About average / Higher /
  Much higher than most of Seattle), by rank. For crime the groups are the 51 land police areas,
  ranked by crimes a year. For rent they are the ZIP codes with a precise rent (approximate ones stay
  gray).
- **Colors:** five shades per family, from very light to deep, each step clearly darker than the last
  (also readable by lightness alone, for colorblind readers).
  - Crime (plum): #F4ECF5, #DFC2E1, #C08FC5, #9A5BA1, #6B2E73.
  - Rent (blue): #E3F1F7, #B5D6E6, #7FB2CD, #4A86A8, #1F4E6E.
- **Opacity:** stronger, so the steps stand apart while streets and labels still show through. Main
  map crime went from 35% to 58%; Crime page 75%; rent 75%. The green violation dots keep their white
  outline and stand out on the darkest plum.
- **Legend:** five labeled boxes with the group and its range instead of a gradient bar.
  - Violent crime: "Much lower: under 60 a year", 60–85, 86–101, 102–141, "Much higher: 156+ a year".
  - Property crime: under 484 … 977+ a year.
  - Rent: under $1,821 … $2,252+ a month.
- **Checked** in DuckDB: violent crime groups of 11/10/10/10/10 areas with ranges 37–59, 60–85,
  86–101, 102–141 and 156–308, the same as the legend.
- **A light area downtown is correct.** Central Business District & Denny Triangle is small, with
  60–85 violent crimes a year, so it is "Lower" per area. The panel's per-resident rating for 98101
  stays "Much higher" (#28, #30).

## 40. "Max rent": where could I rent?

A "Max rent" menu in the filter bar of the main, Housing, Crime and Rentals pages: Any, $1,500, $1,750,
$2,000, $2,250, $2,500. "Clear filters" resets it.

- **How it works:** rent is known per ZIP code (Census ACS), so a budget picks the ZIP codes whose
  typical rent is at or below it. The page's queries then follow those ZIPs through the same `$ZIP`
  filter the ZIP menu uses (`filters.oneOf("98102", "98104", …)`). So the cards, lists, the property
  list and crime around those ZIPs all follow the budget. Code: `shared/budget.jsx`; queries
  `budget_rents` and `budget_shapes` in each page's .malloy.
- **A ZIP picked in the ZIP menu wins:** its numbers show even if its rent is above the budget.
- **Approximate rents** (margin over 10%) are included and counted: "16 ZIP codes have typical rent
  at or under $2,000 (3 approximate)." This line replaces the slim "Your selection" line when no ZIP
  is picked.
- **Maps:** ZIP codes above the budget get a pale veil (white at 62%) on the main map and the Explore
  maps.
- **Memoized:** the filters object is built once per change. A new object on every render restarted
  every query and redrew the maps without end.
- **Checked** in DuckDB: at $2,000, 16 ZIP codes (3 approximate: 98134, 98136, 98178), 12,691 rental
  properties and about 102,000 homes, as on the page.

## 41. Title-case page names

The tabs in the top bar and the browser tab titles use title case and match: "Where to Rent",
"Housing Problems", "Crime", "Rentals", and "Property Record" for the property page (browser titles
"Where to Rent · Seattle Rent Check" and so on). Headings and sentences on the pages keep sentence case.

## 42. The crime trend lives on the Crime page

The main page no longer has "Is crime going up?". Its two monthly line charts (violent and property
crimes each month, last 3 years) moved to the Crime page's "Is crime going up?" section, above the
season grid ("By season and type"). Both follow the ZIP filter. The section's sentence gives property
crime's change from last year; violent crime's change is already on the "Violent crime vs. last year"
card, so it isn't repeated. The main page's `crime_by_month` query is gone; the Crime page uses its
own `crime_trend`.

## 43. Page order: overview, then the map, then details

**Property page**, top to bottom:
1. The summary box (what the city found here).
2. Four key cards: Violations, Complaints, Typical rent in the ZIP (moved out of the header), and
   Crime nearby (violent crimes a year, with property crimes as a second line; this was two cards).
3. "What's nearby": schools and grocery stores in the ZIP (#44, #45) and the Zillow link.
4. The violations table.
5. The complaints table.
6. City rental records. The title stays "City rental records" because "registration" is on the
   banned-word list.
7. About this record.

**Explore pages**: each now goes cards, then the main map, then details.
- **Housing:** the ZIP map moved up from last to second, ahead of the trend and the problem types.
- **Crime:** the area map moved up from third to second, ahead of the trend and the crime types.
- **Rentals:** the ZIP map moved up from third to second, ahead of the property-size chart and the
  violations by size.
- **Steps:** the 3 steps follow the new order ("Check the cards and map." / "Then see the trend
  below.").

## 44. Schools nearby

**Source:** the City of Seattle's official GIS layers (the same publisher as the police areas):
- `Public_School`: Seattle Public Schools buildings. Kept: 106 sites in use (Active or Interim).
  Left out: 11 closed, leased or admin sites.
- `Charter_School`: 4 public charter schools.
- `Private_School`: 77 private schools in the city.

King County GIS also has a `Schools` layer (637 schools county-wide), but it was last edited in 2018.
Seattle Public Schools' own `SPSSchools2024` layer covers only SPS, so the city layers won.

**What shows:**
- Counts and locations only: no names, ratings or scores. The table stores no names.
- Charter schools count as public, because in Washington they are public schools.
- A school counts for the ZIP shape it sits in (all 187 match a Seattle ZIP).
- **Your selection:** with a ZIP picked, "In 98103: 14 schools (8 public, 6 private)."
- **Property page, "What's nearby":** the same line for the property's ZIP.
- **Main map:** a new "Also show" row with a Schools button (off by default; URL `~places=schools`).
  The button holds a list, so grocery stores (#45) can join it. Dots are charcoal with a white ring:
  charcoal has no crime, housing, rent or picked meaning. Hover shows the school type, ZIP and grades.

**Check:** 98103 has 14 schools in DuckDB (8 public, 6 private), the same as the page. The map has
187 school dots.

## 45. Grocery stores nearby

**Source:** King County's food establishment permits (Public Health – Seattle & King County).
- The inspection table on data.kingcounty.gov (f29f-zza5) now answers "You must be logged in".
- So the open King County GIS copy is used: "Food Facilities" (10,270 permits county-wide, edited fall 2026).
- It has the county's own permit type. "Grocery Store-no seating" is the grocery type, so no guessing from names.
- King County GIS also has `groceries_OSM` (OpenStreetMap, 368 points), last edited in 2018, so not used.

**Steps:**
1. 335 grocery permits with a Seattle mailing address.
2. One store per location: 315 (some stores hold two permits).
3. Only stores inside the city limits: 283. The Seattle mailing area reaches into White Center, Tukwila and Burien.

**What shows** (locations only, no names or addresses):
- **Your selection:** "In 98103: 14 schools (8 public, 6 private) and 12 grocery stores."
- **Property page, "What's nearby":** "Grocery stores in 98103: 12. Stores with a grocery food permit; may include small markets."
- **Main map, "Also show":** a Grocery stores button (off by default; `~places=groceries`, or both
  `schools,groceries`). Dots are brown with a white ring: brown, not amber, because amber means picked.
- **About** (main page and property page): it may include small markets and convenience stores. It
  misses a supermarket whose permit is filed under a café or deli type.

**Check:** 98103 has 12 grocery stores in DuckDB, the same as the page. The map has 283 grocery dots.
With Max rent $2,000, the map still dims the 14 over-budget ZIP codes under the dots.

## 46. Supermarkets: distance from OpenStreetMap, not county grocery counts (replaces #45)

**Coverage check (2026-12-10).** Well-known chains, stores inside the city:

| Chain | OpenStreetMap | County "Grocery Store" permits | Other county permit types at the same chain |
|---|---|---|---|
| Safeway | 16 | 11 | Seating 0-12, Meat/Sea Food |
| QFC | 13 | 7 | Seating 0-12, Meat/Sea Food, Bakery |
| PCC | 10 | 3 | Meat/Sea Food, Seating 0-12 |
| Whole Foods | 4 | 3 | Seating 0-12, Meat/Sea Food |
| Trader Joe's | 6 | 6 | – |
| Metropolitan Market | 5 | 4 | Seating 0-12, Meat/Sea Food |
| Grocery Outlet | 3 | 3 | – |
| H Mart | 3 | 1 | Seating 13-50 |
| Fred Meyer | 2 | 3 | Meat/Sea Food, Seating 0-12 |
| Uwajimaya, Central Co-op, Ballard Market | 1 each | 1 each | Meat/Sea Food, Seating 0-12 |
| Red Apple | 2 | 1 | Seating 0-12 |
| Target | 0 (tagged as a department store) | 5 | Seating |

- **County permits:** the grocery type missed about a third of big chain stores (PCC 3 of 10, QFC 7 of 13).
  Big stores often hold their permit under a deli, seating or meat type instead. Finding them among the
  other types would mean guessing from business names, mixed in with restaurants and delis.
- **OpenStreetMap:** 103 supermarkets inside the city, with chain counts that match the real store lists.
  It misses one Fred Meyer, and Target (tagged as a department store). It also counts some small
  independent markets tagged as supermarkets.
- **Decision:** use OpenStreetMap. Attribution "© OpenStreetMap contributors" is in About this data.

**What changed:**
- Removed the grocery dots, the map's "Grocery stores" button, the grocery counts, `groceries.parquet`
  and its model source. An old link with `~places=groceries` just shows schools.
- The distance is worked out in the data build (`build_data.py`), not in the page:
  - Each property's straight-line distance to the nearest store. Stores just outside the city count, so
    a property near the city limits isn't penalized.
  - Each ZIP's middle value across its rental properties.
- **Property page, What's nearby:** "Nearest supermarket: 0.7 miles." (one decimal).
- **Your selection (ZIP):** "Typical distance to a supermarket: 0.3 miles." Shown only for ZIP codes with
  10 or more rental properties: a "typical" value from 1 to 7 properties says little.
- **About this data, every page:** the distance is a straight-line distance (said once there), so the
  walk or drive is longer.
- Schools are unchanged (#44).

**Check:**
- Property values: half of all properties are within 0.37 miles of a store, and the farthest is 1.56 miles.
- ZIP values run from 0.15 miles (98121) to 0.87 miles (98106).
- 3401 Wallingford Ave N: 0.66 in DuckDB, shown as 0.7. 98103: 0.34, shown as 0.3. 98164 hides the line.

## 47. Selection panel in three columns; filters on one row

**Your selection, with a ZIP picked** (the same component on every page):
- **Left:** the ZIP and its neighborhoods.
- **Middle:** the three ratings, with the workers-and-visitors note under them where it applies.
  Under that, the Zillow link as a button ("See rentals in 98101 on Zillow ↗"), 15 px bold, as wide
  as the three ratings together.
- **Right:** "Nearby", styled like the ratings (small uppercase label, bold value):
  "SCHOOLS: 14 (8 public, 6 private)" and "NEAREST SUPERMARKET: 0.3 miles typical".
  The supermarket line still needs 10 or more rental properties (#46).
- **Height:** about 110 px (98103), or 138 px with the note (98101). Before, the Zillow link and the
  nearby lines stacked under the ZIP name.
- **Narrow screens (900 px and under):** stacks as ZIP, ratings, Zillow button, Nearby (Nearby's two
  facts side by side).
- **A police area clicked:** the area's boxes take the middle column, with no Zillow button or Nearby.

**Filter bar:**
- **Laptop width (1280 px):** everything fits on one row, Clear filters included. Changes:
  - ZIP menu 112 px wide (was 150), Max rent 96 px (was 110).
  - Address search 210 px, and it can shrink (was 250).
  - Button padding 11 px (was 14), gaps 12 px (was 14), Clear filters 14 px text.
- **901–1120 px (about 1024):** the "Filter this page" label is hidden (each control keeps its own
  label), with a narrower search and slimmer buttons. Still one row at 1024.
- **900 px and under:** the bar wraps as before.

**Checked:**
- The main page at 1280 and 1024 px with 98101 and 98103, and the Crime page at 1024 and 600 px.
- No console errors.

## 48. More charts on the Explore pages; Rentals' size sections side by side

All calculations are in the Malloy model. Each chart has a question heading, a one-sentence answer
and hover details. The order stays: cards, the map, then details.

**Housing Problems**, two new sections after "What problems are most common?":
- **"When do heat problems happen?"** A column chart of heat & hot water complaints by month of the
  year, all years together, with October–March darker.
  - Model: `heat_by_month` (count and share of the year) and `heat_season` (the October–March share).
  - Answer for Seattle: "72% … come in October–March. The most come in December."
  - DuckDB: 72.5%, and December has 193, the most of any month.
- **"Do problems differ by building size?"** A grid: problem type × Houses / Small / Large. Each cell is
  the type's share of that size's complaints and violations, so each column adds up to 100%.
  - Model: `problems_by_size_3y` / `_all`, share = count / `all(count, building_size)`.
  - It follows the ZIP and Years filters. It ignores the size filter, because it compares sizes.
  - "Other / not described" is left out.
  - Answer: elevator & access is 8% in large buildings vs. 1% in houses. Eviction, notices & rent is
    58% in houses vs. 45%. DuckDB: 8.3 / 0.6 and 57.6 / 44.6.
- A dot plot was already on the page, so these use a column chart and a grid.

**Crime**, a new section after "What kinds of crime are reported?":
- **"Which crimes went up or down?"** Horizontal bars going right (up, dark plum) or left (down, light
  plum) from zero.
- Data: the last 12 complete months vs. the 12 before, by type.
  - `crime_types` gains `offenses_last_12` and `offenses_prev_12` in the build.
  - `change_share` is a model measure.
- Shows the 12 most common types with at least 30 crimes in the earlier year, because small counts
  swing too much.
- Seattle: car theft −20% (4,734 vs. 5,908) fell the most. Theft from cars +4% rose the most.
- Labels for drops sit just right of zero, so they never cover the type names.

**Rentals:**
- "What kinds of rental properties are there?" and "How many properties had a violation?" now share a
  row (half width each). They stack at 900 px and under.
- **"Do pricier areas have fewer problems?"** A scatter with one dot per ZIP (500+ rental homes):
  typical rent vs. violations per 1,000 homes.
  - ZIPs are labeled, approximate-rent ZIPs are hollow, and the picked ZIP is amber.
  - Model: `rent_vs_violations` (rent joined to rentals by ZIP, the rates) and `rent_violation_link`
    (the correlation, from averages).
  - The answer puts the correlation in words: under 0.1 "no clear pattern", under 0.3 "weak", under
    0.5 "moderate", else "clear". It always adds "Areas differ in many ways, so rent alone doesn't
    explain it": no cause and effect.
  - Seattle, last 3 years: 23 ZIPs. DuckDB `corr` = −0.21, so "a weak pattern … fewer".

## 49. "About this data" is collapsed by default

Every page (and the property page's "About this record") now uses one shared `AboutBox`
(shared/ui.jsx).
- **Closed, it shows:** the heading, a two-sentence summary and a "Show all details" button. The
  summary says the data is official City of Seattle, King County and Census data (supermarkets:
  OpenStreetMap). It says complaints are reports the city hasn't checked while violations were found
  by an inspector, and that crime is counted by police area.
- **Open, it shows** the full list in a grid of short groups, and the button reads "Hide details".
  - Main pages: Properties & housing problems, Rent, Crime & ratings, Map & nearby, Sources. Each page
    has only the groups it needs.
  - The chart explanations sit in "Charts" on Housing and Crime.
- **No bullet was dropped.** The patch fails if one is left out. Bullets were added for the four new
  charts.
- **It opens by itself** for any link to `#about`, or a page opened at `#about`, and scrolls into
  view below the sticky bars.
- **"How is this rated?"** A new link under the ZIP in "Your selection", shown when a ZIP is picked.
  It points there.

## 50. Size group names, a simpler Rentals chart, no ranked list on the main map, new tab order

- **Size group names.** The groups are now "Houses (1 home)", "Small apartment buildings (2–19
  homes)" and "Large apartment buildings (20+ homes)".
  - The names come from the model's `building_size` pick, so charts, text and the `$SIZE` filter
    values all change together.
  - The filter buttons stay short: Houses / Small apartments / Large apartments.
  - Sentences say "large apartment buildings" (e.g. "Mostly large apartment buildings here").
  - Old links with the old names in `$SIZE` no longer match a group.
  - Long names wrap onto two lines, with "(2–19 homes)" below, in the Housing size grid and in the
    Rentals violation chart.
- **The filter bar stays on one row.** The longer buttons needed more room:
  - From 1121 to 1340 px the bar's "Filter this page" title is hidden.
  - From 901 to 1120 px the inputs and buttons are a little tighter.
  - Checked at 1280 and 1024.
- **Main page map.**
  - The ranked list beside it is gone ("Most violent crime", "Most violations", "Highest typical
    rent"). The legends and controls stay.
  - The map takes the freed width: about 830 px at 1280 (was 640), with the controls in a column of
    250–300 px.
  - Clicking an area or ZIP still sets "Your selection".
  - The Crime page keeps its ranked list.
- **Rentals.** "What kinds of rental properties are there?" (properties vs. homes, side by side) is
  replaced by "Where do Seattle's renters live?":
  - One bar split into the three groups' shares of rental homes, each part labeled with its name and
    %. There is no legend and no note.
  - Answer: "72% live in large apartment buildings."
  - The shares (8% / 20% / 72%) are the same homes shares the old chart showed.
  - It stays side by side with "How many properties had a violation?".
- **Tab order:** Where to Rent, Rentals, Housing Problems, Crime. The "How to use" links point within
  each page, and no other links lead to a "next page", so they didn't change.
- **Fix:** the size buttons now show which size is picked. The filter value has escaped spaces and
  brackets ("Large\ apartment\ buildings\ \(20+…"), so the name match failed. Backslashes are
  removed before matching, in the bar and in `selectedSize`.
- **"Where do Seattle's renters live?" ignores the size filter**, like the Housing size grid, because
  it compares the three sizes.
  - It runs `rentals_by_size` a second time with `$SIZE` left out. ZIP, Max rent and Years still
    apply.
  - With a size picked, a note under it says "Shows all sizes."

## 51. One semantic model: rules live in Malloy, pages only display

An audit found rules in three places: the data build (Python), the model, and the pages (JavaScript).
The same rule was sometimes written twice (the workers-and-visitors rule was in Python and again in
the selection panel, with a slightly different Seattle rate). Now each rule is written once, in the
model, and the pages read its fields.

- **Moved from Python into the model** (`rent_here.malloy`):
  - `zip_beats`: the 5% rule, from rentals. It was `zip_beats.parquet`.
  - `area_crime` (new): crime a year per police area, residents, crime per 1,000 residents, the
    workers-and-visitors flag, the map groups and the Seattle averages.
  - `zip_crime`: crime around each ZIP and the two crime ratings. It was `zip_crime.parquet`; the
    build no longer writes either file.
- **Moved from the pages into the model:**
  - Ratings (0–4, five equal groups of ZIP codes with 500+ rental homes): `zip_crime.violent_rating`,
    `property_rating`, `zip_housing_ratings.violation_rating`. Same rule as before: a value's group is
    min(4, floor(5 × values below it ÷ count)), written with `rank()`.
  - Map color groups: `area_crime.violent_group` / `property_group`, `rents.rent_group`. The pages
    only find each group's lowest and highest value for the legend.
  - Approximate rent (margin over 10% of the rent): `rents.rent_is_approximate`. The Max rent filter's
    "(N approximate)" count and every rent label use it.
  - The large-buildings note: the `size_mix` query ('large', 'small' or '').
  - Problem types: shares, ranks in the ZIP and in Seattle, the 10-record minimum and the share
    compared with Seattle's (`zip_problem_types_3y` / `_all`, in `givens.malloy` because they follow
    the Building size filter). Ties in a ZIP's list are now broken by name (before: by row order); this
    changed the order of two equal-count types in 10 lists, not any number. The Housing page's "What problems are most common?" chart also breaks
    ties by name now; before, equal-count types could come in any order (seen for 98103 and 98118).
  - Rates per 1,000 homes and the homes-per-property figure: measures on `rentals`
    (`violations_per_1000_homes` etc. replace the per-10-units measures, which no page used).
  - Seattle averages: `avg_violent_per_area`, `avg_property_per_area` on `area_crime`.
- **Stays in the build**, described in the model: point-in-area and ZIP placement, area names,
  population per area, neighborhoods, rental ↔ record matching, problem-type keyword guesses, plain
  crime names, supermarket distance (straight-line) and school ZIPs.
- **Access and descriptions.** Every dataset is a source: rentals, housing_records, crime,
  crime_types, beats (police areas, with population), zips (with neighborhoods and supermarket
  distance), rents, schools, build_info, plus the derived sources above. `index.malloy` exports all of
  them (it exported 5). Raw columns stay internal (the build's per-rental counts are now internal too).
  Every public field has a `#"` description. `#(agent)` rules say: rent is per ZIP, not per property,
  and is for all renters; ratings compare ZIP codes, not properties, and are never combined; school
  counts and supermarket distance don't measure quality; distance is straight-line; crime per resident
  runs high where few people live.
- **One data fix:** the city's export lists one record (1046769-VI) twice, its address in two cases.
  The build keeps one row (45,262 records), so that property's page shows one record fewer.
- **Checked in the browser:** the old and new sites side by side, 53 page states (no filter, six
  ZIP codes including approximate-rent ones, since 2003, a picked area and a picked ZIP, the rent maps,
  Max rent, complaints) and 4 property pages. The text is identical except the tie order above. No
  page shows a load error, and no banned word appears outside "About this data".
- **Checked:** all 99 page queries were run before and after against the same data: every value is
  the same. Exceptions: the duplicate record, a last-digit rounding difference in the rent–violations
  correlation, and the unused `precinct` column dropped from the area map query. The new ratings,
  groups, flags, `size_mix` and problem lists were compared with the old JavaScript rules for every ZIP
  and area: no differences. The Seattle crime-per-resident figure in the area panel is now the model's
  56.8 (before 56.6, from a slightly different population total); it shows as 57 either way, and the
  same nine areas get the workers-and-visitors note.
- **Not changed:** the Housing ZIP map still ignores the Building size filter, as before (its query
  is run without the filters). The Explore pages' answer sentences ("biggest gap", "peak month",
  "rose most") still pick from model rows on the page.

## 52. The Housing ZIP map follows the Building size filter

#51 noted that the Housing page's ZIP map ignored the Building size filter: its queries ran without
the filters. Now it follows it, like everything else. Only charts that compare the sizes (the Housing
size grid, "Where do Seattle's renters live?") ignore it.

- `zips_ranked` and `housing_city_rates` now get the page's filters, so the map, its ranked list, the
  hover cards and the "Seattle: X per 1,000 homes" line all use the picked size.
- With a size picked, the answer line, the legend title, the gray key and the hover say so, e.g.
  "violations per 1,000 homes in houses", "Too few rental homes in houses".
- The 500-home rule now counts homes of the picked size. ZIP codes that can be shown: 20 for houses,
  19 for small apartment buildings, 23 for large ones (23 with no size picked).
- Checked: with Houses picked, the top five (98105 13.8, 98133 11.5, 98103 8.3, 98106 8.0, 98199 7.6
  per 1,000 homes) and Seattle (5.9) match DuckDB. With no size picked, the map is unchanged.
- Scratch files: none were committed. The tracked scripts are the build, the site bundler and the
  early analysis scripts cited in FEASIBILITY.md.

## 53. No unit numbers in addresses; history rewritten before going public

**Why.** Before making the repository public, a scan of the whole history found addresses with an
apartment unit: 11 rental registrations ("… Unit 406 …", "… Apt B …") and one complaint ("Unit 3
(basement)"). Seattle also writes units as a letter after the house number ("1002 A N 105TH ST"),
thousands of times. The city publishes these, but a complaint or violation listed under one unit
points to one household: the same reason tenant-written descriptions are left out. The site compares
buildings, so it never needs the unit.

- **Build.** The address shown for a rental or a housing record is now the building's normalized
  address (`scripts/address.py`): unit numbers ("#12", "UNIT 3", "APT B", "STE 2"), unit letters and
  "1/2" after the house number, and notes in brackets are removed. Units merge into their building on
  property pages, as they already did for matching and grouping (`building_id`).
- **Two normalizer fixes:** notes in brackets ("(#505)") left "( )" in the key, so one address didn't
  match its records (4 links added); and "M L KING JR WAY" lost its "M" as if it were a unit letter
  (92 registrations now show the right street). No link between a rental and a record was lost;
  buildings went from 25,609 to 25,608.
- **Example addresses** in `scripts/address.py` and FEASIBILITY.md are now made up.
- **History.** Every commit was rewritten (`git filter-branch`) so that no earlier data file or text
  file contains a unit number, then force-pushed. A rescan of all 46 data-file versions and every text
  file found no unit numbers, tokens, keys, passwords, .env files, or emails other than the GitHub
  no-reply address.
- **Commit IDs changed.** Every commit got a new ID on 2026-12-13. No document cites a commit ID; any
  ID written down elsewhere before that date (for example 05fc580 or a914836) no longer exists.
  Use the commit message or date to find the new one (`git log --grep`).

## 54. Public site on GitHub Pages, refreshed daily by a GitHub Action

- **Publishing.** The repository is public. `scripts/bundle_site.py --data-url
  https://raw.githubusercontent.com/dnielen-oss/seattle-rent-check/main/data --out docs` builds the
  site into `docs/`, which GitHub Pages serves (branch main, folder /docs, `.nojekyll`). The pages read
  the Parquet files from the repository (raw.githubusercontent.com allows cross-site reads and byte
  ranges; it caches for 5 minutes), so there is one copy of the data and a data commit updates the site.
  Live: https://dnielen-oss.github.io/seattle-rent-check/.
- **Refresh.** `.github/workflows/refresh.yml`: daily at 11:17 UTC (3:17 AM in Seattle, a quiet hour
  for both the city's servers and GitHub's schedule), plus a manual "Run workflow" button.
  Violations, rentals and crime download every run; the slow-moving sources (Census rent and
  population, schools, ZIP and police area shapes, neighborhood names, OSM supermarkets) download on
  the first run of each month or when "refresh_all" is ticked, and are kept in the Actions cache in
  between. The run rebuilds the data and the site, runs `malloyyo lint`, and commits only if something
  changed.
- **Safety checks** (`scripts/check_data.py`), before anything is committed:
  1. `raw`: each download exists, isn't empty, and has the columns the build uses;
  2. `built`: each `data/*.parquet` still has every column it had in the last commit and at least 80%
     of its rows. 80% leaves room for normal changes (registrations expire; crime is a rolling 36
     months) but catches a partial download. A failed download stops the run on its own.
  A failed check stops the run with `::error::` lines naming the table and the reason; nothing is
  committed, so the live site keeps the previous data.
- **Token.** Socrata downloads send the free app token from the `SOCRATA_APP_TOKEN` repository secret
  as an environment variable (never in code or commits). The bot commits as github-actions[bot] with
  GitHub's no-reply address.
- The "Updated" date in "About this data" is `build_info.built_on`, set by each build.

## 55. The refresh runs without a Socrata app token

**Decision.** The daily refresh downloads Seattle Open Data without an app token, by choice. No secret
is set up, and the run log no longer warns about it (it prints one info line instead).

**Why it is safe.**
- The data is public. Socrata's token only raises the request limit for one caller; it gives no access
  to anything else, so not having one hides nothing and changes no number.
- The load is small: one run a day, three datasets, about a dozen pages of 50,000 rows. Unauthenticated
  callers are limited per IP address over a rolling window, and this stays far below it.
- If a request is throttled anyway (HTTP 429), or the server or connection fails (5xx, timeout,
  dropped connection), `scripts/socrata.py` waits and tries again: 15, 30, 60, 120 and 180 seconds
  (or the server's Retry-After, if longer), about 6 minutes in all. Each retry is printed in the log.
- If it still fails, the download stops with an error, the run stops before committing, and the live
  site keeps the previous data (the safety checks in #54). A partial download can't slip through: the
  row-count check stops any table under 80% of the last commit's rows.
- Nothing to create, store or rotate: there is no secret to leak.

**Kept for later.** The code still uses `SOCRATA_APP_TOKEN` from the environment (sent as `X-App-Token`)
if one is ever added as a repository secret; the workflow passes the secret through when it exists.

## 56. Max rent names its ZIP codes; card titles say what they cover; filter bar uses the full width

From the first user test (USER_TESTING.md, Tester 1): with a Max rent set, the site said how many ZIP
codes fit the budget but not which, and the rent card still showed Seattle's rent.

- **Your selection** lists the ZIP codes within the budget as buttons with their typical rent
  ("98108 · $1,465"), cheapest first; a click selects the ZIP. With none in budget it says to try a
  higher max rent. (`shared/budget.jsx` returns the list, sorted by rent.)
- **Cards say what they cover.** Every card title ends with where it applies: "in 98103", "in these 3
  ZIP codes" (Max rent set, no ZIP picked) or "in Seattle"; crime cards say "around …". The rent card
  under a budget shows the range of the ZIP codes' typical rents ("$1,457 – $1,556") with Seattle's as
  the comparison. Main page: the map line and the property list say they cover the budget's ZIP codes.
  Rentals, Housing Problems and Crime: the ranked lists next to the maps keep only the budget's ZIP
  codes (Crime: the areas around them); the Rentals map line names the biggest budget ZIP.
- **ZIP menu follows the budget.** While a Max rent is set, the menu is our own list from
  `budget_rents`: "All within budget", the ZIP codes at or under it (cheapest first, with rent), then
  the rest under "Over budget", grayed out. Those stay selectable: a picked ZIP always wins (#40).
  With no budget, malloyyo's own ZIP control is used as before.
- **How to use this page:** the three steps and the Complaint/Violation line are centered in the box;
  the title stays left.
- **Filter bar:** the controls spread over the full bar (`justify-content: space-between`), aligned
  with the page column; the ZIP menu and address search grow into spare width, and Clear filters sits
  at the right end. Flex bases are small enough that Where to Rent, Rentals and Housing Problems stay
  on one row at 1280–1440 px; those bars no longer show the "Filter this page" label (each control has
  its own label; it already hid at 1121–1340 px). Crime and the property page keep it.

## 57. No zeros while numbers load

With a Max rent in the page address, the cards showed "0" for a few seconds on load. Until the budget's
rents arrived, the pages queried with a ZIP filter that matches nothing ("00000"), and those
all-zero answers showed as real numbers.

- `shared/budget.jsx` marks the givens it makes while the rents load (`isPending`). Every query given
  them waits: `useRows` (Rentals, Housing Problems, Crime) and `useBudgetQuery` (the main page) skip
  the query (malloyyo's `skip`) and report no rows and "loading". The query runs once, with the real ZIP
  codes, when the rents arrive; until then every card shows its usual "…" placeholder. A query with
  no answer yet (no result, no error) also counts as loading: right after a skipped query is switched on,
  malloyyo renders once with no rows and loading=false before its fetch starts.
- Older flashes found by sampling the page text every 150 ms while loading (all pages, with and without
  a ZIP or a Max rent): the main page's property list said "0 properties with a complaint or violation"
  and the two Rentals size charts drew "0%" bars and "0 in 100". They now say "Loading…" until their
  rows arrive.
- A real zero still shows as 0 (e.g. "0 since 2003" on a property page): only loading is hidden.
