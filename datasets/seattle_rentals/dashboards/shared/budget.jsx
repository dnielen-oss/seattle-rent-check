// "Max rent": a budget filter. Rent is known per ZIP code (Census ACS), so a budget picks the ZIP
// codes whose typical rent is at or below it, and the page's queries follow those ZIPs through the
// $ZIP given (filters.oneOf("98103", "98115", ...)). A ZIP picked in the ZIP menu always wins.
// ZIPs with an approximate rent (wide margin) are included and counted as "approximate".
// Needs budget_rents and budget_shapes in the page's .malloy (DECISIONS.md #40).
// Everything returned is memoized: a new filters object on every render would restart every query.
import { useMemo } from "react";
import { filters, useQuery, useUrlState } from "@malloyyo/dashboard";
import { selectedZip } from "./ui.jsx";

const NONE = []; // a stable empty list

// Givens objects made while the budget's rents are still loading (the ZIP codes aren't known yet).
// Queries given one of these are skipped (isPending), so no page ever shows the zeros a query for
// "no ZIP code" would return; they run once the rents arrive, and the cards show "…" meanwhile.
const PENDING = new WeakSet();
export const isPending = (givens) => !!givens && PENDING.has(givens);

// useQuery that waits (no rows, loading) while its givens are pending. A query with no answer yet (no
// result, no error) also counts as loading: right after a skipped query is switched on, malloyyo renders
// once with no rows and loading=false before its fetch starts.
export function useBudgetQuery(req) {
  const wait = isPending(req.givens);
  const q = useQuery(wait ? { ...req, skip: true } : req);
  return wait ? { rows: NONE, loading: true } : { ...q, loading: q.loading || (!q.result && !q.error) };
}

export function useBudget(rawGivens) {
  const [maxrent] = useUrlState("maxrent", "any");
  const max = maxrent && maxrent !== "any" ? Number(maxrent) : null;
  const rentsQ = useQuery({ query: "budget_rents" });
  const shapesQ = useQuery({ query: "budget_shapes" });
  const rents = rentsQ.rows || [];
  const shapes = shapesQ.rows || [];
  const picked = selectedZip(rawGivens);

  // The ZIP codes within the budget, as a stable string key.
  const fitKey = useMemo(() => (max == null ? "" : rents.filter((r) => Number(r.median_rent) <= max).map((r) => r.zip).sort().join(",")),
    [max, rents.length, rents.map((r) => r.zip + r.median_rent).join("|")]);
  const loaded = rents.length > 0;

  const givens = useMemo(() => {
    if (max == null || picked) return rawGivens;
    // While rents load, the ZIP codes aren't known: queries wait (isPending) rather than showing all of
    // Seattle, or zeros, for a moment. A budget no ZIP code fits matches nothing ("00000").
    if (!loaded) { const g = { ...rawGivens, ZIP: filters.oneOf("00000") }; PENDING.add(g); return g; }
    const zips = fitKey ? fitKey.split(",") : ["00000"];
    return { ...rawGivens, ZIP: filters.oneOf(...zips) };
  }, [rawGivens, max, picked, fitKey, loaded]);

  return useMemo(() => {
    const inBudget = new Set(fitKey ? fitKey.split(",") : []);
    const fits = rents.filter((r) => inBudget.has(r.zip));
    const approx = fits.filter((r) => r.rent_is_approximate).length;
    const outShapes = max == null ? NONE : shapes.filter((s) => !inBudget.has(s.zip)).map((s) => ({ id: s.zip, shape: s.shape_geojson }));
    const line = max == null ? null
      : loaded ? `${fits.length} ZIP code${fits.length === 1 ? " has" : "s have"} typical rent at or under $${max.toLocaleString("en-US")}${approx ? ` (${approx} approximate)` : ""}.` : "…";
    // The ZIP codes within the budget, cheapest first: the panel's buttons and the ZIP menu.
    const zips = fits.map((r) => ({ zip: r.zip, rent: Number(r.median_rent), approx: !!r.rent_is_approximate }))
      .sort((a, b) => a.rent - b.rent || a.zip.localeCompare(b.zip));
    // What the page covers while a budget is set and no ZIP is picked: "these 3 ZIP codes" (one ZIP:
    // its number). Card titles and answers say this instead of "Seattle".
    const scope = max == null || picked ? null : !loaded ? "these ZIP codes"
      : zips.length === 1 ? zips[0].zip : `these ${zips.length} ZIP codes`;
    const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
    const lo = zips.length ? zips[0].rent : null, hi = zips.length ? zips[zips.length - 1].rent : null;
    const rentRange = lo == null ? "–" : lo === hi ? money(lo) : `${money(lo)} – ${money(hi)}`;
    // "in 98103" / "in these 3 ZIP codes" / "in Seattle"
    const where = (zip) => (zip ? `in ${zip}` : scope ? `in ${scope}` : "in Seattle");
    return { max, givens, inBudget, outShapes, line, count: fits.length, none: NONE, zips, scope, rentRange, where, rents, pending: isPending(givens) };
  }, [max, givens, fitKey, loaded, shapes.length, picked, rents.length]);
}
