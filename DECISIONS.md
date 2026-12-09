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
