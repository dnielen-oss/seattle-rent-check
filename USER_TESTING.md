# User testing log

Each entry is one tester's session with the live site. Use the same headings for every tester, newest
last, and list the changes made because of it, with the commit ID.

---

## Tester 1 (Dec 13, 2026), a friend who works in property management

- **Tasks:** looked up ZIP codes and rent, used the Max rent filter, explored the pages.
- **What didn't work:** after setting a Max rent, the site said how many ZIP codes were in budget but
  not which ones, and the rent card still showed Seattle's overall rent. They couldn't tell where they
  could afford to rent.
- **What worked:** found the design very user-friendly; liked that clicking a "How to use this page"
  step jumped to that part of the page.
- **Their view:** as someone in property management, they said this would be very useful for renters,
  because it shows information (like crime rates) that property managers often can't share.
- **Changes made** (commit 27e964e):
  - "Your selection" names the ZIP codes within the budget as buttons with their typical rent
    (e.g. "98108 · $1,465"), cheapest first. Clicking one selects that ZIP code.
  - The rent card follows the budget: "Typical rent in these 3 ZIP codes: $1,457 – $1,556", with
    Seattle's rent as the comparison.
  - Every card title says what it covers: a ZIP code, "these 3 ZIP codes", or Seattle (e.g.
    "Rental properties in these 3 ZIP codes").
  - The ZIP menu follows the budget: ZIP codes within it first, with their rent; the ones over it are
    grayed out and marked "Over budget" (they can still be picked).
  - Rentals, Housing Problems and Crime say the same: card titles, map lines and the ranked lists
    next to the maps cover the ZIP codes within the budget, not all of Seattle.

---

## Tester 2 (Dec 13, 2026), a friend testing the finished version

- **Tasks:** found which ZIP codes are within a $2,000 budget, compared a ZIP code's crime with the
  rest of Seattle, and checked a property for violations.
- **What didn't work:** nothing; finished all tasks without trouble and found nothing confusing.
- **What worked:** found the site very thorough, enjoyed the graphs, and would definitely use it when
  moving.
- **Their view:** suggested expanding the dashboard to more areas beyond Seattle.
- **Changes made:** none needed for the tasks; expanding to more areas is listed as a future step in
  the README ("Future ideas").

<!-- Template for the next tester: copy it above this comment and fill it in.

---

## Tester N (Mon D, YYYY), who they are

- **Tasks:**
- **What didn't work:**
- **What worked:**
- **Their view:**
- **Changes made** (commit …):
-->
