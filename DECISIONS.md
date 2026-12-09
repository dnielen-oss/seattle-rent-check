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

## 12. The building list uses plain links, not `# drill` (main page)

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
