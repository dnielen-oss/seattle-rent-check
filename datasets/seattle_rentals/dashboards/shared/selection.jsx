// "Your selection": one panel, pinned under the filter bar on every page, that always shows the facts
// for what is selected. What it shows, first match wins:
//   1. an item clicked on a map or in a map's list (the page address's "pick": a ZIP or a police area);
//   2. the ZIP filter (or, on the building page, the building's ZIP);
//   3. Seattle, with a prompt to pick a ZIP.
// For a ZIP: its main neighborhoods, the three ratings (violent crime, property crime, violations; never
// combined), typical rent vs Seattle, the top 3 housing problems, and the workers-and-visitors note.
// `show` picks the facts that fit the page. Queries: panel_* in each page's .malloy (DECISIONS.md #33).
import React, { useState } from "react";
import { useQuery } from "@malloyyo/dashboard";
import { C, fmt, fmt1, rentIsApprox, rentText, selectedZip, rounded, average } from "./ui.jsx";
import { topProblems, shareWords, MIN_RECORDS } from "./problems.jsx";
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
const rows = (q) => q.rows || [];

function Rating({ label, color, step, title }) {
  return (
    <div className="rh-sel-rating" title={title}>
      <div className="rh-sel-k">{label}</div>
      <div className="rh-sel-v" style={{ color: step == null ? C.sub : color }}>{step == null ? "Not enough data" : STEP_SHORT[step]}</div>
      {step == null ? null : (
        <div className="rh-scale rh-scale-sm" aria-hidden="true">
          {STEPS.map((t, i) => <span key={t} style={{ background: i === step ? color : "#E3E7ED" }} />)}
        </div>
      )}
    </div>
  );
}

export function SelectionPanel({ givens, show = ["ratings", "rent", "problems"], kind = "violation", recent = true, fallbackZip = null }) {
  const [open, setOpen] = useState(true);
  const [pick] = usePick();
  const zipsQ = useQuery({ query: "panel_zips" });
  const crimeQ = useQuery({ query: "panel_crime" });
  const housingQ = useQuery({ query: "panel_housing", givens });
  const probQ = useQuery({ query: recent ? "panel_problems_3y" : "panel_problems_all", givens });
  const rentsQ = useQuery({ query: "panel_rents" });
  const infoQ = useQuery({ query: "panel_info" });
  const areasQ = useQuery({ query: "panel_areas" });
  const info = rows(infoQ)[0];
  const seattleRent = info ? Number(info.seattle_median_rent) : null;

  const zip = isZipId(pick) ? pick : !pick ? (selectedZip(givens) || fallbackZip) : null;
  const area = pick && !isZipId(pick) ? rows(areasQ).find((a) => a.beat === pick) : null;
  const kWord = kind === "complaint" ? "complaint" : "violation";
  const when = recent ? "last 3 years" : "since 2003";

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
  const rz = zip ? rows(rentsQ).find((r) => r.zip === zip) : null;

  // ── top 3 problems: the ZIP's, or Seattle's when no ZIP ──
  const prob = rows(probQ);
  const ALL = "Seattle";
  const probRows = zip ? prob : prob.map((r) => ({ ...r, zip: ALL }));
  const tp = prob.length ? topProblems(probRows, zip || ALL, kind, 3) : null;

  // ── a police area ──
  const areas = rows(areasQ);
  const areaAvg = (k) => average(areas.map((a) => a[`${k}_per_year`]));
  const cityRate = info && areas.length
    ? (1000 * areas.reduce((s, a) => s + Number(a.violent_per_year) + Number(a.property_per_year), 0)) / Number(info.seattle_population_2020) : null;
  const areaRate = area && Number(area.population) > 0 ? (1000 * (Number(area.violent_per_year) + Number(area.property_per_year))) / Number(area.population) : null;
  const areaBusy = area && Number(area.population) < 6000 && areaRate != null && cityRate != null && areaRate > 2 * cityRate;

  const loading = zipsQ.loading || crimeQ.loading || housingQ.loading || probQ.loading;
  const has = (k) => show.includes(k);

  return (
    <section className={`rh-sel${open ? "" : " closed"}`} aria-label="Your selection" aria-live="polite">
      <div className="rh-sel-inner">
        <div className="rh-sel-head">
          <div className="rh-sel-k">Your selection</div>
          <div className="rh-sel-title">{title}</div>
          <div className="rh-sel-sub">{sub}</div>
        </div>
        {!open ? null : area ? (
          <>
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
          </>
        ) : (
          <>
            {has("ratings") ? (
              <div className="rh-sel-box rh-sel-ratings">
                {zip ? (
                  <>
                    <Rating label="Violent crime" color={C.violent} step={crimeStep("violent")} title="Crimes per 1,000 residents of the areas around the ZIP, ranked against Seattle's ZIP codes with 500+ rental homes, in five equal groups." />
                    <Rating label="Property crime" color={C.propertyText} step={crimeStep("property")} title="Crimes per 1,000 residents of the areas around the ZIP, ranked in five equal groups." />
                    <Rating label="Violations" color={C.violation} step={violStep} title="Violations per 1,000 rental homes, last 3 years, ranked in five equal groups." />
                  </>
                ) : <div className="rh-sel-prompt">Ratings appear when you pick a ZIP code: violent crime, property crime and violations, each compared with most of Seattle.</div>}
                {visitorNote ? <div className="rh-sel-note">Many people work in or visit this area, so crime per resident runs high.</div> : null}
              </div>
            ) : null}
            {has("rent") ? (
              <div className="rh-sel-box">
                <div className="rh-sel-k">Typical rent</div>
                {zip ? (rz
                  ? <><div><b style={{ color: C.navy, fontSize: 18 }}>{rentText(rz.median_rent, rz.rent_moe)}</b> a month</div>
                      <div className="rh-sel-sub">Seattle: ${fmt(seattleRent)}{rentIsApprox(rz.median_rent, rz.rent_moe) ? "" : ` · ${Number(rz.median_rent) > seattleRent * 1.03 ? "higher" : Number(rz.median_rent) < seattleRent * 0.97 ? "lower" : "about the same"}`}</div></>
                  : <div className="rh-sel-sub">No rent data for this ZIP.</div>)
                  : <div><b style={{ color: C.navy, fontSize: 18 }}>${fmt(seattleRent)}</b> a month</div>}
              </div>
            ) : null}
            {has("problems") ? (
              <div className="rh-sel-box rh-sel-probs">
                <div className="rh-sel-k">Top {kWord} types, {when}</div>
                {loading || !tp ? <div className="rh-sel-sub">…</div>
                  : !tp.top ? <div className="rh-sel-sub">Too few records to compare ({fmt(tp.total)} {kWord}s, under {MIN_RECORDS}).</div>
                  : (
                    <ol>
                      {tp.top.map((t) => (
                        <li key={t.problem}><b>{t.problem}</b> {Math.round(100 * t.share)}%
                          {zip && t.ratio != null && t.ratio >= 1.25 ? <span style={{ color: kind === "complaint" ? C.complaintText : C.violation }}> · {shareWords(t.ratio)}</span> : null}</li>
                      ))}
                    </ol>
                  )}
              </div>
            ) : null}
          </>
        )}
        <button type="button" className="rh-sel-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Hide" : "Show"}</button>
      </div>
    </section>
  );
}
