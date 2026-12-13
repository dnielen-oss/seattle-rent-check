// "Your selection": one panel, pinned under the filter bar on every page, that always shows the facts
// for what is selected. What it shows, first match wins:
//   1. an item clicked on a map or in a map's list (the page address's "pick": a ZIP or a police area);
//   2. the ZIP filter (or, on the building page, the building's ZIP);
//   3. Seattle, with a prompt to pick a ZIP.
// One job: what you picked and how it rates. For a ZIP: its main neighborhoods, the three ratings
// (violent crime, property crime, violations; never combined) and the workers-and-visitors note. No
// rent or problem types here: the cards show those (DECISIONS.md #36). Queries: panel_* in each page's .malloy (DECISIONS.md #33).
import React, { useState } from "react";
import { useQuery } from "@malloyyo/dashboard";
import { C, fmt, plural, selectedZip, rounded, average, milesText } from "./ui.jsx";
import { usePick } from "./ranked.jsx";

export const MIN_HOMES = 500; // ZIPs with fewer rental homes get "Not enough data"
export const STEPS = ["Much lower", "Lower", "About average", "Higher", "Much higher"];
const STEP_SHORT = ["Much lower", "Lower", "Average", "Higher", "Much higher"];
// Which of five equal groups a value falls in among the ZIPs (0 = much lower ... 4 = much higher).
export function fifth(values, mine) {
  const below = values.filter((v) => v < mine).length;
  return Math.min(4, Math.floor((5 * below) / values.length));
}
export const isZipId = (id) => /^\d{5}$/.test(String(id || ""));
// Zillow's rental search for one ZIP code ("_rb" = search by place), e.g. /homes/for_rent/98103_rb/.
// "14 schools (9 public, 5 private)" for a ZIP code, from the nearby_schools query.
export function schoolsLine(rowsOf, zip) {
  const r = (rowsOf || []).find((x) => x.zip === zip);
  if (!r || !Number(r.school_count)) return "No schools on the city's lists";
  const pub = Number(r.public_count), pri = Number(r.private_count);
  return `${plural(r.school_count, "school")} (${[pub ? `${fmt(pub)} public` : "", pri ? `${fmt(pri)} private` : ""].filter(Boolean).join(", ")})`;
}
export const zillowUrl = (zip) => `https://www.zillow.com/homes/for_rent/${encodeURIComponent(zip)}_rb/`;
const rows = (q) => q.rows || [];

function Rating({ label, color, step, title, loading }) {
  return (
    <div className="rh-sel-rating" title={title}>
      <div className="rh-sel-k">{label}</div>
      <div className="rh-sel-v" style={{ color: step == null ? C.sub : color }}>{loading ? "…" : step == null ? "Not enough data" : STEP_SHORT[step]}</div>
      {loading || step == null ? null : (
        <div className="rh-scale rh-scale-sm" aria-hidden="true">
          {STEPS.map((t, i) => <span key={t} style={{ background: i === step ? color : C.border }} />)}
        </div>
      )}
    </div>
  );
}

export function SelectionPanel({ givens, fallbackZip = null, budgetLine = null }) {
  const [open, setOpen] = useState(true);
  const [pick] = usePick();
  const zipsQ = useQuery({ query: "panel_zips" });
  const crimeQ = useQuery({ query: "panel_crime" });
  const housingQ = useQuery({ query: "panel_housing", givens });
  const infoQ = useQuery({ query: "panel_info" });
  const areasQ = useQuery({ query: "panel_areas" });
  const schoolsQ = useQuery({ query: "nearby_schools" });
  const info = rows(infoQ)[0];

  const zip = isZipId(pick) ? pick : !pick ? (selectedZip(givens) || fallbackZip) : null;
  const zipRow = zip ? rows(zipsQ).find((r) => r.zip === zip) : null;
  // "Nearby" column: schools in the ZIP, and the typical distance to a supermarket (ZIPs with 10+ rental properties).
  const schoolRow = zip ? rows(schoolsQ).find((r) => r.zip === zip) : null;
  const nearSchools = !zip || !rows(schoolsQ).length ? null : !schoolRow || !Number(schoolRow.school_count) ? { n: "None listed", split: "" }
    : { n: fmt(schoolRow.school_count), split: [Number(schoolRow.public_count) ? `${fmt(schoolRow.public_count)} public` : "",
                                                Number(schoolRow.private_count) ? `${fmt(schoolRow.private_count)} private` : ""].filter(Boolean).join(", ") };
  const nearMiles = zipRow && zipRow.supermarket_miles != null && Number(zipRow.supermarket_properties) >= 10 ? milesText(zipRow.supermarket_miles) : null;
  const area = pick && !isZipId(pick) ? rows(areasQ).find((a) => a.beat === pick) : null;

  // ── header line ──
  let title, sub;
  if (area) { title = area.area_name; sub = "Police area"; }
  else if (zip) {
    const z = rows(zipsQ).find((r) => r.zip === zip);
    title = zip; sub = z && z.neighborhoods ? z.neighborhoods : "ZIP code";
  } else { title = "Seattle"; sub = "Pick a ZIP code above to compare it with Seattle."; }

  // ── ratings (ZIP) ──
  const crime = rows(crimeQ), okCrime = crime.filter((r) => Number(r.rental_homes) >= MIN_HOMES);
  const mineC = zip ? okCrime.find((r) => r.zip === zip) : null;
  const crimeStep = (k) => (mineC ? fifth(okCrime.map((r) => Number(r[`${k}_per_1000`])), Number(mineC[`${k}_per_1000`])) : null);
  const hous = rows(housingQ).filter((r) => Number(r.unit_count) >= MIN_HOMES)
    .map((r) => ({ zip: r.zip, rate: (1000 * Number(r.violation_count_3y)) / Number(r.unit_count) }));
  const mineH = zip ? hous.find((r) => r.zip === zip) : null;
  const violStep = mineH ? fifth(hous.map((r) => r.rate), mineH.rate) : null;
  const visitorNote = zip && mineC && Number(mineC.visitor_areas) > 0;

  // ── rent ──


  // ── a police area ──
  const areas = rows(areasQ);
  const areaAvg = (k) => average(areas.map((a) => a[`${k}_per_year`]));
  const cityRate = info && areas.length
    ? (1000 * areas.reduce((s, a) => s + Number(a.violent_per_year) + Number(a.property_per_year), 0)) / Number(info.seattle_population_2020) : null;
  const areaRate = area && Number(area.population) > 0 ? (1000 * (Number(area.violent_per_year) + Number(area.property_per_year))) / Number(area.population) : null;
  const areaBusy = area && Number(area.population) < 6000 && areaRate != null && cityRate != null && areaRate > 2 * cityRate;


  const ratingsLoading = crimeQ.loading || housingQ.loading || !rows(crimeQ).length || !rows(housingQ).length;
  // No ZIP and nothing clicked: one slim line. The cards below show Seattle's numbers.
  if (!zip && !area) {
    return (
      <section className="rh-sel slim" aria-label="Your selection" aria-live="polite">
        <div className="rh-sel-inner"><span className="rh-sel-k">Your selection</span>
          <span>{budgetLine ? <>{budgetLine} Pick one to see how it rates.</> : "Showing all of Seattle. Pick a ZIP code to see how it rates."}</span></div>
      </section>
    );
  }
  return (
    <section className={`rh-sel${open ? "" : " closed"}`} aria-label="Your selection" aria-live="polite">
      <div className="rh-sel-inner">
        {/* Three columns: the ZIP (or area) | its ratings and the Zillow button | what's nearby.
            On narrow screens they stack in that order. */}
        <div className="rh-sel-head">
          <div className="rh-sel-k">Your selection</div>
          <div className="rh-sel-title">{title}</div>
          <div className="rh-sel-sub">{sub}</div>
          {open && zip && !area ? <a className="rh-sel-how" href="#about">How is this rated?</a> : null}
        </div>
        {!open ? null : area ? (
          <div className="rh-sel-mid rh-sel-area">
            <div className="rh-sel-box">
              <div className="rh-sel-k">Crimes a year</div>
              <div><b style={{ color: C.violent }}>{fmt(area.violent_per_year)} violent</b> (Seattle average: {fmt(areaAvg("violent"))})</div>
              <div><b style={{ color: C.propertyText }}>{rounded(area.property_per_year)} property</b> (Seattle average: {rounded(areaAvg("property"))})</div>
            </div>
            <div className="rh-sel-box">
              <div className="rh-sel-k">Residents (2020)</div>
              <div><b>{fmt(area.population)}</b></div>
              {areaRate != null ? <div>{fmt(areaRate)} crimes a year per 1,000 residents (Seattle: {fmt(cityRate)})</div> : null}
            </div>
            {areaBusy ? <div className="rh-sel-note">Many people work in or visit this area, so crime per resident runs high.</div> : null}
          </div>
        ) : (
          <>
            <div className="rh-sel-mid">
              <div className="rh-sel-box rh-sel-ratings">
                <Rating loading={ratingsLoading} label="Violent crime" color={C.violent} step={crimeStep("violent")} title="Crimes per 1,000 residents of the areas around the ZIP, ranked against Seattle's ZIP codes with 500+ rental homes, in five equal groups." />
                <Rating loading={ratingsLoading} label="Property crime" color={C.propertyText} step={crimeStep("property")} title="Crimes per 1,000 residents of the areas around the ZIP, ranked in five equal groups." />
                <Rating loading={ratingsLoading} label="Violations" color={C.violation} step={violStep} title="Violations per 1,000 rental homes, last 3 years, ranked in five equal groups." />
                {visitorNote ? <div className="rh-sel-note">Many people work in or visit this area, so crime per resident runs high.</div> : null}
              </div>
              {/* A plain Zillow search for the ZIP: nothing is copied or stored from it. */}
              <a className="rh-zillow-btn" href={zillowUrl(zip)} target="_blank" rel="noopener noreferrer">See rentals in {zip} on Zillow ↗</a>
            </div>
            {nearSchools || nearMiles ? (
              <div className="rh-sel-near-col" aria-label="Nearby">
                {nearSchools ? (
                  <div className="rh-sel-fact">
                    <div className="rh-sel-k">Schools</div>
                    <div className="rh-sel-v">{nearSchools.n}{nearSchools.split ? <span className="rh-sel-vs"> ({nearSchools.split})</span> : null}</div>
                  </div>
                ) : null}
                {nearMiles ? (
                  <div className="rh-sel-fact">
                    <div className="rh-sel-k">Nearest supermarket</div>
                    <div className="rh-sel-v">{nearMiles} <span className="rh-sel-vs">typical</span></div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        <button type="button" className="rh-sel-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Hide" : "Show"}</button>
      </div>
    </section>
  );
}
