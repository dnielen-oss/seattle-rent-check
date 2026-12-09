// Most common housing problem types per ZIP code (main page list, Housing page map hover).
// Rows come from the zip_problems_3y / zip_problems_all queries: zip, problem, violation_count,
// complaint_count. Problem types are keyword guesses, so the pages call them approximate.
import React from "react";
import { C, fmt, plural } from "./ui.jsx";

export const MIN_RECORDS = 10; // fewer records in the period: "Too few records to compare."
const OTHER = "Other / not described";

// kind: "violation" or "complaint". Returns { total, top: [{ problem, count, share, cityShare, ratio }] }
// or { total, top: null } when the ZIP has too few records.
export function topProblems(rows, zip, kind, n = 3) {
  const field = kind === "complaint" ? "complaint_count" : "violation_count";
  let cityTotal = 0, total = 0;
  const city = new Map(), here = new Map();
  for (const r of rows) {
    const c = Number(r[field]) || 0;
    cityTotal += c;
    city.set(r.problem, (city.get(r.problem) || 0) + c);
    if (r.zip === zip) { total += c; here.set(r.problem, (here.get(r.problem) || 0) + c); }
  }
  if (total < MIN_RECORDS) return { total, top: null };
  const top = [...here.entries()]
    .filter(([p, c]) => p !== OTHER && c > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([problem, count]) => {
      const share = count / total, cityShare = cityTotal ? (city.get(problem) || 0) / cityTotal : 0;
      return { problem, count, share, cityShare, ratio: cityShare ? share / cityShare : null };
    });
  return { total, top };
}

// "2× the Seattle share", "about the Seattle share", "half the Seattle share".
export function shareWords(ratio) {
  if (ratio == null) return "";
  if (ratio >= 1.25) return `${(Math.round(ratio * 10) / 10).toString().replace(/\.0$/, "")}× the Seattle share`;
  if (ratio > 0.8) return "about the Seattle share";
  if (ratio >= 0.4) return "half the Seattle share";
  return "well below the Seattle share";
}

const kindWord = (kind) => (kind === "complaint" ? "complaint" : "violation");

// Hover lines for a ZIP on a map: its top 3 with counts.
export function ProblemHover({ rows, zip, kind }) {
  const { top } = topProblems(rows, zip, kind);
  if (!top) return <span style={{ color: C.sub }}>Too few records to compare.</span>;
  if (!top.length) return null;
  return (
    <>
      <span style={{ color: C.sub }}>Most common {kindWord(kind)}s:</span>
      {top.map((t, i) => <div key={t.problem}>{i + 1}. {t.problem} · {fmt(t.count)}</div>)}
    </>
  );
}

// The small list for a selected ZIP.
export function ProblemList({ rows, zip, kind, when, loading }) {
  const color = kind === "complaint" ? C.complaintText : C.violation;
  const { total, top } = topProblems(rows, zip, kind);
  return (
    <div className="rh-rating rh-problems" style={{ borderTopColor: color }}>
      <div className="rh-rating-q">Most common problems here</div>
      <div className="rh-rating-sub">{kindWord(kind) === "complaint" ? "Complaints" : "Violations"}, {when}. Switch on the map below.</div>
      {loading ? <div className="rh-rating-v" style={{ color: C.sub }}>…</div>
        : !top ? <div className="rh-rating-line">Too few records to compare ({plural(total, kindWord(kind))}).</div>
        : (
          <ol>
            {top.map((t) => (
              <li key={t.problem}>
                <b>{t.problem}</b>: {plural(t.count, kindWord(kind))}<br />
                <span style={{ color: t.ratio != null && t.ratio >= 1.25 ? color : C.sub }}>{shareWords(t.ratio)}</span>
              </li>
            ))}
          </ol>
        )}
      <div className="rh-note" style={{ marginTop: 6 }}>Problem types are approximate (keyword guesses).</div>
    </div>
  );
}

// "Most common: Mold, leaks & moisture (30%), then Heat & hot water (18%)." for a ZIP, or for all of
// Seattle when zip is null. Shares are of all records of that kind (as on the Housing page).
export function topTypesLine(rows, zip, kind) {
  if (!rows || !rows.length) return "";
  const rs = zip ? rows : rows.map((r) => ({ ...r, zip: "Seattle" }));
  const { top } = topProblems(rs, zip || "Seattle", kind, 2);
  if (!top) return "Too few records to say which type is most common.";
  if (!top.length) return "";
  const pct = (t) => `${t.problem} (${Math.round(100 * t.share)}%)`;
  return `Most common: ${pct(top[0])}${top[1] ? `, then ${pct(top[1])}` : ""}.`;
}

// The one most common type for a ZIP, for lists and hovers: "mostly Pests", or "too few to say"
// when the ZIP has fewer than 10 records of that kind in the period. null while rows are loading.
export function topType(rows, zip, kind) {
  if (!rows || !rows.length) return null;
  const { top } = topProblems(rows, zip, kind, 1);
  return top && top.length ? top[0].problem : "";
}
export function mostlyText(rows, zip, kind) {
  const t = topType(rows, zip, kind);
  return t == null ? "" : t ? `mostly ${t}` : "too few to say";
}
