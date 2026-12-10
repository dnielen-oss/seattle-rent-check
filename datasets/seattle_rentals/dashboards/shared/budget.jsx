// "Max rent": a budget filter. Rent is known per ZIP code (Census ACS), so a budget picks the ZIP
// codes whose typical rent is at or below it, and the page's queries follow those ZIPs through the
// $ZIP given (filters.oneOf("98103", "98115", ...)). A ZIP picked in the ZIP menu always wins.
// ZIPs with an approximate rent (wide margin) are included and counted as "approximate".
// Needs budget_rents and budget_shapes in the page's .malloy (DECISIONS.md #40).
// Everything returned is memoized: a new filters object on every render would restart every query.
import { useMemo } from "react";
import { filters, useQuery, useUrlState } from "@malloyyo/dashboard";
import { rentIsApprox, selectedZip } from "./ui.jsx";

const NONE = []; // a stable empty list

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
    // While rents load, match nothing rather than showing all of Seattle for a moment.
    const zips = loaded && fitKey ? fitKey.split(",") : ["00000"];
    return { ...rawGivens, ZIP: filters.oneOf(...zips) };
  }, [rawGivens, max, picked, fitKey, loaded]);

  return useMemo(() => {
    const inBudget = new Set(fitKey ? fitKey.split(",") : []);
    const fits = rents.filter((r) => inBudget.has(r.zip));
    const approx = fits.filter((r) => rentIsApprox(r.median_rent, r.rent_moe)).length;
    const outShapes = max == null ? NONE : shapes.filter((s) => !inBudget.has(s.zip)).map((s) => ({ id: s.zip, shape: s.shape_geojson }));
    const line = max == null ? null
      : loaded ? `${fits.length} ZIP code${fits.length === 1 ? " has" : "s have"} typical rent at or under $${max.toLocaleString("en-US")}${approx ? ` (${approx} approximate)` : ""}.` : "…";
    return { max, givens, inBudget, outShapes, line, count: fits.length, none: NONE };
  }, [max, givens, fitKey, loaded, shapes.length]);
}
