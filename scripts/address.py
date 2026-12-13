"""Address normalization shared by the join test and the build pipeline."""
import re

SUFFIX = {
    "AVENUE": "AVE", "AV": "AVE", "STREET": "ST", "PLACE": "PL", "BOULEVARD": "BLVD",
    "DRIVE": "DR", "COURT": "CT", "ROAD": "RD", "LANE": "LN", "TERRACE": "TER",
    "PARKWAY": "PKWY", "CIRCLE": "CIR", "HIGHWAY": "HWY", "SQUARE": "SQ",
}
DIRS = {
    "NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W",
    "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW",
}
DIR_ABBR = set(DIRS.values())
# "#110", "# 110", "UNIT 3", "APT B", "STE 200", "BLDG 2" (word-bounded so WESTERN/STEWART are safe)
UNIT_RE = re.compile(r"(?:#\s*|\b(?:UNIT|APT|APARTMENT|STE|SUITE|BLDG|RM)\s+)[A-Z0-9-]+\b")


def normalize(addr: str | None, keep_unit: bool = False) -> str | None:
    """Return a canonical street address.

    keep_unit=False also drops the single-letter / fractional unit that Seattle writes right after the
    house number ("100 C EXAMPLE AVE E" -> "100 EXAMPLE AVE E", "200 1/2 ..." -> "200 ...").
    """
    if not isinstance(addr, str) or not addr.strip():
        return None
    a = addr.upper().replace(".", " ").replace(",", " ")
    a = re.sub(r"\([^)]*\)?", " ", a)                 # notes in brackets: "(BASEMENT)", "(#505)"
    unit = UNIT_RE.search(a)
    a = UNIT_RE.sub(" ", a)
    toks = a.split()
    if not toks:
        return None
    toks = [SUFFIX.get(t, DIRS.get(t, t)) for t in toks]
    m = re.match(r"^(\d+)-\d+$", toks[0])            # house-number range 1200-1210 -> 1200
    if m:
        toks[0] = m.group(1)
    if not keep_unit and len(toks) > 2 and toks[0].isdigit():
        t = toks[1]
        mlk = t == "M" and toks[2] == "L"            # "M L KING JR WAY" is a street name, not unit M
        if ((len(t) == 1 and t.isalpha() and t not in DIR_ABBR) or t == "1/2") and not mlk:
            toks.pop(1)
    out = " ".join(toks)
    if keep_unit and unit:
        out += " " + re.sub(r"\s+", "", unit.group(0))
    return out


if __name__ == "__main__":
    # Made-up examples (no real unit addresses in the repository, DECISIONS.md #53).
    for s in ["100 C EXAMPLE AVE E", "200 A E EXAMPLE ST", "300 #10 EXAMPLE AVE W", "400 16th AVE S",
              "2801 WESTERN AVE", "116 STEWART ST", "500-510 E Example Street Unit 1", "600 29th Avenue South",
              "700 M L KING JR WAY S", "800 (#12) EXAMPLE AVE S", "900 Unit 2 (basement)"]:
        print(f"{s!r:40} -> {normalize(s, True)!r:32} | {normalize(s)!r}")
