import React, { useMemo, useState } from "react";
import { useQuery, useUrlState } from "@malloyyo/dashboard";
import { Chart } from "./shared/charts.jsx";
import {
  C, rgba, PageShell, FilterBar, FriendlyError, Tile, Swatch, Switch, Toggles, HowTo, useGoTo, buildingGivens, buildingHref,
  fmt, fmt1, per1000, rounded, rentIsApprox, rentText, inHundred, fmtDay, fmtMonth, titleAddress, plural, selectedZip, average, vsAverage, capital,
} from "./shared/ui.jsx";
import { SafeMap, SEATTLE_BOUNDS, fitBounds, scale, gradient, fifths, stepScale, StepLegend } from "./shared/map.jsx";
import { useBudget } from "./shared/budget.jsx";
import { mostlyText, topType, topTypesLine } from "./shared/problems.jsx";
import { SelectionPanel } from "./shared/selection.jsx";
import { RankedList, usePick, boundsOf } from "./shared/ranked.jsx";

// Main page: "Should I rent here?" (queries in overview.malloy). Written for renters skimming on a
// phone: short sentences, the point first, details in "About this data" at the bottom.
// Words on the page: "area" for police beat, "crimes" for offenses, "homes" for rental units,
// "violation" for confirmed violation, "Seattle average" for the average of the 51 land areas.

const CELL_LAT = 0.00225; // must match overview.malloy (about 250 m)
const CELL_LON = 0.00333;
const NONE = []; // a stable empty list
const MAP_W = 640, MAP_H = 720; // the map card is taller than wide, like Seattle

// Map colors: soft purple shading for crime, strong green squares for housing problems.
const CRIME_SCALE = scale(C.crimeLight, C.crimeDark);  // drawn at 35% so streets show through
const VIOLATION_SCALE = scale(C.violLight, C.violation);
const COMPLAINT_SCALE = scale(C.housingSoft, C.complaint);
const RENT_LIGHT = C.rentLight, RENT_SCALE = [[0, C.rentLight], [0.5, C.rentMid], [1, C.rentDark]]; // rent layer: ZIP codes in navy

// ── At a glance: every card = what is counted, the big number, one plain line ───────────────
function AtAGlance({ h, city, crime, cityAvg, zip, zipBeats, recent, rent, rentMoe, seattleRent, rentYears, loading, probRows }) {
  const k = (row, name) => row && Number(recent ? row[`${name}_3y`] : row[name]);
  const when = recent ? "in the last 3 years" : "since 2003";
  const money = (n) => (n == null ? "–" : `$${fmt(n)}`);
  const vTypes = topTypesLine(probRows, zip, "violation"); // follows ZIP, building size and years
  // Violations card: per 1,000 homes, with the share of properties folded into one line.
  const vN = h ? k(h, "violation_count") : null;
  const share = h ? inHundred(k(h, "buildings_with_violation"), h.building_count) : null;
  // When the share of properties and the rate per home point opposite ways, building size explains it.
  let mix = "";
  if (zip && h && city && Number(h.building_count) && Number(city.building_count) && Number(h.unit_count) && Number(city.unit_count)) {
    const shareZ = k(h, "buildings_with_violation") / Number(h.building_count), shareS = k(city, "buildings_with_violation") / Number(city.building_count);
    const rateZ = vN / Number(h.unit_count), rateS = k(city, "violation_count") / Number(city.unit_count);
    const sizeZ = Number(h.unit_count) / Number(h.building_count), sizeS = Number(city.unit_count) / Number(city.building_count);
    if (shareZ > shareS * 1.1 && rateZ <= rateS && sizeZ > sizeS * 1.5) mix = "Mostly large buildings here: more have a violation, fewer per home.";
    else if (shareZ < shareS / 1.1 && rateZ >= rateS && sizeZ < sizeS / 1.5) mix = "Mostly houses and small buildings here: fewer have a violation, more per home.";
  }
  return (
    <div className="rh-tiles rh-tiles4">
      <Tile q={zip ? `Typical rent in ${zip}` : "Typical rent in Seattle"} color={C.rentDark}
            value={rent != null ? money(rent) : "…"} unit={zip && rentIsApprox(rent, rentMoe) ? `± $${fmt(rentMoe)} a month` : "a month"}
            line={zip && rentIsApprox(rent, rentMoe) ? `Approximate: wide margin. Seattle: ${money(seattleRent)}.`
              : zip && seattleRent ? `Seattle: ${money(seattleRent)}. Per ZIP code, ${rentYears}.` : `Rent paid by renters, ${rentYears || "2020–2024"}.`} />
      <Tile q="Rental properties" loading={loading}
            value={h ? fmt(h.building_count) : "…"}
            line={h ? `About ${rounded(h.unit_count)} rental homes.` : ""} />
      <Tile q="Violations" color={C.violation} loading={loading}
            value={h ? per1000(vN, h.unit_count) : "…"} unit="per 1,000 homes"
            line={h ? `About ${rounded(vN)} ${when}, at ${share} in 100 properties.${zip && city ? ` Seattle: ${per1000(k(city, "violation_count"), city.unit_count)}.` : ""}` : ""}
            line2={<>{vTypes}{mix ? <div className="rh-mix">{mix}</div> : null}</>} />
      <Tile q={zip ? "Violent crimes a year nearby" : "Violent crimes a year"} color={C.violent} loading={loading}
            value={crime ? fmt(crime.violent_per_year) : "…"}
            line={crime ? (zip ? `In the ${plural(zipBeats.length, "area")} around ${zip}.` : `Plus about ${rounded(crime.property_per_year)} property crimes.`) : ""} />
    </div>
  );
}

// ── The combined map ─────────────────────────────────────────────────────────────────────────
function NeighborhoodMap({ givens, zip, zipBeats, beats, water, recent, cityAvg, answer, rents, zipShapes, seattleRent, housingKind, setHousingKind, zipRates, zipProbs, zipHomes, outZips = [] }) {
  // Two control rows: what colors the areas (crime, rent or nothing), and whether housing problems show.
  const [colorBy, setColorBy] = useUrlState("color", "crime");
  const [houses, setHouses] = useUrlState("problems", "show");
  const [places, setPlaces] = useUrlState("places", ""); // extra dot layers: "schools"
  const showSchools = String(places).split(",").includes("schools");
  const schoolsQ = useQuery({ query: "school_dots" });
  const schools = schoolsQ.rows || [];
  const bySchool = useMemo(() => new Map(schools.map((r, k) => [`school:${k}`, r])), [schools]);
  const showGroceries = String(places).split(",").includes("groceries");
  const groceriesQ = useQuery({ query: "grocery_dots" });
  const groceries = groceriesQ.rows || [];
  const goTo = useGoTo();
  // One dot per property with a violation (dots_*: 477 / 1,986 rows); complaints are a glow from the
  // 250 m block counts (heat_cells_*), because 3,593 / 6,705 properties had one (DECISIONS.md #34).
  const dotsQ = useQuery({ query: recent ? "dots_3y" : "dots_all", givens });
  const dots = dotsQ.rows || [];
  const [crimeKind, setCrimeKind] = useUrlState("crime", "violent");
  const cellsQ = useQuery({ query: recent ? "heat_cells_3y" : "heat_cells_all", givens });
  const [hover, setHover] = useState(null);
  const [pick, setPick] = usePick();        // item clicked in the list next to the map (area or ZIP)
  const [focus, setFocus] = useState(null); // item hovered in that list
  const isZipId = (id) => /^\d{5}$/.test(String(id || ""));
  const fid = (id) => (isZipId(id) ? `zip:${id}` : id); // map feature id
  const cells = cellsQ.rows || [];
  const showRent = colorBy === "rent", showCrime = colorBy === "crime", showHousing = houses !== "hide";
  const showDots = showHousing && housingKind !== "complaint", showGlow = showHousing && housingKind === "complaint";
  const rentBy = useMemo(() => new Map(rents.map((r) => [r.zip, r])), [rents]);
  const rentZips = useMemo(() => zipShapes.filter((s) => rentBy.has(s.zip) && !rentIsApprox(rentBy.get(s.zip).median_rent, rentBy.get(s.zip).rent_moe)), [zipShapes, rentBy]);
  const approxZips = useMemo(() => zipShapes.filter((s) => rentBy.has(s.zip) && rentIsApprox(rentBy.get(s.zip).median_rent, rentBy.get(s.zip).rent_moe)), [zipShapes, rentBy]);
  const rentVals = rentZips.map((s) => Number(rentBy.get(s.zip).median_rent));
  const rentSteps = fifths(rentVals); // five equal groups of ZIP codes by typical rent
  const rMin = rentVals.length ? Math.min(...rentVals) : 0, rMax = rentVals.length ? Math.max(...rentVals) : 1;
  const cField = crimeKind === "violent" ? "violent_per_year" : "property_per_year";
  const hField = housingKind === "violation" ? "violation_count" : "complaint_count";
  const picked = useMemo(() => new Set(zip ? zipBeats.map((b) => b.beat) : []), [zip, zipBeats]);
  const cellKey = (r) => `${Number(r.lat_cell).toFixed(5)}|${Number(r.lon_cell).toFixed(5)}`;
  const shown = useMemo(() => cells.filter((r) => Number(r[hField]) > 0), [cells, hField]);
  const cMax = beats.reduce((m, r) => Math.max(m, Number(r[cField])), 0);
  const crimeSteps = useMemo(() => fifths(beats.map((r) => Number(r[cField]))), [beats, cField]); // five equal groups of areas
  const hMax = shown.reduce((m, r) => Math.max(m, Number(r[hField])), 0);
  // Dot size grows with the number of violations (square root, so one big building can't hide the rest).
  const dotSize = (n) => Math.min(18, 4 + 2.6 * Math.sqrt(Number(n)));
  const vMax = dots.reduce((m, r) => Math.max(m, Number(r.violations)), 0);
  const byDot = useMemo(() => new Map(dots.map((r) => [`dot:${r.building}`, r])), [dots]);
  const propertyAvg = average(beats.map((b) => b.property_per_year));

  const geo = useMemo(() => {
    const feats = [...beats, ...water].map((r) => ({ type: "Feature", id: r.beat, properties: {}, geometry: JSON.parse(r.shape) }));
    for (const r of cells) {
      const a = Number(r.lat_cell), o = Number(r.lon_cell);
      feats.push({ type: "Feature", id: cellKey(r), properties: {},
        geometry: { type: "Polygon", coordinates: [[[o, a], [o + CELL_LON, a], [o + CELL_LON, a + CELL_LAT], [o, a + CELL_LAT], [o, a]]] } });
    }
    for (const s of zipShapes) feats.push({ type: "Feature", id: `zip:${s.zip}`, properties: {}, geometry: JSON.parse(s.shape_geojson) });
    return { type: "FeatureCollection", features: feats };
  }, [beats, water, cells, zipShapes]);

  const traces = useMemo(() => {
    const t = [];
    t.push({ name: "water", geojson: geo, locations: water.map((r) => r.beat), z: water.map(() => 0),
      colorscale: [[0, C.water], [1, C.water]], marker: { opacity: 0.45, line: { width: 0.6, color: "#fff" } }, hoverinfo: "none" });
    if (showCrime) {
      // Five clear steps (the ratings' groups), stronger than before but streets still show through.
      t.push({ name: "beats", geojson: geo, locations: beats.map((r) => r.beat), z: beats.map((r) => crimeSteps.groupOf(r[cField])),
        zmin: 0, zmax: 4, colorscale: stepScale(C.crimeSteps), marker: { opacity: 0.58, line: { width: 1, color: "#ffffff" } }, hoverinfo: "none" });
    } else {
      // crime hidden: keep thin area lines so the map still reads as areas
      t.push({ name: "beats", geojson: geo, locations: beats.map((r) => r.beat), z: beats.map(() => 0),
        colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 0.6, color: "#9AA5B4" } }, hoverinfo: "none" });
    }
    if (showRent) {
      t.push({ name: "rent", geojson: geo, locations: rentZips.map((s) => `zip:${s.zip}`), z: rentVals.map((v) => rentSteps.groupOf(v)),
        zmin: 0, zmax: 4, colorscale: stepScale(C.rentSteps), marker: { opacity: 0.75, line: { width: 1, color: "#ffffff" } }, hoverinfo: "none" });
      if (approxZips.length) t.push({ name: "rentapprox", geojson: geo, locations: approxZips.map((s) => `zip:${s.zip}`), z: approxZips.map(() => 0),
        colorscale: [[0, C.noData], [1, C.noData]], marker: { opacity: 0.8, line: { width: 1, color: "#ffffff" } }, hoverinfo: "none" });
      if (zip) t.push({ name: "pickedzip", geojson: geo, locations: [`zip:${zip}`], z: [0],
        colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 3.5, color: C.picked } }, hoverinfo: "skip" });
    }
    if (picked.size && !showRent) {
      t.push({ name: "picked", geojson: geo, locations: [...picked], z: [...picked].map(() => 0),
        colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 3.5, color: C.picked } }, hoverinfo: "skip" });
    }
    if (showGlow && shown.length) {
      // Complaints: a smooth glow from the block counts, weighted by complaints.
      t.push({ type: "densitymap", name: "glow", lat: shown.map((r) => Number(r.lat_cell) + CELL_LAT / 2),
        lon: shown.map((r) => Number(r.lon_cell) + CELL_LON / 2), z: shown.map((r) => Number(r.complaint_count)),
        radius: 14, zmin: 0, zmax: Math.max(4, hMax * 0.6), showscale: false, hoverinfo: "skip",
        colorscale: [[0, rgba(C.complaint, 0)], [0.25, rgba(C.complaint, 0.32)], [0.6, rgba(C.complaintText, 0.6)], [1, rgba(C.violation, 0.85)]] });
    }
    if (showDots && dots.length) {
      // Violations: one dot per property. A white dot underneath, 3 px larger, is the outline
      // (map dots can't have a stroke), so they stand out on the crime shading.
      const lat = dots.map((r) => Number(r.dot_lat)), lon = dots.map((r) => Number(r.dot_lon));
      t.push({ type: "scattermap", name: "dot-outline", lat, lon, mode: "markers", hoverinfo: "skip",
        marker: { size: dots.map((r) => dotSize(r.violations) + 3), color: "#ffffff", opacity: 0.95 } });
      t.push({ type: "scattermap", name: "dots", lat, lon, mode: "markers", hoverinfo: "none",
        customdata: dots.map((r) => `dot:${r.building}`),
        marker: { size: dots.map((r) => dotSize(r.violations)), color: C.violation, opacity: 0.9 } });
    }
    if (showGroceries && groceries.length) {
      // Grocery stores: brown dots with a white ring (drawn under the schools).
      const lat = groceries.map((r) => Number(r.lat)), lon = groceries.map((r) => Number(r.lon));
      t.push({ type: "scattermap", name: "grocery-outline", lat, lon, mode: "markers", hoverinfo: "skip", marker: { size: 11, color: "#ffffff", opacity: 0.95 } });
      t.push({ type: "scattermap", name: "groceries", lat, lon, mode: "markers", hoverinfo: "none",
        customdata: groceries.map((r, k) => `grocery:${k}`), marker: { size: 7, color: C.grocery, opacity: 0.95 } });
    }
    if (showSchools && schools.length) {
      // Schools: small charcoal dots with a white ring, on top of the shading and housing dots.
      const lat = schools.map((r) => Number(r.lat)), lon = schools.map((r) => Number(r.lon));
      t.push({ type: "scattermap", name: "school-outline", lat, lon, mode: "markers", hoverinfo: "skip", marker: { size: 11, color: "#ffffff", opacity: 0.95 } });
      t.push({ type: "scattermap", name: "schools", lat, lon, mode: "markers", hoverinfo: "none",
        customdata: schools.map((r, k) => `school:${k}`), marker: { size: 7, color: C.school, opacity: 0.95 } });
    }
    if (outZips.length) t.push({ name: "over-budget", geojson: geo, locations: outZips.map((z) => `zip:${z}`), z: outZips.map(() => 0),
      colorscale: [[0, "rgba(255,255,255,0.62)"], [1, "rgba(255,255,255,0.62)"]], marker: { line: { width: 0 } }, hoverinfo: "skip" });
    if (focus && focus !== pick) t.push({ name: "focus", geojson: geo, locations: [fid(focus)], z: [0],
      colorscale: [[0, "rgba(11,37,69,0.10)"], [1, "rgba(11,37,69,0.10)"]], marker: { line: { width: 3, color: C.navy } }, hoverinfo: "skip" });
    if (pick) t.push({ name: "pick", geojson: geo, locations: [fid(pick)], z: [0],
      colorscale: [[0, "rgba(230,159,0,0.10)"], [1, "rgba(230,159,0,0.10)"]], marker: { line: { width: 4, color: C.picked } }, hoverinfo: "skip" });
    return t;
  }, [geo, beats, water, cells, shown, picked, showCrime, showHousing, showRent, rentZips, approxZips, crimeSteps, cField, hField, cMax, hMax, housingKind, zip, pick, focus, showDots, showGlow, dots, outZips, showSchools, schools, showGroceries, groceries]);

  // Open on Seattle's city limits; with a ZIP picked, on that ZIP's housing squares.
  const pickShape = useMemo(() => {
    if (!pick) return null;
    if (isZipId(pick)) { const s = zipShapes.find((x) => x.zip === pick); return s ? s.shape_geojson : null; }
    const b = beats.find((x) => x.beat === pick); return b ? b.shape : null;
  }, [pick, zipShapes, beats]);
  const view = useMemo(() => {
    if (pickShape) return fitBounds(boundsOf(pickShape), MAP_W, MAP_H, 1.8);
    if (zip && cells.length && !showRent) {
      const lats = cells.map((r) => Number(r.lat_cell)), lons = cells.map((r) => Number(r.lon_cell));
      return fitBounds({ lat0: Math.min(...lats), lat1: Math.max(...lats) + CELL_LAT, lon0: Math.min(...lons), lon1: Math.max(...lons) + CELL_LON }, MAP_W, MAP_H, 1.35);
    }
    return fitBounds(SEATTLE_BOUNDS, MAP_W, MAP_H, 0.9); // a bit closer than the city limits
  }, [zip, cells, showRent, pickShape]);

  const byBeat = useMemo(() => new Map(beats.map((r) => [r.beat, r])), [beats]);
  const byCell = useMemo(() => new Map(cells.map((r) => [cellKey(r), r])), [cells]);
  const inZip = useMemo(() => new Map(zipBeats.map((b) => [b.beat, b])), [zipBeats]);
  const when = recent ? "last 3 years" : "since 2003";
  // Housing rate per ZIP (ZIPs with 500+ rental homes), for the housing list and ZIP cards.
  const kWord = housingKind === "complaint" ? "complaint" : "violation";
  const hColor = housingKind === "complaint" ? C.complaintText : C.violation;
  const rateBy = useMemo(() => new Map(zipRates.map((r) => {
    const units = Number(r.unit_count), n = Number(r[`${kWord}_count${recent ? "_3y" : ""}`]);
    return [r.zip, { units, n, rate: units >= 500 ? (1000 * n) / units : null }];
  })), [zipRates, kWord, recent]);
  const zipCard = (z) => {
    const rz = rentBy.get(z), hr = rateBy.get(z), mostly = mostlyText(zipProbs, z, housingKind);
    return <><b>ZIP {z}</b><br />
      {rz ? <>Typical rent: <span style={{ color: C.rentDark, fontWeight: 700 }}>{rentText(rz.median_rent, rz.rent_moe)}</span> a month<br /></> : null}
      {hr && hr.rate != null
        ? <><span style={{ color: hColor, fontWeight: 600 }}>{fmt1(hr.rate)} {kWord}s per 1,000 homes</span>{mostly ? ` · ${mostly}` : ""}<br /></>
        : <><span style={{ color: C.sub }}>Too few rental homes to compare {kWord}s.</span><br /></>}
      <span style={{ color: C.sub }}>{capital(when)}. Seattle rent: ${fmt(seattleRent)}.</span></>;
  };
  const cardFor = (id) => {
    if (!id) return null;
    if (String(id).startsWith("zip:")) return zipCard(String(id).slice(4));
    if (String(id).startsWith("grocery:")) {
      const g = groceries[Number(String(id).slice(8))];
      return g ? <><b>Grocery store</b>{g.zip ? <span style={{ color: C.sub }}> · {g.zip}</span> : null}<br /><span style={{ color: C.sub }}>Has a grocery food permit.</span></> : null;
    }
    if (String(id).startsWith("school:")) {
      const s = bySchool.get(id);
      if (!s) return null;
      return <><b>{s.kind === "Private" ? "Private school" : s.kind === "Charter" ? "Public charter school" : "Public school"}</b>
        {s.zip ? <span style={{ color: C.sub }}> · {s.zip}</span> : null}{s.grades ? <><br />Grades {s.grades}</> : null}</>;
    }
    if (String(id).startsWith("dot:")) {
      const d = byDot.get(id);
      if (!d) return null;
      const tt = Array.isArray(d.top_type) && d.top_type[0] ? d.top_type[0].problem : null;
      return <><b>{titleAddress(d.building)}</b>{d.zip_code ? <span style={{ color: C.sub }}> · {d.zip_code}</span> : null}<br />
        <span style={{ color: C.violation, fontWeight: 600 }}>{plural(d.violations, "violation")}</span>,{" "}
        <span style={{ color: C.complaintText, fontWeight: 600 }}>{plural(d.complaints, "complaint")}</span> ({when})<br />
        {tt ? <>Most common: {tt}<br /></> : null}
        <span style={{ color: C.sub }}>Click to open its record.</span></>;
    }
    const b = byBeat.get(id), c = byCell.get(id), w = water.find((r) => r.beat === id);
    if (c) return <><b>This block</b> ({when})<br />
      <span style={{ color: C.violation, fontWeight: 600 }}>{plural(c.violation_count, "violation")}</span>,{" "}
      <span style={{ color: C.complaintText, fontWeight: 600 }}>{plural(c.complaint_count, "complaint")}</span></>;
    if (b) return <><b>{b.area_name}</b><br />
      <span style={{ color: C.violent, fontWeight: 600 }}>{fmt(b.violent_per_year)} violent</span> and{" "}
      <span style={{ color: C.propertyText, fontWeight: 600 }}>{rounded(b.property_per_year)} property</span> crimes a year.<br />
      {capital(vsAverage(b[cField], crimeKind === "violent" ? cityAvg : propertyAvg))}.
      {zip && inZip.get(b.beat) ? <><br /><span style={{ color: C.sub }}>Has {plural(inZip.get(b.beat).building_count, "rental property", "rental properties")} in {zip}.</span></> : null}</>;
    if (w) return <><b>Water</b><br />No rentals.</>;
    return null;
  };
  const card = hover ? cardFor(hover.id) : null;

  // The ranked list next to the map, for the layer shown (same behavior as on the other pages).
  let listLabel = "", listItems = [], listIsZip = false;
  if (showRent) {
    listLabel = "Highest typical rent"; listIsZip = true;
    listItems = rents.filter((r) => !rentIsApprox(r.median_rent, r.rent_moe) && (zipHomes.get(r.zip) || 0) >= 500)
      .sort((a, b) => b.median_rent - a.median_rent).slice(0, 5)
      .map((r) => { const m = mostlyText(zipProbs, r.zip, housingKind); return { id: r.zip, title: r.zip, sub: `$${fmt(r.median_rent)} a month${m ? ` · ${kWord}s ${m}` : ""}` }; });
  } else if (showCrime) {
    listLabel = zip ? `Most ${crimeKind} crime around ${zip}` : `Most ${crimeKind} crime`;
    listItems = [...beats].filter((b) => !zip || picked.has(b.beat)).sort((a, b) => Number(b[cField]) - Number(a[cField])).slice(0, 5)
      .map((b) => ({ id: b.beat, title: b.area_name, sub: `${fmt(b[cField])} a year` }));
  } else if (showHousing) {
    listLabel = `Most ${kWord}s`; listIsZip = true;
    listItems = [...rateBy.entries()].filter(([, v]) => v.rate != null).sort((a, b) => b[1].rate - a[1].rate).slice(0, 5)
      .map(([z, v]) => { const m = mostlyText(zipProbs, z, housingKind); return { id: z, title: z, sub: `${fmt1(v.rate)} per 1,000 homes${m ? ` · ${m}` : ""}` }; });
  }
  const flip = hover && hover.pos && hover.pos.x > hover.pos.w - 300;
  const mineRent = zip ? rentBy.get(zip) : null;
  // What the rent colors show (the rent card above has the number).
  const rentAnswer = mineRent
    ? <>{zip} has the amber outline. Darker ZIP codes have higher typical rent.</>
    : <>Darker ZIP codes have higher typical rent. Gray ones have too few renters surveyed.</>;

  return (
    <section className="rh-card" id="map">
      <h3>{showRent ? "What does rent cost?" : "Where are crime and housing problems?"}</h3>
      <p className="rh-answer">{showRent ? rentAnswer : answer}</p>
      <div style={{ display: "grid", gridTemplateColumns: `minmax(0, ${MAP_W}px) minmax(280px, 1fr)`, gap: 20, alignItems: "start" }}>
        <div style={{ position: "relative" }} onMouseLeave={() => setHover(null)}>
          <SafeMap traces={traces} view={view} height={MAP_H} viewKey={`map-${zip || "all"}-${showRent ? "rent" : "near"}-${pick || "nopick"}-${cells.length ? "data" : "wait"}`}
                   ariaLabel={`Map of ${zip ? `ZIP ${zip}` : "Seattle"}: ${showRent ? "typical rent by ZIP code" : showCrime ? "crime by area" : "plain map"}${showDots ? ", with a dot for each rental property with a violation" : showGlow ? ", with a glow where complaints are" : ""}`}
                   onHover={(id, pos) => setHover(id ? { id, pos } : null)}
                   onClick={(id) => {
                     if (String(id).startsWith("dot:")) { const d = byDot.get(id); if (d) goTo("building", buildingGivens(d.building)); return; }
                     const item = String(id).startsWith("zip:") ? String(id).slice(4) : byBeat.has(id) ? id : null;
                     if (item) setPick(item === pick ? "" : item); // details show in the selection panel
                   }} />
          {card && hover.pos ? (
            <div className="rh-hover" style={{ top: Math.min(hover.pos.y + 14, MAP_H - 120), ...(flip ? { right: hover.pos.w - hover.pos.x + 14 } : { left: hover.pos.x + 14 }) }}>{card}</div>
          ) : null}
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <p className="rh-hint">Switch between crime, housing problems and rent. Click an area for details.</p>
          <div>
            <div className="rh-flabel">Color areas by</div>
            <Switch label="Color areas by" value={colorBy} onChange={setColorBy} options={[["crime", "Crime"], ["rent", "Rent"], ["plain", "Plain map"]]} />
            {showCrime ? (
              <div style={{ marginTop: 10 }}>
                <Switch label="Crime" value={crimeKind} onChange={setCrimeKind} options={[["violent", "Violent"], ["property", "Property"]]} />
                <StepLegend colors={C.crimeSteps} ranges={crimeSteps.ranges} fmt={(n) => fmt(n)} unit="a year" />
                <p className="rh-note" style={{ marginTop: 4 }}>{capital(crimeKind)} crimes a year in each area, compared with most of Seattle.</p>
              </div>
            ) : null}
            {showRent ? (
              <div style={{ marginTop: 10 }}>
                <StepLegend colors={C.rentSteps} ranges={rentSteps.ranges} fmt={(n) => `$${fmt(n)}`} unit="a month" />
                {approxZips.length ? <div style={{ marginTop: 6 }}><Swatch color={C.noData} label="Approximate rent (wide margin)" /></div> : null}
                <p className="rh-note" style={{ marginTop: 6 }}>Rent is known per ZIP code, not per property.</p>
              </div>
            ) : null}
          </div>
          <div>
            <div className="rh-flabel">Also show</div>
            <Toggles label="Also show" value={places} onChange={setPlaces} options={[["schools", "Schools"], ["groceries", "Grocery stores"]]} />
            {showSchools || showGroceries ? (
              <div style={{ marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap" }}>
                {showSchools ? <Swatch color={C.school} label="School (public or private)" /> : null}
                {showGroceries ? <Swatch color={C.grocery} label="Grocery store" /> : null}
              </div>
            ) : null}
          </div>
          <div>
            <div className="rh-flabel">Housing problems</div>
            <Switch label="Housing problems" value={showHousing ? "show" : "hide"} onChange={setHouses} options={[["show", "Show"], ["hide", "Hide"]]} />
            {showHousing ? (
              <div style={{ marginTop: 10 }}>
                <Switch label="Housing" value={housingKind} onChange={setHousingKind} options={[["violation", "Violations"], ["complaint", "Complaints"]]} />
                {showDots ? (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 12.5, color: C.text, fontWeight: 600 }}>Dot size: number of violations</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 6, fontSize: 12, color: C.sub }}>
                      {[1, Math.max(2, Math.round(vMax / 3)), Math.max(3, vMax)].filter((n, k, a) => a.indexOf(n) === k).map((n) => (
                        <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <span style={{ width: dotSize(n), height: dotSize(n), borderRadius: "50%", background: C.violation, boxShadow: `0 0 0 1.5px #fff, 0 0 0 2.5px ${C.chromeLine}` }} />{n}
                        </span>
                      ))}
                    </div>
                    <p className="rh-note" style={{ marginTop: 6 }}>One dot per rental property with a violation, {when}. Click a dot to open its record.</p>
                  </div>
                ) : (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ height: 12, width: 240, borderRadius: 3, background: `linear-gradient(90deg, ${rgba(C.complaint, 0.12)}, ${rgba(C.complaintText, 0.6)}, ${rgba(C.violation, 0.9)})` }} />
                    <div style={{ display: "flex", justifyContent: "space-between", width: 240, fontSize: 12, color: C.sub }}>
                      <span>Fewer complaints</span><span>More</span>
                    </div>
                    <p className="rh-note" style={{ marginTop: 6 }}>A glow where complaints at rentals are, {when}. Too many properties for one dot each.</p>
                  </div>
                )}
              </div>
            ) : null}
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {zip ? <Swatch color="transparent" border={C.picked} label={showRent ? `ZIP ${zip}` : `Areas around ${zip}`} /> : null}
            <Swatch color={C.water} label="Water" />
          </div>
          {listItems.length ? (
            <div>
              <div className="rh-flabel">{listLabel}</div>
              <RankedList label={listLabel} items={listItems} isZip={listIsZip} pick={pick} setPick={setPick} setFocus={setFocus} />
            </div>
          ) : null}
          <div className="rh-note" style={{ marginTop: 0 }}>Use + and − to zoom.</div>
        </div>
      </div>
    </section>
  );
}

// ── Buildings ────────────────────────────────────────────────────────────────────────────────
const STEP = 20;
function Buildings({ givens, zip, recent }) {
  const q = useQuery({ query: recent ? "top_buildings_3y" : "top_buildings_all", givens });
  const [shownN, setShownN] = useState(STEP);
  const goTo = useGoTo();
  const rows = q.rows || [];
  const listed = rows.filter((r) => Number(r.violations) > 0 || Number(r.complaints) > 0);
  const open = (b) => goTo("building", buildingGivens(b));
  const capped = listed.length === 300;
  return (
    <section className="rh-card" id="buildings">
      <h3>Which properties have the most violations?</h3>
      <p className="rh-answer">{recent ? "Last 3 years" : "Since 2003"}. Click a property to see its record.</p>
      <FriendlyError errors={[q.error]} what="The list" />
      <table className="rh-table">
        <thead>
          <tr>
            <th className="num" style={{ width: 34 }}>#</th>
            <th>Property</th>
            <th>ZIP</th>
            <th className="num">Homes</th>
            <th className="num" style={{ color: C.violation }}>Violations</th>
            <th className="num" style={{ color: C.complaintText }}>Complaints</th>
            <th className="num">Last violation</th>
          </tr>
        </thead>
        <tbody className={q.loading ? "rh-loading" : undefined}>
          {listed.slice(0, shownN).map((r, i) => (
            <tr key={r.building} className="go" onClick={() => open(r.building)}>
              <td className="num" style={{ color: C.faint }}>{i + 1}</td>
              <td><a className="rh-link" href={buildingHref(r.building)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); open(r.building); }}>{titleAddress(r.building)}</a></td>
              <td>{r.zip_code}</td>
              <td className="num">{fmt(r.units)}</td>
              <td className="num" style={{ color: C.violation, fontWeight: 700 }}>{fmt(r.violations)}</td>
              <td className="num" style={{ color: C.complaintText, fontWeight: 600 }}>{fmt(r.complaints)}</td>
              <td className="num">{r.last_violation ? fmtMonth(r.last_violation) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        {shownN < listed.length ? <button className="rh-more" onClick={() => setShownN((n) => n + STEP)}>Show {STEP} more</button> : null}
        <span className="rh-note" style={{ marginTop: 12 }}>
          {capped ? "Only the top 300 are listed. Search for any other address." : `${plural(listed.length, "property", "properties")} with a complaint or violation.`}
        </span>
      </div>
    </section>
  );
}

// ── About this data ──────────────────────────────────────────────────────────────────────────
function About({ dates }) {
  return (
    <section className="rh-card rh-about">
      <h3>About this data</h3>
      <ul>
        <li><b>Rental properties</b> are all addresses registered as rentals with the City of Seattle. A property is every registration at one address; condo towers register each unit separately. "Homes" are the rental units in them.</li>
        <li><b>Complaints and violations</b> are the city's housing code records since 2003: problems like no heat, mold, leaks or pests, landlord-tenant issues, and buildings found unfit to live in. A record counts for the whole property, even if it was about one unit. Records are matched by address, or by being filed at the same map point (a corner or neighboring address on the same lot).</li>
        <li><b>"Since 2003"</b> includes years before the city recorded landlord-tenant complaints (2016–2017), so older complaint counts are lower.</li>
        <li><b>Per 1,000 homes</b> divides by the number of rental units, so big and small areas compare fairly.</li>
        <li><b>Most common</b> on the violation cards follows the filters (ZIP code, building size, years). Shares are of all violations, including ones without a clear type.</li>
        <li><b>The map's dots</b> are rental properties with at least one violation in the period, one dot each; bigger dots had more violations. They follow the ZIP code, building size and years filters. Complaints are shown as a glow instead: too many properties had one for a dot each. The glow is built from complaints counted in blocks about 250 m (800 ft) wide.</li>
        <li><b>Also show: Grocery stores</b> adds a dot for each store with a grocery food permit from Public Health – Seattle &amp; King County (King County's map data), one per location, inside the city. It may include small markets and convenience stores, and it misses a supermarket whose permit is filed under a café or deli type.</li>
        <li><b>Also show: Schools</b> adds a dot for each school. Schools are from the City of Seattle's map data: Seattle Public Schools buildings in use, public charter schools (counted as public) and private schools. Counts and locations only, with no names or ratings. A school counts for the ZIP code it sits in.</li>
        <li><b>Color areas by</b> shades the police areas by crime, or the ZIP codes by typical rent. "Plain map" shows only the streets.</li>
        <li><b>Building size</b>: houses have 1 rental home, small buildings 2–19, large buildings 20 or more. All registered rentals are homes.</li>
        <li><b>Approximate rent</b>: where the Census margin of error is more than 10% of the rent, the rent shows "± $X (approximate)". These ZIP codes are gray on the rent map and left out of rent rankings.</li>
        <li><b>Typical rent</b> is the median gross rent from the Census Bureau's American Community Survey, {dates ? dates.rent_years : "2020–2024"} (5-year estimates): half of renters pay more, half less, including utilities. It covers all renters, not only people who just moved, so new leases usually cost more. ZIP codes use the Census's ZIP code areas (ZCTAs), which closely match ZIP codes.</li>
        <li><b>Crime</b> is crimes reported to the Seattle Police Department, Dec 2023 – Nov 2026, per year. Not every crime is reported. "Violent" and "property" follow the police department's categories; simple assault, drugs and fraud are in neither.</li>
        <li><b>Ratings for a ZIP code</b> rank Seattle's ZIP codes with 500 or more rental homes from lowest to highest and split them into five equal groups: much lower, lower, about average, higher, much higher. ZIP codes with fewer rental homes show "Not enough data". The three ratings are never added into one score.</li>
        <li><b>Crime ratings</b> use the police areas around the ZIP code. Their crimes a year are divided by the people living there, from the 2020 Census. Downtown has many workers and visitors, so its rate per resident is high. A ZIP code gets a note when one of its police areas has fewer than 6,000 residents and more than twice Seattle's crime per resident (downtown, SODO, the Industrial District, Georgetown).</li>
        <li><b>The violations rating</b> uses violations at rentals in the last 3 years, per 1,000 rental homes.</li>
        <li><b>Your selection</b>, the panel at the top, shows what you picked and how it rates: a ZIP code from the filter, or a ZIP code or area clicked on a map or list. For a ZIP code it shows its main neighborhoods (where most of its rental homes are) and the three ratings. Rent and problem types are on the cards. A problem type in a list or hover needs 10 records in the period; otherwise it says "too few to say".</li>
        <li><b>Crime is counted in the police department's 51 areas, called beats.</b> "Nearby" means the beat a property is in, or for a ZIP code, every beat holding at least 5% of its rentals (or 10 rentals, if that is fewer). Beats don't follow ZIP lines, so a ZIP's area is a bit larger than the ZIP.</li>
        <li><b>Why areas, not dots?</b> The police hide the exact location of about a third of violent crimes, but every report has a beat. Counting by beat leaves none out.</li>
        <li><b>The Seattle average</b> is the average of the 51 land beats. Water beats (harbor patrol) are gray on the map and left out.</li>
        <li><b>Problem types</b> (heat, mold, pests…) are guessed from keywords. Complaint texts aren't shown because they can contain names. Each record links to the city's page.</li>
        <li>No landlord, owner or tenant names are shown. About 3% of ZIP codes were missing and were filled in from nearby rentals.</li>
      </ul>
      <p className="rh-note">
        Sources: Seattle Open Data (Rental Property Registration; Code Complaints and Violations; SPD Crime Data), City of Seattle GIS (police beats), and the U.S. Census Bureau (rent: American Community Survey 2020–2024; population: 2020 Census).
        {dates ? ` Housing records through ${fmtDay(dates.housing_newest_record)}. Crime ${fmtMonth(dates.crime_first_month)} – ${fmtMonth(dates.crime_last_month)}. Updated ${fmtDay(dates.built_on)}.` : ""}
      </p>
    </section>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────────────────────
export default function Dashboard({ givens: rawGivens }) {
  // "Max rent": queries follow the ZIP codes within the budget (shared/budget.jsx).
  const budget = useBudget(rawGivens);
  const givens = budget.givens;
  const zip = selectedZip(rawGivens);
  // ZIPs above the budget, dimmed on the map (a stable list, so the map isn't redrawn on every render).
  const outZips = useMemo(() => (budget.max == null || zip ? NONE : budget.outShapes.map((x) => x.id)), [budget.max, budget.outShapes, zip]);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const datesQ = useQuery({ query: "data_dates" });
  const dates = datesQ.rows && datesQ.rows[0];
  const ovQ = useQuery({ query: "overview", givens });
  const cityQ = useQuery({ query: "city_overview", givens }); // Seattle, with the same building size filter
  const crimeQ = useQuery({ query: "crime_headline", givens });
  const beatsQ = useQuery({ query: "beat_map" });
  const waterQ = useQuery({ query: "water_beats" });
  const zipBeatsQ = useQuery({ query: "zip_beats_selected", givens });
  const byZipQ = useQuery({ query: recent ? "records_by_zip_3y" : "records_by_zip_all", givens });
  const rentQ = useQuery({ query: "rent_zip", givens });
  const rentAllQ = useQuery({ query: "rent_all" });
  const zipShapesQ = useQuery({ query: "zip_shapes_rent" });
  const zipCrimeQ = useQuery({ query: "zip_crime_all" });
  const zipViolQ = useQuery({ query: "zip_violation_rates", givens });
  const [housingKind, setHousingKind] = useUrlState("housing", "violation");
  const zipProbQ = useQuery({ query: recent ? "zip_problems_3y" : "zip_problems_all", givens });
  const zipRent = zip ? (rentQ.rows || []).find((r) => r.zip === zip) : null;
  const seattleRent = dates ? Number(dates.seattle_median_rent) : null;
  const rent = zip ? (zipRent ? Number(zipRent.median_rent) : null) : seattleRent;
  const h = ovQ.rows && ovQ.rows[0];
  const city = cityQ.rows && cityQ.rows[0];
  const crime = crimeQ.rows && crimeQ.rows[0];
  const beats = beatsQ.rows || [];
  const water = waterQ.rows || [];
  const zipBeats = zip ? zipBeatsQ.rows || [] : [];
  const cityAvg = average(beats.map((b) => b.violent_per_year)); // violent crimes a year in the average land area

  // The map's answer, from the data: the point first, at most one comparison.
  let answer = "";
  if (beats.length && h) {
    if (zip) {
      // What the map shows for the ZIP (the cards above have its totals).
      const around = beats.filter((b) => zipBeats.some((z) => z.beat === b.beat)).sort((a, b) => b.violent_per_year - a.violent_per_year)[0];
      answer = <>The amber outline marks the areas around {zip}.{around ? <> Violent crime is highest in <b style={{ color: C.violent }}>{around.area_name}</b>.</> : null}</>;
    } else {
      const zips = (byZipQ.rows || []).slice(0, 2).map((r) => r.zip);
      answer = <>Violent crime is highest downtown.{zips.length === 2 ? <> Violations are most common in <b style={{ color: C.violation }}>{zips[0]} and {zips[1]}</b>.</> : null}</>;
    }
  }

  const filtersBar = <FilterBar givens={rawGivens} size years rent />;
  const errors = [ovQ.error, cityQ.error, crimeQ.error, beatsQ.error, waterQ.error, zipBeatsQ.error, zipCrimeQ.error, zipViolQ.error, zipProbQ.error, rentAllQ.error, zipShapesQ.error];

  return (
    <PageShell current="overview" filtersBar={filtersBar}
               panel={<SelectionPanel givens={rawGivens} budgetLine={budget.line} />}>
      <header>
        <h1>Where should I rent in Seattle?</h1>
        <p className="rh-lead">Check a property's problems and nearby crime before you sign a lease.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a ZIP code or address.", target: "filters" },
        { text: "Check the cards and map.", target: "glance" },
        { text: "Click a property for its full record.", target: "buildings" },
      ]} words={
        <div className="rh-words">
          <div><b><span style={{ color: C.complaintText }}>Complaint</span></b>Someone reported a problem. Not checked yet.</div>
          <div><b><span style={{ color: C.violation }}>Violation</span></b>A city inspector checked and found a problem.</div>
        </div>} />
      <FriendlyError errors={errors} />
      <h2 className="rh-h2" id="glance">At a glance</h2>
      <AtAGlance h={h} city={city} crime={crime} cityAvg={cityAvg} zip={zip} zipBeats={zipBeats} recent={recent}
                 rent={rent} rentMoe={zipRent ? Number(zipRent.rent_moe) : null} seattleRent={seattleRent} rentYears={dates && dates.rent_years}
                 loading={ovQ.loading || crimeQ.loading} probRows={zipProbQ.rows || []} />
      <NeighborhoodMap givens={givens} zip={zip} zipBeats={zipBeats} beats={beats} water={water} recent={recent}
                       cityAvg={cityAvg} answer={answer} rents={rentAllQ.rows || []} zipShapes={zipShapesQ.rows || []}
                       seattleRent={seattleRent} housingKind={housingKind} setHousingKind={setHousingKind}
                       zipRates={zipViolQ.rows || []} zipProbs={zipProbQ.rows || []}
                       zipHomes={new Map((zipCrimeQ.rows || []).map((r) => [r.zip, Number(r.rental_homes)]))}
                       outZips={outZips} />
      <Buildings givens={givens} zip={zip} recent={recent} />
      <About dates={dates} />
    </PageShell>
  );
}
