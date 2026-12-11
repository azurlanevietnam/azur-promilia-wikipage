import json

data_all = json.load(open('output/pets_all.json', encoding='utf-8'))
print(f'All pets: {len(data_all)} total')
print('Sample all pets (first 5):')
for p in data_all[:5]:
    num = p["number"]
    name = p["name"]
    role = p["battle_role"]
    stage = p["stage"]
    jobs = p["jobs"]
    print(f'  No.{num} {name} | {role} {stage} | jobs={jobs}')

print()
data_dark = json.load(open('output/pets_dark.json', encoding='utf-8'))
print(f'Dark pets detail: {len(data_dark)}')

pet_with_data = [p for p in data_dark if p.get('catalog_raw')]
if pet_with_data:
    p = pet_with_data[0]
    num = p["number"]
    name = p["name"]
    print(f'\nSample: No.{num} {name}')
    print(f'  Race: {p.get("race")} | Size: {p.get("size")} | Mount: {p.get("mount_type")}')
    print(f'  HP: {p.get("hp")}  ATK: {p.get("atk")}  DEF: {p.get("def_")}  SPD: {p.get("spd")}')
    print(f'  Skills: {len(p["skills"])} total')
    for sk in p["skills"]:
        title = sk.get("title", "") if isinstance(sk, dict) else str(sk)[:30]
        print(f'    - {title}')
    print(f'  Capture: {p.get("capture_locations", [])}')
    print(f'  Farm: {p.get("farm_outputs", [])}')
    drops = p.get("kill_drops", [])
    print(f'  Drops: {str(drops)[:200]}')
    print(f'  Duel tags: {p.get("duel_tags", [])}')
    print(f'  Marks: {p.get("marks", [])}')
    print(f'  Evolution: {p.get("evolution_chain", [])}')
    raw = p.get('catalog_raw', {})
    print(f'\n  Raw catalog keys ({len(raw)}): {list(raw.keys())}')

