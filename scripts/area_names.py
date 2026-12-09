"""Name each police beat after the neighborhood(s) it covers (Neighborhood Map Atlas, City of Seattle).

Rule: the sub-neighborhood covering most of the beat, plus the second one when it covers at least
half as much ("Fremont & West Woodland"). When the beat's main district is a name renters know
(Downtown, Capitol Hill, ...) and differs, it goes first: "Downtown / International District".
Names that would repeat get their next neighborhood added, so every name is unique.
Water beats (H1-H3, 99) are named "Water".
"""
import duckdb

KNOWN_DISTRICTS = {"Downtown", "Capitol Hill", "Queen Anne", "West Seattle", "Beacon Hill", "Central Area",
                   "Magnolia", "Lake City", "Northgate", "University District", "Rainier Valley", "Delridge", "Ballard"}
WATER = {"H1", "H2", "H3", "99"}


def area_names(con: duckdb.DuckDBPyConnection, beats_geojson: str, hoods_geojson: str) -> dict[str, str]:
    rows = con.sql(f"""
    WITH b AS (SELECT beat, ST_MakeValid(geom) geom FROM ST_Read('{beats_geojson}')),
         n AS (SELECT L_HOOD, S_HOOD, ST_MakeValid(geom) geom FROM ST_Read('{hoods_geojson}'))
    SELECT b.beat, n.L_HOOD, n.S_HOOD, ST_Area(ST_Intersection(b.geom, n.geom)) a
    FROM b JOIN n ON ST_Intersects(b.geom, n.geom)
    ORDER BY b.beat, a DESC""").fetchall()
    by_beat: dict[str, list] = {}
    for beat, district, hood, a in rows:
        if a and a > 0:
            by_beat.setdefault(beat, []).append((hood, district, a))
    names, parts = {}, {}
    for beat, lst in by_beat.items():
        if beat in WATER:
            continue
        (h1, d1, a1) = lst[0]
        hoods = [h1] + ([lst[1][0]] if len(lst) > 1 and lst[1][2] >= 0.5 * a1 else [])
        parts[beat] = (d1, hoods, [h for h, _, _ in lst])
    def label(d, hoods):
        core = " & ".join(hoods)
        return f"{d} / {core}" if d in KNOWN_DISTRICTS and d not in hoods else core
    for beat, (d, hoods, _) in parts.items():
        names[beat] = label(d, hoods)
    # make names unique: add the next neighborhood to repeats (the beat less dominated by the name first)
    for _ in range(3):
        seen: dict[str, list] = {}
        for beat, n in names.items():
            seen.setdefault(n, []).append(beat)
        dups = [bs for bs in seen.values() if len(bs) > 1]
        if not dups:
            break
        for bs in dups:
            for beat in bs:
                d, hoods, all_hoods = parts[beat]
                extra = next((h for h in all_hoods if h not in hoods), None)
                if extra:
                    hoods.append(extra)
                    names[beat] = label(d, hoods)
    for w in WATER:
        names[w] = "Water"
    return names


if __name__ == "__main__":
    c = duckdb.connect()
    c.sql("LOAD spatial; SET geometry_always_xy = true;")
    n = area_names(c, "data/raw/spd_beats.geojson", "data/raw/nma_nhoods_sub.geojson")
    for k in sorted(n):
        print(f"{k:3s} {n[k]}")
    land = [v for k, v in n.items() if v != "Water"]
    print("unique:", len(set(land)) == len(land), len(land))
