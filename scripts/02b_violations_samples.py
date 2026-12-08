from socrata import query, DATASETS
DS = DATASETS["violations"]
def show(where, n=8):
    print(f"\n## {where}")
    for r in query(DS, {"$select":"recordtype,recordtypedesc,description,opendate","$where":where,"$order":"opendate DESC","$limit":n}):
        print(" -", r.get("recordtype"), "|", r.get("recordtypedesc"), "|", r["opendate"][:10], "|", (r.get("description") or "")[:110].replace("\n"," "))
show("recordtypedesc IS NULL")
show("recordtypedesc = 'Emergency'")
show("recordtype in ('Tenant Relocation','Unfit Building')")
show("recordtypedesc = 'Vacant Building'", 4)
print("\n## null desc by open year")
for r in query(DS, {"$select":"date_extract_y(opendate) as y, sum(case(recordtypedesc IS NULL,1,true,0)) as nulls, count(*) as n","$group":"y","$order":"y"}):
    print(r)
print("\n## recordtype x desc for TR / UB")
for r in query(DS, {"$select":"recordtype,recordtypedesc,count(*) as n","$where":"recordtype in ('Tenant Relocation','Unfit Building')","$group":"recordtype,recordtypedesc","$order":"n DESC"}):
    print(r)
