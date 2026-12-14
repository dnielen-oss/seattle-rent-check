// Shared by every page of "Seattle Rent Check": colors, CSS, the page frame (navy header
// with page tabs, sticky filter bar, centered 1240 px column), number formats, and the cards,
// tiles, verdict box and building search the pages use.
//
// The frame and card style come from my CFPB Consumer Complaints dashboard (shared/ui.jsx there),
// so the portfolio looks consistent; the guidance style comes from its "Should I File?" page.
import React, { useEffect, useRef, useState } from "react";
import { Controls, Given, filters, useGiven, useQuery, useUrlState } from "@malloyyo/dashboard";

// ── Colors: one meaning = one color, everywhere (cards, maps, charts, tables) ───────────────
// Mostly neutral: white cards on very light gray, deep navy for the header and headings, one calm
// accent for links and focus. Bright color only where it means something:
//   crime = purple family, housing problems = green family (violations dark, complaints light),
//   "what you picked" = amber (the Okabe-Ito orange), rent = navy-blue steps.
// Two Seattle-inspired palettes (colors only, no team names or marks), clearly different:
//   P "Puget Sound": cool blues and grays, ice-blue accents, crisp white.
//   E "Evergreen": deep forest green and slate structure on a warm off-white.
// Meaning colors are tuned to each palette but keep their roles (DECISIONS.md #36).
export const PALETTE = "P";
const PALETTES = {
  P: {
    // structure
    header: "#2C5F7C", headerLine: "#244F67", tabText: "#D3E6F0", underline: "#A8DDEB",
    navy: "#1F4E6E", text: "#16232E", sub: "#4D5F6C", faint: "#6A7B87",
    bg: "#FFFFFF", card: "#FFFFFF", border: "#D3E1E9", line: "#E8F0F4", inputBorder: "#8FA7B5",
    chrome: "#E6F2F7", chromeLine: "#BFD8E3", accent: "#1E6E8E", accentSoft: "#E4F3F9",
    // meanings
    violent: "#7E3A86", property: "#B98ABF", propertyText: "#8C4A94", crimeSoft: "#F5EFF6", crimeLight: "#F5EFF6", crimeDark: "#7E3A86",
    violation: "#12735A", complaint: "#6DC4A2", complaintText: "#1A7A5F", housingSoft: "#E5F4EE", violLight: "#CBE8DC",
    rentLight: "#E3F1F7", rentMid: "#6FA8C4", rentDark: "#1F4E6E",
    water: "#D6E6EE", noteText: "#53375A", noteBg: "#F3EDF5", noData: "#DCE4EA", other: "#B5BFC7",
    crimeSteps: ["#F4ECF5", "#DFC2E1", "#C08FC5", "#9A5BA1", "#6B2E73"],
    rentSteps: ["#E3F1F7", "#B5D6E6", "#7FB2CD", "#4A86A8", "#1F4E6E"],
  },
  E: {
    // structure
    header: "#1E3D2F", headerLine: "#18332A", tabText: "#D5E2D9", underline: "#B7CDA4",
    navy: "#24463A", text: "#24302C", sub: "#56605B", faint: "#737B76",
    bg: "#FAF7F0", card: "#FFFDF8", border: "#E2DCCD", line: "#EEE9DD", inputBorder: "#9A9483",
    chrome: "#EFEADF", chromeLine: "#DCD3C0", accent: "#4A6572", accentSoft: "#ECEDE6",
    // meanings: housing moves to teal and crime to wine, so neither blends with the green frame
    violent: "#8E3557", property: "#CB8BA6", propertyText: "#97436A", crimeSoft: "#F8EEF2", crimeLight: "#F8EEF2", crimeDark: "#8E3557",
    violation: "#0E6B78", complaint: "#6CBAC4", complaintText: "#1C7480", housingSoft: "#E4F2F3", violLight: "#C6E3E7",
    rentLight: "#EAE6DB", rentMid: "#8C9A8F", rentDark: "#2F3E46",
    water: "#D7E2DF", noteText: "#5E3448", noteBg: "#F6EDF1", noData: "#E3DED2", other: "#BDB6A6",
    crimeSteps: ["#F8EEF2", "#E8C3D2", "#CC8CA8", "#A9567B", "#7A2B4D"],
    rentSteps: ["#EAE6DB", "#CBCFC2", "#A0AEA3", "#6F8279", "#2F3E46"],
  },
};
export const C = {
  picked: "#E69F00",        // amber: what you picked (ZIP outline, picked list item)
  pickedSoft: "#FFF4DC",
  // verdict box borders (as on "Should I File?")
  good: "#1B7F5B",
  neutral: "#5B6B82",
  none: "#C9A227",
  // rentals (counts with no crime or housing meaning): slate grays
  rentalLight: "#E6E9EF",
  rentalDark: "#34435C",
  school: "#2B3440",         // schools on the map: charcoal dots (no crime, housing or rent meaning)
  sizes: ["#D5DBE4", "#AEB8C7", "#8794A8", "#5F6E86", "#34435C"], // building sizes, small -> large
  ...PALETTES[PALETTE],
};
// "#1D6B45" -> "rgba(29,107,69,0.5)", for see-through map layers in the palette's colors.
export const rgba = (hex, a) => `rgba(${[1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).join(",")},${a})`;

// ── Page CSS ────────────────────────────────────────────────────────────────────────────────
const CSS = `
html, body { background: ${C.bg} !important; color: ${C.text}; margin: 0; }
.rh-page {
  --dash-bg: ${C.bg}; --dash-fg: ${C.text}; --dash-muted: ${C.sub}; --dash-border: ${C.border};
  --dash-accent: ${C.navy}; --dash-control-bg: #fff; --dash-controls-bg: #fff; --dash-panel-bg: #fff;
  --dash-chip-bg: ${C.accentSoft}; --dash-chip-fg: ${C.navy}; --dash-radius: 8px;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: ${C.text}; background: ${C.bg}; min-height: 100vh; font-size: 15px;
}
.rh-sticky { position: sticky; top: 0; z-index: 50; box-shadow: 0 2px 6px rgba(11,37,69,.12); }
.rh-top { background: ${C.header}; color: #fff; border-bottom: 1px solid ${C.headerLine}; }
.rh-top-inner { max-width: 1240px; margin: 0 auto; padding: 0 24px; box-sizing: border-box; display: grid; grid-template-columns: 1fr auto 1fr;
  align-items: stretch; gap: 16px; height: 58px; }
.rh-brand { flex: none; display: flex; align-items: center; font-weight: 700; font-size: 19px; color: #fff; text-decoration: none; white-space: nowrap; }
.rh-brand:hover { text-decoration: underline; }
.rh-tabs { display: flex; min-width: 0; justify-content: center; }
.rh-tab { background: none; border: 0; color: ${C.tabText}; font: inherit; font-size: 15px; padding: 0 12px; display: flex; align-items: center;
  cursor: pointer; border-top: 3px solid transparent; border-bottom: 3px solid transparent; white-space: nowrap; }
.rh-tab:hover { color: #fff; }
.rh-tab[aria-current="page"] { color: #fff; font-weight: 600; border-bottom-color: ${C.underline}; }
.rh-filters { background: ${C.chrome}; border-bottom: 1px solid ${C.chromeLine}; }
/* The controls spread over the bar's full width (aligned with the page column): the ZIP menu and the
   address search grow, the gaps even out, and Clear filters sits at the right end. */
.rh-filters-inner { max-width: 1240px; margin: 0 auto; padding: 12px 24px 14px; box-sizing: border-box; display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; justify-content: space-between; }
.rh-filters-title { align-self: center; font-size: 15px; font-weight: 800; color: ${C.navy}; letter-spacing: .01em; padding-right: 4px; white-space: nowrap; }
/* Bars with every filter (size and years too) need the full width at any screen size: no title there;
   each control has its own label. */
.rh-filters-title.rh-ft-full { display: none; }
.rh-filters-title small { display: block; font-size: 12px; font-weight: 500; color: ${C.sub}; }
.rh-flabel { color: ${C.sub}; margin-bottom: 4px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
.rh-zip { flex: 1 1 110px; min-width: 100px; max-width: 220px; }
.rh-zip:has(.rh-zip-own) { flex-basis: 170px; min-width: 170px; max-width: 240px; }
.rh-zip > * { background: transparent !important; border: 0 !important; margin: 0 !important; padding: 0 !important; width: 100%; }
.rh-zip label { display: flex; flex-direction: column; width: 100%; }
.rh-zip-own { display: flex; flex-direction: column; }
.rh-zip label, .rh-zip .dash-label { color: ${C.sub}; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
.rh-zip select { width: 100%; font-size: 16px; min-width: 100px; min-height: 42px; border: 1px solid ${C.inputBorder} !important; border-radius: 8px !important; padding: 6px 10px; background: #fff; color: ${C.text}; }
.rh-rent { display: flex; flex-direction: column; flex: none; }
.rh-rent select { font-size: 16px; min-width: 96px; min-height: 42px; border: 1px solid ${C.inputBorder}; border-radius: 8px; padding: 6px 10px; background: #fff; color: ${C.text}; }
.rh-clear { all: unset; cursor: pointer; min-height: 42px; box-sizing: border-box; padding: 0 12px; display: inline-flex; align-items: center; border-radius: 8px; white-space: nowrap;
  border: 1px solid ${C.navy}; color: ${C.navy}; background: #fff; font-size: 14px; font-weight: 700; }
.rh-clear:hover { background: ${C.navy}; color: #fff; }
.rh-clear:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
/* "How to use this page": the filter bar's ice blue, a thin border so it reads as its own box, compact. */
.rh-howto { background: ${C.chrome}; border: 1px solid ${C.chromeLine}; border-left: 5px solid ${C.navy}; border-radius: 10px; padding: 10px 18px 10px; }
.rh-howto h2 { margin: 0 0 6px; font-size: 18px; color: ${C.navy}; }
/* 3 equal columns; circle and text top-aligned, each step one line at laptop width */
.rh-howto .rh-steps { display: flex; flex-wrap: wrap; gap: 6px 34px; justify-content: center; }
.rh-howto .rh-steps li { font-size: 16px; font-weight: 600; align-items: flex-start; line-height: 1.35; min-width: 0; gap: 9px; }
.rh-howto .rh-steps li a { padding-top: 3px; }
.rh-howto .rh-steps a { color: ${C.navy}; text-decoration: none; border-bottom: 1px dashed ${C.inputBorder}; }
.rh-howto .rh-steps a:hover, .rh-howto .rh-steps a:focus-visible { border-bottom-style: solid; outline: none; }
.rh-range { font-size: 24px; white-space: nowrap; } /* a rent range ("$1,457 – $1,556") on one line */
.rh-tile .l2 { margin-top: 6px; font-size: 12.5px; color: ${C.sub}; line-height: 1.35; }
.rh-howto .rh-steps li::before { width: 28px; height: 28px; font-size: 15px; background: ${C.navy}; }
.rh-hint { margin: 0; font-size: 13px; color: ${C.sub}; background: ${C.chrome}; border-radius: 6px; padding: 6px 10px; line-height: 1.4; }
.rh-howto .rh-words { display: flex; flex-wrap: wrap; gap: 2px 34px; justify-content: center; margin-top: 8px; padding-top: 6px; border-top-color: ${C.chromeLine}; font-size: 14px; }
.rh-howto .rh-words b { display: inline; margin-right: 6px; font-size: 14px; }
.rh-search { position: relative; flex: 2 1 160px; min-width: 160px; max-width: 400px; }
.rh-search input { width: 100%; box-sizing: border-box; min-height: 42px; font: inherit; font-size: 16px; padding: 6px 12px; border: 1px solid ${C.inputBorder}; border-radius: 8px; color: ${C.text}; background: #fff; }
.rh-search input::placeholder { color: ${C.faint}; }
.rh-results { position: absolute; z-index: 60; top: 100%; left: 0; right: 0; margin-top: 4px; background: #fff; border: 1px solid ${C.border}; border-radius: 8px;
  box-shadow: 0 6px 18px rgba(11,37,69,.15); overflow: hidden; }
.rh-results button { all: unset; box-sizing: border-box; display: flex; justify-content: space-between; gap: 12px; width: 100%; padding: 8px 12px; cursor: pointer; font-size: 14px; }
.rh-results button:hover, .rh-results button:focus { background: ${C.pickedSoft}; }
.rh-results .meta { color: ${C.sub}; font-size: 12px; white-space: nowrap; }
.rh-results .empty { padding: 8px 12px; color: ${C.sub}; font-size: 13px; }
.rh-seg { display: inline-flex; border: 1px solid ${C.inputBorder}; border-radius: 6px; overflow: hidden; }
.rh-seg button { all: unset; cursor: pointer; padding: 6px 12px; font-size: 14px; color: ${C.text}; background: #fff; }
.rh-filters .rh-seg { border-radius: 8px; }
.rh-filters .rh-seg button { padding: 0 11px; min-height: 40px; display: inline-flex; align-items: center; font-size: 14.5px; white-space: nowrap; }
.rh-seg button + button { border-left: 1px solid ${C.inputBorder}; }
.rh-seg button[aria-pressed="true"] { background: ${C.navy}; color: #fff; font-weight: 600; }
.rh-seg button:focus-visible { outline: 2px solid ${C.accent}; outline-offset: -2px; }
.rh-main { max-width: 1240px; margin: 0 auto; padding: 22px 24px 48px; display: grid; gap: 18px; box-sizing: border-box; }
.rh-main h1 { margin: 2px 0 4px; font-size: 32px; line-height: 1.15; color: ${C.navy}; }
.rh-kicker { font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${C.sub}; }
.rh-lead { margin: 0; color: ${C.sub}; font-size: 17px; line-height: 1.45; max-width: 900px; }
.rh-card { background: ${C.card}; border: 1px solid ${C.border}; border-radius: 10px; padding: 18px 20px; min-width: 0; }
.rh-h2 { margin: 6px 0 -6px; font-size: 22px; font-weight: 700; color: ${C.navy}; }
.rh-card h3 { margin: 0 0 4px; font-size: 18px; font-weight: 700; }
.rh-pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
.rh-answer { margin: 0 0 12px; font-size: 15px; color: ${C.text}; line-height: 1.45; }
.rh-note { margin: 8px 0 0; font-size: 13px; color: ${C.sub}; line-height: 1.45; }
.rh-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 0; padding: 0; list-style: none; counter-reset: step; }
.rh-steps li { display: flex; gap: 12px; align-items: flex-start; font-size: 15px; line-height: 1.4; }
.rh-steps li::before { counter-increment: step; content: counter(step); flex: none; width: 30px; height: 30px; border-radius: 50%; background: ${C.navy}; color: #fff;
  display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; }
.rh-words { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-top: 14px; padding-top: 12px; border-top: 1px solid ${C.line}; font-size: 13px; color: ${C.sub}; line-height: 1.4; }
.rh-words b { color: ${C.text}; display: block; font-size: 13px; }
.rh-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; }
.rh-tiles4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.rh-mix { margin-top: 6px; padding-top: 6px; border-top: 1px solid ${C.line}; color: ${C.text}; }
.rh-ratings { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.rh-problems ol { margin: 8px 0 0; padding-left: 20px; font-size: 13.5px; line-height: 1.45; }
.rh-problems li { margin-bottom: 6px; }
.rh-rating { background: ${C.card}; border: 1px solid ${C.border}; border-top: 5px solid; border-radius: 10px; padding: 14px 18px 12px; }
.rh-rating-q { font-size: 14px; font-weight: 700; color: ${C.text}; }
.rh-rating-v { font-size: 26px; font-weight: 800; line-height: 1.15; margin-top: 6px; }
.rh-rating-sub { font-size: 13px; color: ${C.sub}; }
.rh-scale { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; margin-top: 10px; }
.rh-scale span { height: 8px; border-radius: 2px; }
.rh-scale-ends { display: flex; justify-content: space-between; font-size: 11px; color: ${C.sub}; margin-top: 3px; }
.rh-rating-line { font-size: 13.5px; margin-top: 8px; }
.rh-sel { background: ${C.card}; border-bottom: 1px solid ${C.border}; }
.rh-sel.slim .rh-sel-inner { padding: 7px 24px; align-items: baseline; gap: 6px 12px; flex-wrap: wrap; font-size: 14px; color: ${C.sub}; }
/* Max rent: the ZIP codes within the budget as buttons (rent = navy), cheapest first. */
.rh-budget-zips { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.rh-budget-zips button { all: unset; cursor: pointer; box-sizing: border-box; padding: 3px 11px; border: 1px solid ${C.rentDark}; border-radius: 999px; background: #fff;
  color: ${C.rentDark}; font-size: 13.5px; line-height: 1.5; white-space: nowrap; }
.rh-budget-zips button:hover { background: ${C.rentDark}; color: #fff; }
.rh-budget-zips button:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.rh-budget-zips small { font-size: 11.5px; opacity: .85; }
.rh-sel-inner { max-width: 1240px; margin: 0 auto; padding: 10px 24px; box-sizing: border-box; display: flex; gap: 22px; align-items: flex-start; }
.rh-sel-head { flex: 0 0 210px; min-width: 0; }
.rh-sel-mid { flex: 0 0 auto; display: grid; gap: 8px; min-width: 0; }
.rh-sel-mid.rh-sel-area { display: flex; flex-wrap: wrap; gap: 8px 22px; flex: 1 1 auto; }
.rh-zillow-btn { display: block; box-sizing: border-box; width: 100%; text-align: center; padding: 7px 12px; border-radius: 8px;
  border: 1px solid ${C.accent}; background: ${C.accentSoft}; color: ${C.accent}; font-size: 15px; font-weight: 700; text-decoration: none; }
.rh-zillow-btn:hover { background: ${C.accent}; color: #fff; }
.rh-zillow-btn:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.rh-sel-near-col { flex: 0 1 auto; display: grid; gap: 8px; align-content: start; padding-left: 22px; border-left: 1px solid ${C.line}; min-width: 0; }
.rh-sel-vs { font-size: 13px; font-weight: 600; color: ${C.sub}; }
.rh-sel-k { font-size: 11.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: ${C.sub}; }
.rh-sel-title { font-size: 20px; font-weight: 800; color: ${C.navy}; line-height: 1.2; margin-top: 2px; }
.rh-sel-sub { font-size: 13px; color: ${C.sub}; line-height: 1.35; }
.rh-sel-near { font-size: 13px; color: ${C.text}; margin-top: 4px; }
.rh-sel-box { font-size: 13.5px; line-height: 1.4; min-width: 0; }
.rh-sel-ratings { display: grid; grid-template-columns: repeat(3, minmax(96px, auto)); column-gap: 16px; row-gap: 4px; }
.rh-sel-v { font-size: 15px; font-weight: 800; line-height: 1.25; }
.rh-scale-sm { margin-top: 4px; width: 92px; gap: 2px; }
.rh-scale-sm span { height: 5px; }
.rh-sel-note { grid-column: 1 / -1; font-size: 12.5px; color: ${C.noteText}; background: ${C.noteBg}; border-radius: 6px; padding: 3px 8px; }
.rh-sel-prompt { grid-column: 1 / -1; font-size: 13px; color: ${C.sub}; max-width: 330px; }
.rh-sel-probs ol { margin: 2px 0 0; padding-left: 18px; }
.rh-sel-probs li { margin: 0; }
.rh-nearby { display: grid; gap: 8px; font-size: 14.5px; }
.rh-nearby .rh-zillow { font-size: 14.5px; }
.rh-zillow { display: inline-block; margin-top: 4px; font-size: 13px; font-weight: 600; color: ${C.accent}; }
.rh-sel-toggle { margin-left: auto; flex: 0 0 auto; background: none; border: 1px solid ${C.chromeLine}; border-radius: 6px; padding: 3px 10px; font-size: 12.5px; color: ${C.navy}; cursor: pointer; }
.rh-sel.closed .rh-sel-inner { padding: 6px 24px; }
.rh-sel.closed .rh-sel-sub { display: inline; margin-left: 8px; }
.rh-sel.closed .rh-sel-title { display: inline; font-size: 16px; }
.rh-sel.closed .rh-sel-head { flex: 1 1 auto; }
.rh-steplegend { display: grid; gap: 3px; margin-top: 8px; font-size: 13px; color: ${C.text}; }
.rh-step { display: flex; align-items: center; gap: 8px; }
.rh-step-box { width: 22px; height: 14px; border-radius: 3px; border: 1px solid rgba(0,0,0,.12); flex: none; }
.rh-step b { font-weight: 600; }
.rh-ranked { list-style: none; counter-reset: rk; margin: 4px 0 0; padding: 0; font-size: 14px; }
.rh-ranked li { counter-increment: rk; border-radius: 6px; margin: 0 0 2px; }
.rh-ranked li > button:first-child { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 22px 1fr; column-gap: 2px; width: 100%;
  padding: 4px 6px; border-radius: 6px; cursor: pointer; line-height: 1.4; }
.rh-ranked li > button:first-child::before { content: counter(rk) "."; color: ${C.sub}; grid-row: span 2; }
.rh-ranked li:hover > button:first-child, .rh-ranked li > button:first-child:focus-visible { background: ${C.accentSoft}; outline: none; }
.rh-ranked li.on > button:first-child { background: ${C.pickedSoft}; box-shadow: inset 3px 0 0 ${C.picked}; }
.rh-ranked-t { font-weight: 700; }
.rh-ranked-s { color: ${C.sub}; font-size: 13px; grid-column: 2; }
.rh-ranked-link { all: unset; cursor: pointer; display: inline-block; margin: 2px 0 6px 30px; font-size: 13px; font-weight: 600; color: ${C.accent}; text-decoration: underline; }
.rh-pinned { top: 12px; left: 12px; pointer-events: none; box-shadow: 0 2px 10px rgba(0,0,0,.18); border-left: 4px solid ${C.picked}; }
.rh-rating-note { margin-top: 8px; font-size: 12.5px; line-height: 1.35; color: ${C.noteText}; background: ${C.noteBg}; border-radius: 6px; padding: 6px 8px; }
.rh-how { margin-top: 8px; font-size: 13px; color: ${C.sub}; }
.rh-how summary { cursor: pointer; color: ${C.navy}; font-weight: 600; }
.rh-how[open] summary { margin-bottom: 4px; }
.rh-tile { background: ${C.card}; border: 1px solid ${C.border}; border-radius: 10px; padding: 14px 16px; border-top: 4px solid ${C.border}; }
.rh-tile .q { font-size: 13px; color: ${C.sub}; font-weight: 600; }
.rh-tile .v { font-size: 36px; font-weight: 800; line-height: 1.1; margin: 6px 0 2px; font-variant-numeric: tabular-nums; }
.rh-tile .v small { font-size: 16px; font-weight: 600; color: ${C.sub}; margin-left: 4px; }
.rh-tile .l { font-size: 14px; color: ${C.text}; line-height: 1.4; margin-top: 4px; }
.rh-tile .c { font-size: 12.5px; color: ${C.sub}; margin-top: 6px; line-height: 1.35; }
.rh-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.rh-table th { text-align: left; font-weight: 600; font-size: 12px; color: ${C.sub}; padding: 8px 10px; border-bottom: 1px solid ${C.border}; white-space: nowrap; }
.rh-table td { padding: 9px 10px; border-bottom: 1px solid ${C.line}; vertical-align: top; }
.rh-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.rh-table tr.go { cursor: pointer; }
.rh-table tr.go:hover td { background: ${C.pickedSoft}; }
.rh-link { all: unset; cursor: pointer; color: ${C.navy}; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.rh-link:hover { color: ${C.accent}; }
a.rh-ext { color: ${C.navy}; }
.rh-more { all: unset; cursor: pointer; margin-top: 12px; display: inline-block; padding: 8px 16px; border: 1px solid ${C.inputBorder}; border-radius: 6px; font-size: 14px; color: ${C.navy}; font-weight: 600; }
.rh-more:hover { background: ${C.accentSoft}; }
.rh-verdict { background: ${C.card}; border: 1px solid ${C.border}; border-left: 6px solid ${C.neutral}; border-radius: 10px; padding: 18px 24px; }
.rh-verdict.good { border-left-color: ${C.good}; }
.rh-verdict.none { border-left-color: ${C.none}; }
.rh-verdict h2 { margin: 0 0 6px; font-size: 28px; font-weight: 800; line-height: 1.2; }
.rh-verdict.good h2 { color: #146C4C; }
.rh-verdict.none h2 { color: #7A5300; }
.rh-verdict p { margin: 0; font-size: 16px; line-height: 1.45; }
.rh-friendly { background: ${C.card}; border: 1px solid ${C.border}; border-left: 6px solid ${C.none}; border-radius: 10px; padding: 10px 16px; font-size: 14px; }
.rh-about { font-size: 13.5px; color: ${C.sub}; line-height: 1.5; scroll-margin-top: 270px; }
.rh-about-sum { margin: 2px 0 10px; font-size: 14px; color: ${C.text}; max-width: 880px; }
.rh-about-toggle { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 8px;
  border: 1px solid ${C.navy}; color: ${C.navy}; background: #fff; font-size: 14px; font-weight: 700; }
.rh-about-toggle:hover { background: ${C.navy}; color: #fff; }
.rh-about-toggle:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.rh-about-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 6px 28px; margin-top: 12px; }
.rh-about-group h4 { margin: 8px 0 0; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: ${C.navy}; }
.rh-sel-how { display: inline-block; margin-top: 4px; font-size: 12.5px; color: ${C.accent}; }
.rh-about h3 { font-size: 16px; color: ${C.text}; }
.rh-about ul { margin: 6px 0 0; padding-left: 18px; }
.rh-about li { margin: 4px 0; }
.rh-hover { position: absolute; z-index: 20; background: #fff; border: 1px solid ${C.border}; border-radius: 8px; box-shadow: 0 4px 14px rgba(11,37,69,.18);
  padding: 9px 12px; font-size: 13px; line-height: 1.45; color: ${C.text}; pointer-events: none; width: max-content; max-width: 280px; }
.rh-hover b { font-size: 14px; }
.rh-key { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: ${C.text}; }
.rh-swatch { display: inline-block; width: 14px; height: 14px; border-radius: 3px; flex: none; }
.rh-loading { opacity: .55; transition: opacity .2s; }
/* Small laptops (about 1024 px): keep the filters on one row. The "Filter this page" label goes
   (each control has its own label), the search and buttons get a little narrower. */
/* The size buttons are long ("Small apartments"): drop the bar's title before anything wraps. */
@media (max-width: 1340px) and (min-width: 1121px) {
  .rh-filters-title { display: none; }
  .rh-filters .rh-seg button { padding: 0 10px; }
}
@media (max-width: 1120px) and (min-width: 901px) {
  .rh-filters-inner { padding: 10px 14px 12px; gap: 8px; }
  .rh-filters-title { display: none; }
  .rh-search { flex: 0 1 140px; min-width: 112px; }
  .rh-search .rh-flabel, .rh-search label { white-space: nowrap; }
  .rh-filters .rh-seg button { padding: 0 6px; font-size: 13.5px; }
  .rh-zip select { min-width: 84px; }
  .rh-clear { padding: 0 9px; font-size: 13.5px; }
}
/* Phones: the header, filters and panel scroll away instead of covering the page; cards stack. */
@media (max-width: 640px) {
  .rh-sticky { position: static; }
  .rh-main .rh-tiles, .rh-main .rh-tiles4 { grid-template-columns: 1fr; }
}
@media (max-width: 900px) {
  .rh-steps, .rh-words { grid-template-columns: 1fr; }
  .rh-tiles { grid-template-columns: 1fr 1fr; }
  .rh-ratings { grid-template-columns: 1fr; }
  .rh-sel-inner { flex-wrap: wrap; gap: 10px 18px; }
  .rh-sel-head { flex-basis: 100%; }
  .rh-sel-mid { flex: 1 1 100%; }
  .rh-sel-near-col { flex: 1 1 100%; padding-left: 0; border-left: 0; grid-template-columns: repeat(2, auto); justify-content: start; column-gap: 28px; }
  .rh-howto .rh-steps { flex-direction: column; gap: 6px; }
  .rh-tiles4 { grid-template-columns: 1fr 1fr; }
  .rh-pair { grid-template-columns: minmax(0, 1fr); }
}
`;

// ── Pages and navigation ─────────────────────────────────────────────────────────────────────
// The tabs in the navy header. The building page is opened from a building, not from a tab.
export const PAGES = [
  { slug: "overview", label: "Where to Rent" },
  { slug: "rentals", label: "Rentals" },
  { slug: "housing", label: "Housing Problems" },
  { slug: "crime", label: "Crime" },
];
const GIVEN_NAMES = ["ZIP", "BUILDING"];

// Open another page with filters set, through the same "navigate" message malloyyo's own drill
// links use. Works in `malloyyo dashboard dev` and in the built site (as on the CFPB dashboard).
// keep: carry the current ZIP along. extra: givens to set, e.g. { BUILDING: filters.oneOf(b) }.
export function useGoTo() {
  const zip = useGiven("ZIP").value;
  return (slug, extra = {}, keep = true) => {
    const givens = {};
    if (keep && zip) givens.ZIP = String(zip);
    for (const [k, v] of Object.entries(extra)) if (v) givens[k] = String(v);
    window.parent.postMessage({ type: "navigate", dashboard: slug, givens }, "*");
  };
}
// A building's page: the same address `# drill { to=[building] }` would open.
export const buildingGivens = (b) => ({ BUILDING: filters.oneOf(String(b)) });
export const buildingHref = (b) => `building.html?${encodeURIComponent("$BUILDING")}=${encodeURIComponent(filters.oneOf(String(b)))}`;

function Tabs({ current }) {
  const goTo = useGoTo();
  return (
    <nav className="rh-tabs" aria-label="Pages">
      {PAGES.map((p) => (
        <button key={p.slug} className="rh-tab" aria-current={p.slug === current ? "page" : undefined}
                onClick={() => p.slug !== current && goTo(p.slug)}>{p.label}</button>
      ))}
    </nav>
  );
}

// The page frame: navy header with tabs, a sticky white bar with the filters, then the content.
export function PageShell({ current, filtersBar, panel, children, footer }) {
  const goTo = useGoTo();
  return (
    <div className="rh-page">
      <style>{CSS}</style>
      <div className="rh-sticky">
        <div className="rh-top"><div className="rh-top-inner">
          <a className="rh-brand" href="overview.html" onClick={(e) => { e.preventDefault(); goTo("overview", {}, false); }}>Seattle Rent Check</a>
          <Tabs current={current} />
          <span aria-hidden="true" />
        </div></div>
        {filtersBar ? <div className="rh-filters"><div className="rh-filters-inner">{filtersBar}</div></div> : null}
        {panel}
      </div>
      <main className="rh-main">
        {children}
        {footer}
      </main>
    </div>
  );
}

// The filter bar on every page: "Filter this page", the ZIP menu, address search, and (where the page
// counts rentals or housing problems) building size and the years switch, plus "Clear filters".
// Clearing resets ZIP, size, years and the search box; maps then zoom back to all of Seattle.
const SIZE_OPTIONS = [["", "All"], ["Houses (1 home)", "Houses"], ["Small apartment buildings (2–19 homes)", "Small apartments"], ["Large apartment buildings (20+ homes)", "Large apartments"]];
export function FilterBar({ givens, size = false, years = false, rent = false, extra = null }) {
  const zipG = useGiven("ZIP"), sizeG = useGiven("SIZE");
  const [yearsV, setYears] = useUrlState("years", "3");
  const [pickV, setPick] = useUrlState("pick", ""); // an item picked in a map's list (shared/ranked.jsx)
  const [maxrent, setMaxrent] = useUrlState("maxrent", "any"); // "Max rent" budget (shared/budget.jsx)
  const [searchKey, setSearchKey] = useState(0);
  // the filter escapes spaces and brackets ("Large\ apartment\ …"): drop the backslashes to match
  const sizeNow = SIZE_OPTIONS.find(([v]) => v && String(sizeG.value || "").replace(/\\/g, "").includes(v.split(" (")[0]));
  const anySet = !!(zipG.value || sizeG.value || yearsV !== "3" || pickV || (maxrent && maxrent !== "any"));
  const clear = () => { zipG.set(""); sizeG.set(""); setYears("3"); setPick(""); setMaxrent("any"); setSearchKey((k) => k + 1); };
  return (
    <>
      <div className={`rh-filters-title${size && years ? " rh-ft-full" : ""}`}>Filter this page<small>Pick one or more</small></div>
      {extra}
      {rent && maxrent && maxrent !== "any" ? <BudgetZipFilter max={Number(maxrent)} /> : <ZipFilter />}
      <BuildingSearch key={searchKey} givens={givens} />
      {size ? (
        <div>
          <div className="rh-flabel">Building size</div>
          <Switch label="Building size" value={sizeNow ? sizeNow[0] : ""}
                  onChange={(v) => sizeG.set(v ? filters.oneOf(v) : "")} options={SIZE_OPTIONS} />
        </div>
      ) : null}
      {years ? (
        <div>
          <div className="rh-flabel">Years</div>
          <Switch label="Years" value={yearsV} onChange={setYears} options={[["3", "Last 3 years"], ["all", "Since 2003"]]} />
        </div>
      ) : null}
      {rent ? (
        <label className="rh-rent">
          <span className="rh-flabel">Max rent</span>
          <select value={maxrent || "any"} onChange={(e) => setMaxrent(e.target.value)} aria-label="Max rent (typical rent in the ZIP code)">
            {[["any", "Any"], ["1500", "$1,500"], ["1750", "$1,750"], ["2000", "$2,000"], ["2250", "$2,250"], ["2500", "$2,500"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      ) : null}
      <button className="rh-clear" onClick={clear} aria-disabled={!anySet}>Clear filters</button>
    </>
  );
}
// The building size picked in the filter, as plain text ("Houses"), or null.
export function selectedSize(givens) {
  const v = String((givens && givens.SIZE) || "").replace(/\\/g, "");
  const hit = SIZE_OPTIONS.find(([o]) => o && v.includes(o.split(" (")[0]));
  return hit ? hit[1].toLowerCase() === "houses" ? "houses" : `${hit[1].split(" ")[0].toLowerCase()} apartment buildings` : null;
}

// The ZIP menu while a max rent is set: ZIP codes within the budget first (cheapest first, with their
// typical rent), then the ones over it, grayed out and marked "Over budget" (still selectable: a ZIP
// picked here always wins over the budget). Needs budget_rents in the page's .malloy (shared/budget.jsx).
function BudgetZipFilter({ max }) {
  const zipG = useGiven("ZIP");
  const q = useQuery({ query: "budget_rents" });
  const all = (q.rows || []).map((r) => ({ zip: r.zip, rent: r.median_rent == null ? null : Number(r.median_rent), approx: !!r.rent_is_approximate }))
    .sort((a, b) => (a.rent ?? 1e9) - (b.rent ?? 1e9) || a.zip.localeCompare(b.zip));
  const fits = all.filter((r) => r.rent != null && r.rent <= max), over = all.filter((r) => !(r.rent != null && r.rent <= max));
  const now = selectedZip({ ZIP: zipG.value }) || "";
  const text = (r) => `${r.zip} · ${r.rent == null ? "no rent data" : `$${fmt(r.rent)}`}${r.approx ? " approx." : ""}`;
  return (
    <div className="rh-zip"><div className="rh-zip-own">
      <div className="rh-flabel">ZIP code</div>
      <select value={now} onChange={(e) => zipG.set(e.target.value)} aria-label="ZIP code (with typical rent)">
        <option value="">All within budget</option>
        {now && !all.some((r) => r.zip === now) ? <option value={now}>{now}</option> : null}
        <optgroup label={`At or under $${fmt(max)}`}>
          {fits.map((r) => <option key={r.zip} value={r.zip}>{text(r)}</option>)}
        </optgroup>
        <optgroup label="Over budget">
          {over.map((r) => <option key={r.zip} value={r.zip} style={{ color: C.faint }}>{text(r)} · Over budget</option>)}
        </optgroup>
      </select>
    </div></div>
  );
}

// The ZIP menu (malloyyo's own control, restyled).
export function ZipFilter() {
  return (
    <div className="rh-zip"><Controls><Given name="ZIP" label="ZIP code" /></Controls></div>
  );
}

// Type part of an address; matching buildings appear below; click one to open its page.
// Spelled-out street words are shortened the way the city writes addresses ("80th Street" -> "80TH ST").
const WORDS = { STREET: "ST", AVENUE: "AVE", PLACE: "PL", BOULEVARD: "BLVD", DRIVE: "DR", COURT: "CT", ROAD: "RD", LANE: "LN",
  TERRACE: "TER", PARKWAY: "PKWY", NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", NORTHEAST: "NE", NORTHWEST: "NW", SOUTHEAST: "SE", SOUTHWEST: "SW" };
const normalize = (s) => s.toUpperCase().replace(/[.,#]/g, " ").split(/\s+/).filter(Boolean).map((w) => WORDS[w] || w).join(" ");

export function BuildingSearch({ givens }) {
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const goTo = useGoTo();
  useEffect(() => { const t = setTimeout(() => setTyped(normalize(text)), 250); return () => clearTimeout(t); }, [text]);
  const ready = typed.length >= 3;
  const q = useQuery(ready ? { query: "building_search", givens: { ...givens, BUILDING_SEARCH: filters.contains(typed) } } : { skip: true });
  const rows = ready ? q.rows || [] : [];
  const pick = (b) => { setOpen(false); goTo("building", buildingGivens(b)); };
  return (
    <div className="rh-search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <div className="rh-flabel">Search an address</div>
      <input type="search" value={text} placeholder="e.g. 720 N 80th St" aria-label="Search an address"
             onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
             onKeyDown={(e) => { if (e.key === "Enter" && rows[0]) pick(rows[0].building); if (e.key === "Escape") setOpen(false); }} />
      {open && ready ? (
        <div className="rh-results" role="listbox">
          {q.loading && !rows.length ? <div className="empty">Searching…</div>
            : rows.length === 0 ? <div className="empty">No rental property found for “{text}”.</div>
            : rows.map((r) => (
              <button key={r.building} role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r.building)}>
                <span>{titleAddress(r.building)}</span>
                <span className="meta">{r.zip_code} · {fmt(r.units)} home{Number(r.units) === 1 ? "" : "s"}</span>
              </button>
            ))}
        </div>
      ) : null}
    </div>
  );
}

// A two- or three-way switch.
// On/off buttons for extra map layers (several can be on): value is a comma list like "schools".
export function Toggles({ label, value, options, onChange }) {
  const on = new Set(String(value || "").split(",").filter(Boolean));
  const flip = (v) => { const n = new Set(on); n.has(v) ? n.delete(v) : n.add(v); onChange(options.map(([k]) => k).filter((k) => n.has(k)).join(",")); };
  return (
    <div role="group" aria-label={label} className="rh-seg">
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={on.has(v)} onClick={() => flip(v)}>{on.has(v) ? "✓ " : ""}{text}</button>
      ))}
    </div>
  );
}

// "About this data": collapsed to a heading, a short summary and a "Show all details" button.
// Opens by itself for a link to #about (e.g. "How is this rated?") or a page opened at #about.
export const ABOUT_SUMMARY = "Numbers come from official City of Seattle, King County and U.S. Census data (supermarkets: OpenStreetMap). Complaints are reports the city hasn't checked; violations are problems a city inspector found. Crime is counted by police area.";
export function AboutBox({ title = "About this data", summary = ABOUT_SUMMARY, groups, footer = null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const show = () => { setOpen(true); setTimeout(() => ref.current && ref.current.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
    if (window.location.hash === "#about") show();
    const onHash = () => { if (window.location.hash === "#about") show(); };
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href="#about"]') : null;
      if (a) { e.preventDefault(); show(); }
    };
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => { window.removeEventListener("hashchange", onHash); document.removeEventListener("click", onClick); };
  }, []);
  return (
    <section className="rh-card rh-about" id="about" ref={ref}>
      <h3>{title}</h3>
      <p className="rh-about-sum">{summary}</p>
      <button type="button" className="rh-about-toggle" aria-expanded={open} aria-controls="about-details" onClick={() => setOpen((o) => !o)}>
        {open ? "Hide details" : "Show all details"}
      </button>
      {open ? (
        <div id="about-details">
          <div className="rh-about-groups">
            {groups.map((g) => (
              <div className="rh-about-group" key={g.title}>
                <h4>{g.title}</h4>
                <ul>{g.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
              </div>
            ))}
          </div>
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export function Switch({ label, value, options, onChange }) {
  return (
    <div role="group" aria-label={label} className="rh-seg">
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

// ── Friendly errors ──────────────────────────────────────────────────────────────────────────
// Visitors never see raw error text; the details go to the browser console for me.
export function FriendlyError({ errors, what = "Some numbers" }) {
  const list = (errors || []).filter(Boolean);
  useEffect(() => { for (const e of list) console.error("[dashboard]", e); }, [list.map(String).join("|")]);
  if (!list.length) return null;
  return <div className="rh-friendly" role="status">{what} didn't load. Please reload the page.</div>;
}

// ── Formats ──────────────────────────────────────────────────────────────────────────────────
export const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
// Rent with its margin, from a rents row: a ZIP the model marks rent_is_approximate (margin of error
// over 10% of its rent) shows "± $X (approximate)" (DECISIONS.md #31, #51).
export const rentText = (r) => (!r || r.median_rent == null ? "–"
  : r.rent_is_approximate ? `$${fmt(r.median_rent)} ± $${fmt(r.rent_moe)} (approximate)` : `$${fmt(r.median_rent)}`);
export const fmt1 = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
// Per 1,000 homes (rental units), rounded: one decimal below 1 ("0.4"), whole numbers above ("3", "53").
export const per1000 = (count, units) => {
  if (!units) return "–";
  const v = (Number(count) * 1000) / Number(units);
  return v > 0 && v < 1 ? fmt1(v) : fmt(v);
};
// Round a large number for a short label: 202,691 -> "203,000", 37,674 -> "38,000", 4,711 -> "4,700".
export const rounded = (n) => {
  const v = Number(n);
  if (n == null || Number.isNaN(v)) return "–";
  if (v >= 10000) return fmt(Math.round(v / 1000) * 1000);
  if (v >= 1000) return fmt(Math.round(v / 100) * 100);
  if (v >= 100) return fmt(Math.round(v / 10) * 10); // 608 -> "610"
  return fmt(v);
};
// "2 in 100", "less than 1 in 100", "about 1 in 3"
export function inHundred(part, whole) {
  if (!whole) return "–";
  const p = (100 * Number(part)) / Number(whole);
  if (p > 0 && p < 0.5) return "less than 1";
  return fmt(p);
}
export function toDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v;
  return new Date(String(v).slice(0, 10) + "T00:00:00Z");
}
export const fmtDay = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "–");
export const fmtMonth = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }) : "–");
// The first day of the 3-year window, as "Dec 2023".
export const since3y = (builtOn) => {
  const d = toDate(builtOn);
  if (!d) return "the last 3 years";
  return new Date(Date.UTC(d.getUTCFullYear() - 3, d.getUTCMonth(), 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
};
// "720 N 80TH ST" -> "720 N 80th St" (directions stay capitals)
const KEEP = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);
export const titleAddress = (s) => String(s || "").split(" ").map((w) =>
  KEEP.has(w) ? w : /^\d+(ST|ND|RD|TH)$/.test(w) ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase()).join(" ");
export const plural = (n, one, many) => `${fmt(n)} ${Number(n) === 1 ? one : many || one + "s"}`;

// The ZIP filter's value as plain text ("98103"), or null for all of Seattle.
export function selectedZip(givens) {
  const v = givens && givens.ZIP;
  if (!v) return null;
  const s = String(v).replace(/^\s*f?['"]?|['"]?\s*$/g, "");
  return s || null;
}
// The median of a list of numbers.
export const median = (xs) => {
  const s = xs.map(Number).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// A value next to the Seattle average, in words: "about half the Seattle average",
// "about the Seattle average", "about 3 times the Seattle average".
export function vsAverage(value, avg) {
  if (value == null || !avg) return "";
  const r = Number(value) / Number(avg);
  if (r >= 0.85 && r <= 1.15) return "about the Seattle average";
  if (r < 0.85) {
    if (r < 0.15) return "far below the Seattle average";
    const parts = [[0.25, "a quarter of"], [1 / 3, "a third of"], [0.5, "half"], [2 / 3, "two-thirds of"], [0.75, "three-quarters of"]];
    const [, words] = parts.reduce((best, p) => (Math.abs(p[0] - r) < Math.abs(best[0] - r) ? p : best));
    return `about ${words} the Seattle average`;
  }
  if (r < 1.35) return "a bit above the Seattle average";
  if (r < 1.75) return "about 1.5 times the Seattle average";
  return `about ${Math.round(r)} times the Seattle average`;
}
// Supermarket distance, worked out in the data build: "0.4 miles" (one decimal; under 0.1 says so).
export const milesText = (m) => (m == null ? "–" : Number(m) < 0.05 ? "under 0.1 miles" : `${Number(m).toFixed(1)} miles`);
export const capital = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// ── Small pieces ─────────────────────────────────────────────────────────────────────────────
// A number tile: the question, the big number, what it means, and a comparison line.
// Every card has the same three parts: what is counted (q), the big number, and one plain line.
// line2: an optional second, smaller line (e.g. "Most common: Mold, leaks & moisture (30%), then …").
export function Tile({ q, value, unit, line, line2, color, loading }) {
  return (
    <div className={"rh-tile" + (loading ? " rh-loading" : "")} style={{ borderTopColor: color || C.border }}>
      <div className="q">{q}</div>
      <div className="v" style={{ color: color || C.text }}>{value}{unit ? <small>{unit}</small> : null}</div>
      {line ? <div className="l">{line}</div> : null}
      {line2 ? <div className="l2">{line2}</div> : null}
    </div>
  );
}

// "How to use this page": numbered steps, each a link that scrolls to its section (below the pinned
// header, filter bar and selection panel). steps: [{ text, target }] (target = a section id, or
// "filters" for the filter bar, which focuses the ZIP menu). words: optional extra row.
export function HowTo({ steps, words = null }) {
  const go = (e, target) => {
    e.preventDefault();
    if (target === "filters") {
      const sel = document.querySelector(".rh-zip select, .rh-zip input");
      if (sel) sel.focus();
      return;
    }
    const el = document.getElementById(target);
    if (!el) return;
    const pinned = document.querySelector(".rh-sticky");
    const y = el.getBoundingClientRect().top + window.scrollY - (pinned ? pinned.getBoundingClientRect().height : 0) - 12;
    window.scrollTo({ top: y, behavior: "smooth" });
  };
  return (
    <section className="rh-howto" aria-label="How to use this page">
      <h2>How to use this page</h2>
      <ol className="rh-steps">
        {steps.map((s) => <li key={s.target}><a href={`#${s.target}`} onClick={(e) => go(e, s.target)}>{s.text}</a></li>)}
      </ol>
      {words}
    </section>
  );
}

export function Swatch({ color, label, border }) {
  return <span className="rh-key"><span className="rh-swatch" style={{ background: color, border: border ? `2px solid ${border}` : undefined }} />{label}</span>;
}
