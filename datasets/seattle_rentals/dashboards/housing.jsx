import React, { useMemo, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { AboutBox, C, PageShell, FilterBar, FriendlyError, Tile, Switch, HowTo, selectedSize, fmt, fmt1, fmtDay, per1000, plural, selectedZip, vsAverage, capital } from "./shared/ui.jsx";
import { useRows, Chart, SizedChart, chartConfig, changeWords } from "./shared/charts.jsx";
import { AreaMap, Legend } from "./shared/map.jsx";
import { useBudget } from "./shared/budget.jsx";
import { ProblemHover, mostlyText, topType } from "./shared/problems.jsx";
import { RankedList, usePick } from "./shared/ranked.jsx";
import { SelectionPanel } from "./shared/selection.jsx";

// Explore: Housing problems (queries in housing.malloy). Wording rules: DECISIONS.md #21.
// Cards on top, then: a trend (two panels, one x-axis), a dot plot of problem types, a ZIP map.

const MIN_HOMES = 500; // for the About text: the model's is_rated rule (zip_housing_ratings); ZIP codes with fewer rental homes are gray on the map (a few records would look extreme)

// Two panels sharing the x-axis: violations (top) and complaints (bottom) each year.
const trendSpec = (width) => ({
  config: chartConfig,
  vconcat: [
    { width: width - 80, height: 120, layer: [
        { mark: { type: "area", color: C.violation, opacity: 0.12 } },
        { mark: { type: "line", color: C.violation, strokeWidth: 2.5 } },
        { mark: { type: "point", filled: true, size: 40, color: C.violation }, encoding: { tooltip: [{ field: "opened_in", title: "Year" }, { field: "violation_count", title: "Violations", format: "," }] } }],
      encoding: { x: { field: "opened_in", type: "ordinal", title: null, axis: { labels: false, ticks: false } },
        y: { field: "violation_count", type: "quantitative", title: "Violations", axis: { tickCount: 3, titleColor: C.violation } } } },
    { width: width - 80, height: 120, layer: [
        { mark: { type: "area", color: C.complaint, opacity: 0.15 } },
        { mark: { type: "line", color: C.complaint, strokeWidth: 2.5 } },
        { mark: { type: "point", filled: true, size: 40, color: C.complaint }, encoding: { tooltip: [{ field: "opened_in", title: "Year" }, { field: "complaint_count", title: "Complaints", format: "," }] } }],
      encoding: { x: { field: "opened_in", type: "ordinal", title: null, axis: { labelAngle: 0 } },
        y: { field: "complaint_count", type: "quantitative", title: "Complaints", axis: { tickCount: 3, titleColor: C.complaintText } } } },
  ],
  resolve: { scale: { x: "shared" } },
  spacing: 8,
});

// Dot plot: each problem's share of violations (dark) and of complaints (light), joined by a line.
const dotSpec = {
  width: "container", height: 360,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  encoding: { y: { field: "problem", type: "nominal", sort: { field: "v", order: "descending" }, title: null,
    axis: { labelLimit: 220, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false, grid: true, gridColor: C.line } } },
  layer: [
    { mark: { type: "rule", color: C.border, strokeWidth: 2 },
      encoding: { x: { field: "v", type: "quantitative", title: "Share of all records of that kind", axis: { format: ".0%", tickCount: 5 } }, x2: { field: "c" } } },
    { transform: [{ fold: ["v", "c"], as: ["kind", "share"] }, { calculate: "datum.kind === 'v' ? 'Violations' : 'Complaints'", as: "Kind" },
        { calculate: "datum.kind === 'v' ? datum.vn : datum.cn", as: "count" }],
      mark: { type: "point", filled: true, size: 150, opacity: 1 },
      encoding: {
        x: { field: "share", type: "quantitative" },
        color: { field: "Kind", type: "nominal", scale: { domain: ["Violations", "Complaints"], range: [C.violation, C.complaint] }, legend: { orient: "top", title: null } },
        tooltip: [{ field: "problem", title: "Problem" }, { field: "Kind", title: "Kind" }, { field: "count", title: "Records", format: "," }, { field: "share", title: "Share", format: ".0%" }],
      } },
  ],
};

// When do heat problems happen? One column per month of the year (all years combined).
const heatSpec = {
  width: "container", height: 230,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  transform: [{ calculate: "['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][datum.month_num - 1]", as: "Month" }],
  mark: { type: "bar", cornerRadiusTopLeft: 3, cornerRadiusTopRight: 3, color: C.complaint },
  encoding: {
    x: { field: "Month", type: "ordinal", sort: { field: "month_num" }, title: null, axis: { labelAngle: 0 } },
    y: { field: "complaint_count", type: "quantitative", title: "Heat & hot water complaints", axis: { tickCount: 4 } },
    color: { condition: { test: "indexof([10, 11, 12, 1, 2, 3], datum.month_num) >= 0", value: C.complaintText }, value: C.complaint },
    tooltip: [{ field: "Month", title: "Month" }, { field: "complaint_count", title: "Complaints", format: "," },
              { field: "share_of_year", title: "Share of the year", format: ".0%" }],
  },
};
// Do problems differ by building size? Share of each size's problems, one cell per type and size.
const SIZE_SHORT = "datum.building_size";
const sizeSpec = {
  width: "container", height: 330,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  transform: [{ calculate: SIZE_SHORT, as: "Size" }],
  encoding: {
    x: { field: "Size", type: "nominal", sort: ["Houses (1 home)", "Small apartment buildings (2–19 homes)", "Large apartment buildings (20+ homes)"], title: null,
         axis: { orient: "top", labelAngle: 0, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false, labelLimit: 400, labelLineHeight: 15, labelPadding: 21, // the 2nd line draws below the anchor: lift by a line
                // two lines: the name, then "(2–19 homes)"
                labelExpr: "indexof(datum.label, ' (') > 0 ? [slice(datum.label, 0, indexof(datum.label, ' (')), slice(datum.label, indexof(datum.label, ' (') + 1)] : datum.label" } },
    y: { field: "problem", type: "nominal", sort: { op: "sum", field: "share", order: "descending" }, title: null,
         axis: { labelLimit: 220, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
  },
  layer: [
    { mark: { type: "rect", stroke: "#fff", strokeWidth: 2, cornerRadius: 3 },
      encoding: {
        color: { field: "share", type: "quantitative", scale: { range: [C.housingSoft, C.violation] }, legend: null },
        tooltip: [{ field: "problem", title: "Problem" }, { field: "Size", title: "Size" },
                  { field: "share", title: "Share of that size's problems", format: ".0%" }, { field: "records", title: "Records", format: "," }],
      } },
    { mark: { type: "text", fontSize: 12.5 },
      encoding: { text: { field: "share", format: ".0%" },
                  color: { condition: { test: "datum.share >= 0.25", value: "#fff" }, value: C.text } } },
  ],
};

export default function Dashboard({ givens: rawGivens }) {
  // "Max rent": queries follow the ZIP codes within the budget (shared/budget.jsx).
  const budget = useBudget(rawGivens);
  const givens = budget.givens;
  const zip = selectedZip(rawGivens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const byYear = useRows("housing", givens);
  const types = useRows(recent ? "problem_types_3y" : "problem_types_all", givens);
  // The ZIP map follows the Building size filter, like the rest of the page (DECISIONS.md #52).
  const zips = useRows("zips_ranked", givens);
  const cityRates = useRows("housing_city_rates", givens).rows[0];
  const sizeTxt = selectedSize(rawGivens); // "houses", "small apartment buildings", ... or null
  const inSize = sizeTxt ? ` in ${sizeTxt}` : "";
  const [kind, setKind] = useUrlState("kind", "violation"); // the ZIP map: violations or complaints
  const isV = kind !== "complaint";
  const zipProblems = useRows(recent ? "zip_problems_3y" : "zip_problems_all", givens);
  const [pick, setPick] = usePick();        // ZIP clicked in the list next to the map
  const [focus, setFocus] = useState(null); // ZIP hovered in that list
  const shapes = useRows("zip_shapes");
  const openQ = useRows("open_now", givens);
  const dates = useRows("housing_dates").rows[0];
  const heat = useRows("heat_by_month", givens);
  const heatSeason = useRows("heat_season", givens).rows[0];
  const bySize = useRows(recent ? "problems_by_size_3y" : "problems_by_size_all", givens);
  // The biggest gaps between houses and large apartment buildings (shares come from the model).
  const sizeGap = useMemo(() => {
    const at = (sz, p) => { const r = bySize.rows.find((x) => String(x.building_size).startsWith(sz) && x.problem === p); return r ? Number(r.share) : 0; };
    const probs = [...new Set(bySize.rows.map((r) => r.problem))];
    const d = probs.map((p) => ({ p, h: at("Houses", p), l: at("Large", p) })).filter((x) => x.h || x.l);
    if (!d.length) return null;
    const big = [...d].sort((a, b) => (b.l - b.h) - (a.l - a.h))[0], house = [...d].sort((a, b) => (b.h - b.l) - (a.h - a.l))[0];
    return { big, house };
  }, [bySize.rows]);
  const peak = heat.rows.length ? heat.rows.reduce((a, b) => (Number(b.complaint_count) > Number(a.complaint_count) ? b : a)) : null;
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const open = openQ.rows[0];
  const where = budget.where(zip); // "in 98103", "in these 3 ZIP codes" (max rent) or "in Seattle"
  const when = recent ? "Last 3 years" : "Since 2003";

  // Trend: last 3 years vs the 3 before.
  const yr = byYear.rows.map((r) => ({ ...r, opened_in: Number(r.opened_in), violation_count: Number(r.violation_count), complaint_count: Number(r.complaint_count) }));
  const lastYear = yr.length ? Math.max(...yr.map((r) => r.opened_in)) : null;
  const total = (f, a, b) => yr.filter((r) => r.opened_in >= a && r.opened_in <= b).reduce((s, r) => s + r[f], 0);
  const vNow = lastYear ? total("violation_count", lastYear - 2, lastYear) : 0, vBefore = lastYear ? total("violation_count", lastYear - 5, lastYear - 3) : 0;
  const vPct = vBefore ? Math.round((100 * (vNow - vBefore)) / vBefore) : null;
  const vChange = lastYear ? changeWords(vNow, vBefore) : null;
  const cChange = lastYear ? changeWords(total("complaint_count", lastYear - 2, lastYear), total("complaint_count", lastYear - 5, lastYear - 3)) : null;

  // Problem types as shares of all violations and of all complaints.
  const dots = types.rows.filter((r) => r.problem !== "Other / not described")
    .map((r) => ({ problem: r.problem, v: Number(r.violation_share) || 0, c: Number(r.complaint_share) || 0,
      vn: Number(r.violation_count), cn: Number(r.complaint_count) }));
  const byV = [...dots].sort((a, b) => b.v - a.v), byC = [...dots].sort((a, b) => b.c - a.c);
  const topV = byV[0], topC = byC[0];
  const then = (r, k) => (r ? ` Then ${r.problem} (${Math.round(100 * r[k])}%).` : ""); // second most common
  const gap = [...dots].sort((a, b) => (b.v - b.c) - (a.v - a.c))[0]; // much more common in violations than in complaints

  // ZIP map: violations (or complaints) per 1,000 homes.
  const vField = isV ? (recent ? "violation_count_3y" : "violation_count") : (recent ? "complaint_count_3y" : "complaint_count");
  const kColor = isV ? C.violation : C.complaintText;
  const kLight = isV ? C.violLight : C.housingSoft, kDark = isV ? C.violation : C.complaint;
  const kWord = isV ? "violation" : "complaint";
  const stats = new Map(zips.rows.map((r) => [r.zip, r]));
  const rField = `${kWord}s_per_1000_${recent ? "3y" : "all"}`; // rates and the 500-home rule from zip_housing_ratings
  const cityRate = cityRates ? Number(cityRates[rField]) : null;
  const mapRows = useMemo(() => shapes.rows.map((s) => {
    const z = stats.get(s.zip);
    const homes = z ? Number(z.unit_count) : 0;
    return { id: s.zip, shape: s.shape_geojson, homes, violations: z ? Number(z[vField]) : 0,
      value: z && z.is_rated ? Number(z[rField]) : null };
  }), [shapes.rows, zips.rows, vField, rField]);
  const ranked = mapRows.filter((r) => r.value != null).sort((a, b) => b.value - a.value);
  const top = ranked[0];
  const mine = zip ? mapRows.find((r) => r.id === zip) : null;

  const filtersBar = <FilterBar givens={rawGivens} size years rent />;

  return (
    <PageShell current="housing" filtersBar={filtersBar}
               panel={<SelectionPanel givens={rawGivens} budgetLine={budget.line} budgetZips={budget.max == null ? null : budget.zips} />}>
      <header>
        <h1>Housing problems at rentals</h1>
        <p className="rh-lead">See how housing problems change, what they are, and where they happen.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a ZIP code or filter.", target: "filters" },
        { text: "Check the cards and map.", target: "cards" },
        { text: "Then see the trend below.", target: "trend" },
      ]} />
      <FriendlyError errors={[byYear.error, types.error, zips.error, shapes.error, openQ.error, zipProblems.error, heat.error, bySize.error]} />

      <div className="rh-tiles" id="cards">
        <Tile q={`Change in violations ${where}`} color={C.violation}
              value={vPct == null ? "…" : `${vPct > 0 ? "+" : ""}${vPct}%`}
              line={lastYear ? `${fmt(vNow)} in ${lastYear - 2}–${lastYear}, ${fmt(vBefore)} in ${lastYear - 5}–${lastYear - 3}.` : ""} />
        <Tile q={`Most common violation ${where}`} color={C.violation} value={<span style={{ fontSize: 22 }}>{topV ? topV.problem : "…"}</span>}
              line={topV ? `${Math.round(100 * topV.v)}% of violations, ${when.toLowerCase()}.` : ""}
              line2={topV ? then(byV[1], "v").trim() : ""} />
        <Tile q={`Most common complaint ${where}`} color={C.complaintText} value={<span style={{ fontSize: 22 }}>{topC ? topC.problem : "…"}</span>}
              line={topC ? `${Math.round(100 * topC.c)}% of complaints, ${when.toLowerCase()}.` : ""}
              line2={topC ? then(byC[1], "c").trim() : ""} />
        <Tile q={`Violations still open ${where}`} color={C.violation} value={open ? fmt(open.open_violation_count) : "…"}
              line={open ? `Not yet marked done. ${fmt(open.open_3y)} opened in the last 3 years.` : ""} />
      </div>

      <section className="rh-card" id="zipmap">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12 }}>
          <h3>Which ZIP codes have the most {kWord}s?</h3>
          <Switch label="Show" value={isV ? "violation" : "complaint"} onChange={setKind} options={[["violation", "Violations"], ["complaint", "Complaints"]]} />
        </div>
        <p className="rh-answer">
          {top && cityRate ? (mine && mine.value != null
            ? <>{zip} has {fmt1(mine.value)} {kWord}s per 1,000 homes{inSize}. Seattle: {fmt1(cityRate)}.</>
            : <>Darker ZIP codes have more {kWord}s per 1,000 homes{inSize}. Click one for its ratings.</>)
            : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) minmax(240px, 1fr)", gap: 24, alignItems: "start" }}>
          <AreaMap dimShapes={zip ? budget.none : budget.outShapes} rows={mapRows} light={kLight} dark={kDark} picked={zip ? [zip] : []} height={640} opacity={0.65} pick={pick} focus={focus} onPick={setPick}
                   ariaLabel={`Map of Seattle ZIP codes shaded by ${kWord}s per 1,000 rental homes${inSize}`}
                   hover={(r) => r.value != null
                     ? <><b>{r.id}</b><br /><span style={{ color: kColor, fontWeight: 600 }}>{fmt1(r.value)} {kWord}s per 1,000 homes</span>
                         {mostlyText(zipProblems.rows, r.id, kind) ? <> · {mostlyText(zipProblems.rows, r.id, kind)}</> : null}<br />
                         {plural(r.violations, kWord)}, {fmt(r.homes)} rental homes
                         <div style={{ marginTop: 6 }}><ProblemHover rows={zipProblems.rows} zip={r.id} kind={kind} /></div></>
                     : <><b>{r.id}</b><br />Too few rental homes{inSize} to compare ({fmt(r.homes)}).</>} />
          <div>
            <div className="rh-flabel">{isV ? "Violations" : "Complaints"} per 1,000 homes{inSize}</div>
            <Legend light={kLight} dark={kDark} left="0" right={ranked.length ? fmt1(ranked[0].value) : ""} />
            <div style={{ marginTop: 14, display: "grid", gap: 6, fontSize: 13 }}>
              <span className="rh-key"><span className="rh-swatch" style={{ background: C.noData }} />Too few rental homes{inSize}</span>
              {zip ? <span className="rh-key"><span className="rh-swatch" style={{ border: `2px solid ${C.picked}` }} />{zip}</span> : null}
            </div>
            <div className="rh-flabel" style={{ marginTop: 20 }}>Most {kWord}s</div>
            <RankedList label={`ZIP codes with the most ${kWord}s`} isZip pick={pick} setPick={setPick} setFocus={setFocus}
              items={ranked.filter((r) => !budget.scope || budget.inBudget.has(r.id)).slice(0, 5).map((r) => ({ id: r.id, title: r.id,
                sub: <>{fmt1(r.value)} per 1,000 homes{mostlyText(zipProblems.rows, r.id, kind) ? ` · ${mostlyText(zipProblems.rows, r.id, kind)}` : ""}</> }))} />
            <p className="rh-note">Seattle: {cityRate ? fmt1(cityRate) : "–"} per 1,000 homes. {when}. Click a ZIP to zoom to it.</p>
          </div>
        </div>
      </section>

      <section className="rh-card" id="trend">
        <h3>Are housing problems getting better or worse?</h3>
        <p className="rh-answer">
          {vChange && cChange ? <>{lastYear - 2}–{lastYear} vs. {lastYear - 5}–{lastYear - 3}: <b style={{ color: C.violation }}>violations {vChange}</b>, <b style={{ color: C.complaintText }}>complaints {cChange}</b>.</> : "Loading…"}
        </p>
        <SizedChart rows={yr} make={trendSpec} height={290} />
        <p className="rh-note">Each year since 2018{zip ? `, ${zip}` : ""}.</p>
      </section>

      <section className="rh-card" id="types">
        <h3>What problems are most common?</h3>
        <p className="rh-answer">
          {gap ? <><b>{gap.problem}</b> is a bigger share of violations than of complaints.</> : "Loading…"}
        </p>
        <Chart rows={dots} spec={dotSpec} />
        <p className="rh-note">Each problem's share of all violations and of all complaints {where}. {when}.</p>
      </section>

      <section className="rh-card" id="heat">
        <h3>When do heat problems happen?</h3>
        <p className="rh-answer">
          {heatSeason && peak && Number(heatSeason.complaint_count) > 0
            ? <><b style={{ color: C.complaintText }}>{Math.round(100 * Number(heatSeason.cold_share))}%</b> of heat and hot water complaints come in October–March. The most come in {MONTH_NAMES[Number(peak.month_num) - 1]}.</>
            : heat.loading ? "Loading…" : "Too few heat complaints here to show."}
        </p>
        <Chart rows={heat.rows} spec={heatSpec} />
        <p className="rh-note">Heat and hot water complaints by month of the year, all years together{zip ? `, ${zip}` : ""}. Darker: October–March.</p>
      </section>

      <section className="rh-card" id="bysize">
        <h3>Do problems differ by building size?</h3>
        <p className="rh-answer">
          {sizeGap
            ? <><b>{sizeGap.big.p}</b> is a bigger share in large apartment buildings ({Math.round(100 * sizeGap.big.l)}% vs. {Math.round(100 * sizeGap.big.h)}% in houses). <b>{sizeGap.house.p}</b> is a bigger share in houses ({Math.round(100 * sizeGap.house.h)}% vs. {Math.round(100 * sizeGap.house.l)}%).</>
            : bySize.loading ? "Loading…" : "Too few records here to compare."}
        </p>
        <Chart rows={bySize.rows} spec={sizeSpec} />
        <p className="rh-note">Each column adds up to 100%: the share of that size's complaints and violations by type {where}, {when.toLowerCase()}. "Other / not described" is left out. This chart shows every size.</p>
      </section>


      <AboutBox
        groups={[
          { title: "Properties & housing problems", items: [
            <>Counts are complaints and violations at registered rental properties, matched by address or the same map point. Each record counts once.</>,
            <><b>Still open</b> means the city hasn't marked the violation done (any status other than Completed, Compliance Achieved, Closed or Withdrawn). Some open records are many years old.</>,
            <><b>Problem types</b> are guessed from keywords and are approximate. "Other / not described" isn't shown in the dot plot or the map's top 3. Hovering a ZIP code lists its 3 most common types; ZIP codes with fewer than 10 records in the period show "Too few records to compare." The map isn't colored by top type: most ZIP codes share the same one.</>,
            <><b>Building size</b>: houses have 1 rental home, small apartment buildings 2–19, large apartment buildings 20 or more. The filter applies to every count on this page.</>
          ] },
          { title: "Charts", items: [
            <><b>The trend starts in 2018.</b> The city only began recording landlord-tenant complaints in 2016–2017, so earlier complaints aren't comparable. {dates ? `${new Date(dates.built_on).getUTCFullYear()} runs through ${fmtDay(dates.housing_newest_record)}.` : ""} Older years only include properties that are rentals today.</>,
            <><b>When do heat problems happen?</b> counts heat and hot water complaints by the month they were opened, all years together.</>,
            <><b>Do problems differ by building size?</b> shows each problem type's share of a size's complaints and violations in the period. "Other / not described" is left out. It shows every size, even with the size filter on.</>
          ] },
          { title: "Map & nearby", items: [
            <><b>ZIP code shapes</b> come from King County GIS (ZIP codes with large water bodies removed). ZIP codes with fewer than {fmt(MIN_HOMES)} rental homes are gray: a few records would make them look extreme.</>,
            <>Supermarket distance is the straight-line distance to the nearest supermarket on OpenStreetMap (shop=supermarket, stores just outside the city included), so the walk or drive is longer. For a ZIP code it is the middle value across its rental properties, shown for ZIP codes with 10 or more. Map data © OpenStreetMap contributors.</>
          ] },
          { title: "Sources", items: [
            <>Source: Seattle Open Data (Code Complaints and Violations; Rental Property Registration) and King County GIS.</>
          ] }
        ]} />
    </PageShell>
  );
}
