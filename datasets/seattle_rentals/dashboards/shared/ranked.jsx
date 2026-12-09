// Ranked lists next to maps ("Most violent crime", "Most violations", "Highest typical rent"…),
// the same on every page:
//   - hovering an item highlights its area or ZIP on the map (navy outline);
//   - clicking it picks it: amber outline, the map zooms to it and shows its details;
//   - a picked ZIP code gets a "Filter page to this ZIP" link (police areas don't);
//   - clicking it again, or "Clear filters", goes back to all of Seattle.
// The picked id lives in the page address as "pick", so Clear filters (shared/ui.jsx) can reset it.
import React from "react";
import { useGiven, useUrlState } from "@malloyyo/dashboard";

export const usePick = () => useUrlState("pick", "");

// items: [{ id, title, sub }]. isZip: items are ZIP codes (adds the filter link).
export function RankedList({ items, pick, setPick, setFocus, isZip = false, label }) {
  const zipG = useGiven("ZIP");
  return (
    <ol className="rh-ranked" aria-label={label}>
      {items.map((it) => {
        const on = pick === it.id;
        return (
          <li key={it.id} className={on ? "on" : ""}
              onMouseEnter={() => setFocus(it.id)} onMouseLeave={() => setFocus(null)}>
            <button type="button" aria-pressed={on} onClick={() => setPick(on ? "" : it.id)}
                    onFocus={() => setFocus(it.id)} onBlur={() => setFocus(null)}>
              <span className="rh-ranked-t">{it.title}</span>
              {it.sub ? <span className="rh-ranked-s">{it.sub}</span> : null}
            </button>
            {on && isZip ? (
              <button type="button" className="rh-ranked-link"
                      onClick={() => { setPick(""); zipG.set(it.id); }}>Filter page to this ZIP →</button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

// Box around a GeoJSON geometry (text or object): { lat0, lat1, lon0, lon1 }.
export function boundsOf(shape) {
  const g = typeof shape === "string" ? JSON.parse(shape) : shape;
  let lat0 = 90, lat1 = -90, lon0 = 180, lon1 = -180;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      lon0 = Math.min(lon0, c[0]); lon1 = Math.max(lon1, c[0]); lat0 = Math.min(lat0, c[1]); lat1 = Math.max(lat1, c[1]);
    } else c.forEach(walk);
  };
  walk(g.coordinates);
  return { lat0, lat1, lon0, lon1 };
}
