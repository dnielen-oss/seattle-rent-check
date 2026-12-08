"""Check 2: distinct record types in Code Complaints and Violations (server-side GROUP BY)."""
import pandas as pd

from socrata import DATASETS, query

DS = DATASETS["violations"]
pd.set_option("display.width", 200, "display.max_rows", 200, "display.max_colwidth", 60)


def group(cols: str) -> pd.DataFrame:
    rows = query(DS, {"$select": f"{cols}, count(*) as n", "$group": cols,
                      "$order": "n DESC", "$limit": 5000})
    df = pd.DataFrame(rows)
    df["n"] = df["n"].astype(int)
    return df


for c in ["recordtype", "recordtypemapped", "recordtypedesc"]:
    print(f"\n== {c}")
    print(group(c).to_string(index=False))

print("\n== recordtypemapped x recordtype")
print(group("recordtypemapped, recordtype").to_string(index=False))

print("\n== recordtypedesc x recordtypemapped")
print(group("recordtypedesc, recordtypemapped").to_string(index=False))
