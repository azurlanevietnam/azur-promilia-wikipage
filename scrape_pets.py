"""
Azur Promilia Wiki - Pet/Kibo Data Scraper
==========================================
Cào dữ liệu奇波 (Kibo/Pet) từ https://promilia.wiki/pet

Chiến lược:
1. Tải catalog JSON.GZ từ API endpoint (toàn bộ dữ liệu danh sách)
2. Dùng Playwright để render và lấy dữ liệu chi tiết từng pet
3. Lọc theo element=暗 (dark) theo URL ban đầu
4. Xuất kết quả ra CSV và JSON

Yêu cầu:
    pip install playwright requests beautifulsoup4 lxml
    python -m playwright install chromium
"""

import asyncio
import json
import csv
import gzip
import io
import os
import re
import time
import requests
from pathlib import Path
from dataclasses import dataclass, field, asdict
from typing import Optional

from playwright.async_api import async_playwright, Page

# ─────────────────── Config ───────────────────
BASE_URL       = "https://promilia.wiki"
CATALOG_URL    = f"{BASE_URL}/content/v2/catalogs/pet.json.gz"
LIST_URL       = f"{BASE_URL}/pet?%E5%85%83%E7%B4%A0=%E6%9A%97"   # filter: element=暗
OUTPUT_DIR     = Path("output")
OUTPUT_JSON    = OUTPUT_DIR / "pets_dark.json"
OUTPUT_CSV     = OUTPUT_DIR / "pets_dark.csv"
OUTPUT_ALL_JSON= OUTPUT_DIR / "pets_all.json"

HEADLESS       = True
DELAY_SEC      = 1.0
MAX_DETAIL     = None   # None = tất cả; đặt số nguyên để test nhanh
ELEMENT_FILTER = "暗"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
}

# ─────────────────── Data Models ───────────────────
@dataclass
class PetBasic:
    """Dữ liệu cơ bản từ trang danh sách"""
    id: str = ""
    number: str = ""
    name: str = ""
    is_alt_color: bool = False
    element: str = ""
    battle_role: str = ""
    stage: str = ""
    jobs: list = field(default_factory=list)
    url: str = ""

@dataclass
class PetDetail(PetBasic):
    """Dữ liệu chi tiết từ trang pet/{id}"""
    race: str = ""
    size: str = ""
    mount_type: str = ""
    is_special: bool = False
    hp: str = ""
    atk: str = ""
    def_: str = ""
    spd: str = ""
    capture_locations: list = field(default_factory=list)
    capture_maps: list = field(default_factory=list)
    farm_outputs: list = field(default_factory=list)
    farm_daily_expected: str = ""
    kill_drops: list = field(default_factory=list)
    evolution_chain: list = field(default_factory=list)
    skills: list = field(default_factory=list)
    marks: list = field(default_factory=list)
    duel_tags: list = field(default_factory=list)
    description: str = ""
    ecology: str = ""
    catalog_raw: dict = field(default_factory=dict)


# ─────────────────── Step 1: Download Catalog ───────────────────
def download_catalog() -> list:
    """Tải file pet.json.gz từ API và trả về list các pet records"""
    print(f"[Catalog] Đang tải: {CATALOG_URL}")
    resp = requests.get(CATALOG_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    with gzip.GzipFile(fileobj=io.BytesIO(resp.content)) as gz:
        raw = gz.read()
    data = json.loads(raw.decode("utf-8"))
    if isinstance(data, list):
        records = data
    elif isinstance(data, dict):
        for key in ("data", "pets", "kibs", "items", "records", "list"):
            if key in data:
                records = data[key]
                break
        else:
            first_val = next(iter(data.values()))
            records = first_val if isinstance(first_val, list) else [data]
    else:
        records = []
    print(f"[Catalog] Tổng {len(records)} records. Keys sample: "
          f"{list(records[0].keys())[:10] if records else 'N/A'}")
    return records


# ─────────────────── Step 2: Scrape List via Playwright ───────────────────
def _parse_pet_link(href: str, text: str, default_element: str = "") -> Optional[PetBasic]:
    """Parse một pet link thành PetBasic object"""
    id_match = re.search(r'/pet/(\d+)', href)
    if not id_match:
        return None
    pet_id = id_match.group(1)
    lines = [l.strip() for l in text.replace("✦", "").split("\n") if l.strip()]
    number, name, is_alt = "", "", False
    battle_role, stage, jobs = "", "", []
    for line in lines:
        if re.match(r'^No\.\d+[A-Z]?$', line):
            number = line.replace("No.", "")
        elif line == "异色":
            is_alt = True
        elif "·" in line:
            parts = [p.strip() for p in line.split("·")]
            battle_role = parts[0] if len(parts) > 0 else ""
            stage = parts[1] if len(parts) > 1 else ""
            if len(parts) > 2:
                jobs = [j.strip() for j in parts[2].split("、") if j.strip()]
        elif line and not name:
            name = line
    return PetBasic(id=pet_id, number=number, name=name, is_alt_color=is_alt,
                    element=default_element, battle_role=battle_role,
                    stage=stage, jobs=jobs, url=href)


async def scrape_list_page(url: str, element: str = "") -> list:
    """Dùng Playwright lấy danh sách pets từ URL list page"""
    pets = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=HEADLESS)
        ctx = await browser.new_context(user_agent=HEADERS["User-Agent"])
        page = await ctx.new_page()
        print(f"[List] Tải: {url}")
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(2500)
        links = await page.evaluate("""() =>
            Array.from(document.querySelectorAll('a[href*="/pet/"]'))
                .filter(a => /\\/pet\\/\\d+/.test(a.getAttribute('href')))
                .map(a => ({href: a.href, text: a.innerText.trim()}))
        """)
        print(f"[List] Tìm thấy {len(links)} links")
        for lnk in links:
            pet = _parse_pet_link(lnk["href"], lnk["text"], element)
            if pet:
                pets.append(pet)
        await browser.close()
    return pets


async def scrape_all_pages() -> list:
    """Lấy toàn bộ 215 pets từ /pet bằng cách click 'page size = 全部'"""
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=HEADLESS)
        ctx = await browser.new_context(user_agent=HEADERS["User-Agent"])
        page = await ctx.new_page()
        print(f"[AllPets] Tải: {BASE_URL}/pet")
        await page.goto(f"{BASE_URL}/pet", wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(2500)

        # Click nút "全部" trong pageSizeGroup (không phải filter chip)
        # Class: catalog-pet_pageSizeGroup__Dio3A -> chứa button "全部"
        try:
            # Tìm button 全部 trong parent có class chứa "pageSizeGroup"
            clicked = await page.evaluate("""() => {
                const groups = document.querySelectorAll('[class*="pageSizeGroup"]');
                for (const group of groups) {
                    const btns = group.querySelectorAll('button');
                    for (const btn of btns) {
                        if (btn.innerText.trim() === '\\u5168\\u90e8') {
                            btn.click();
                            return true;
                        }
                    }
                }
                return false;
            }""")
            if clicked:
                print("  ✓ Đã click '全部' (page size selector)")
                await page.wait_for_timeout(3000)
            else:
                print("  ⚠ Không tìm thấy pageSizeGroup 全部 button")
        except Exception as e:
            print(f"  ⚠ Lỗi: {e}")

        links = await page.evaluate("""() =>
            Array.from(document.querySelectorAll('a[href*="/pet/"]'))
                .filter(a => /\\/pet\\/\\d+/.test(a.getAttribute('href')))
                .map(a => ({href: a.href, text: a.innerText.trim()}))
        """)
        print(f"[AllPets] Tìm thấy {len(links)} links")

        pets = []
        for lnk in links:
            pet = _parse_pet_link(lnk["href"], lnk["text"])
            if pet:
                pets.append(pet)
        await browser.close()
    return pets


# ─────────────────── Step 3: Scrape Detail Page ───────────────────
async def scrape_pet_detail(page: Page, pet: PetBasic) -> PetDetail:
    """Truy cập trang chi tiết pet và lấy dữ liệu đầy đủ"""
    detail = PetDetail(**asdict(pet))
    if not pet.url:
        return detail
    try:
        content_data = {}
        async def on_response(response):
            url = response.url
            if "/content/v2/" in url and f"/{pet.id}" in url:
                try:
                    body = await response.body()
                    if url.endswith(".gz"):
                        with gzip.GzipFile(fileobj=io.BytesIO(body)) as gz:
                            body = gz.read()
                    content_data["raw"] = json.loads(body.decode("utf-8"))
                except Exception:
                    pass

        page.on("response", on_response)
        await page.goto(pet.url, wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(2000)

        full_text = await page.inner_text("body")

        def find(pattern, group=1):
            m = re.search(pattern, full_text)
            return m.group(group).strip() if m else ""

        detail.race = find(r'种族[：:\s]+([^\n\t·]+)')
        detail.size = find(r'体型[：:\s]+([^\n\t·]+)')
        detail.mount_type = find(r'骑乘[类型]*[：:\s]+([^\n\t·]+)')
        detail.hp = find(r'(?:HP|生命)[^\d]*(\d+)')
        detail.atk = find(r'(?:攻击力?|ATK)[^\d]*(\d+)')
        detail.def_ = find(r'(?:防御力?|DEF)[^\d]*(\d+)')
        detail.spd = find(r'(?:速度|SPD)[^\d]*(\d+)')

        structured = await page.evaluate("""() => {
            const getList = sel => Array.from(document.querySelectorAll(sel))
                .map(e => e.innerText?.trim()).filter(Boolean);
            return {
                captures: getList('[class*="capture"] [class*="name"], [class*="spot"] span'),
                farmItems: getList('[class*="farm"] [class*="item"], [class*="ranch"] [class*="name"]'),
                drops: getList('[class*="drop"] [class*="name"], [class*="kill"] [class*="item"]'),
                skills: getList('[class*="skill"] [class*="name"]'),
                evol: getList('[class*="evol"] [class*="name"], [class*="chain"] a'),
                desc: getList('[class*="desc"] p, [class*="ecology"] p, [class*="bio"]'),
                duel: getList('[class*="duel"] [class*="tag"]'),
                marks: getList('[class*="mark"] [class*="name"]'),
            };
        }""")

        if structured["captures"]: detail.capture_locations = structured["captures"]
        if structured["farmItems"]: detail.farm_outputs = structured["farmItems"]
        if structured["drops"]: detail.kill_drops = structured["drops"]
        if structured["skills"]: detail.skills = structured["skills"]
        if structured["evol"]: detail.evolution_chain = structured["evol"]
        if structured["desc"]:
            detail.description = structured["desc"][0]
            detail.ecology = structured["desc"][1] if len(structured["desc"]) > 1 else ""
        if structured["duel"]: detail.duel_tags = structured["duel"]
        if structured["marks"]: detail.marks = structured["marks"]

        if content_data.get("raw"):
            raw = content_data["raw"]
            # Basic description
            detail.description = raw.get("summary", raw.get("body", detail.description))
            # petAttributeModel
            attr_model = raw.get("petAttributeModel", {})
            if isinstance(attr_model, dict):
                detail.element = attr_model.get("primaryElementName", detail.element)
                precise = attr_model.get("preciseBaseAttributes", {})
                if isinstance(precise, dict):
                    if precise.get("maxHp"): detail.hp = str(precise["maxHp"])
                    if precise.get("atk"): detail.atk = str(precise["atk"])
                    if precise.get("def"): detail.def_ = str(precise["def"])
                    if precise.get("spd"): detail.spd = str(precise["spd"])
            # petTraits: race, size, mount
            pet_traits = raw.get("petTraits", [])
            if isinstance(pet_traits, list):
                for trait in pet_traits:
                    if isinstance(trait, dict):
                        if trait.get("race"): detail.race = trait["race"]
                        if trait.get("size"): detail.size = trait["size"]
                        mt = trait.get("mountType", trait.get("rideType", ""))
                        if mt: detail.mount_type = mt
                        detail.is_special = bool(trait.get("special", detail.is_special))
            # attributes list fallback
            for attr in raw.get("attributes", []):
                if not isinstance(attr, dict): continue
                key = attr.get("key", attr.get("name", "")).lower()
                val = str(attr.get("value", attr.get("val", "")))
                if ("race" in key or "种族" in key) and not detail.race: detail.race = val
                if ("size" in key or "体型" in key) and not detail.size: detail.size = val
                if ("mount" in key or "骑乘" in key) and not detail.mount_type: detail.mount_type = val

            # petEcology: farm output, kill drops
            ecology = raw.get("petEcology", {})
            if isinstance(ecology, dict):
                ranch = ecology.get("ranch", [])
                # ranch is a LIST of items
                if isinstance(ranch, list):
                    detail.farm_outputs = [
                        {"name": o.get("name", ""), "interval_sec": o.get("intervalSeconds", 0),
                         "expected_per_day": o.get("expectedPerDay", 0)}
                        if isinstance(o, dict) else str(o)
                        for o in ranch
                    ]
                elif isinstance(ranch, dict):
                    outputs = ranch.get("outputs", ranch.get("items", []))
                    detail.farm_outputs = [(o.get("name", str(o)) if isinstance(o, dict) else str(o)) for o in (outputs or [])]
                kills = ecology.get("killDrops", [])
                detail.kill_drops = []
                for drop_group in (kills or []):
                    if isinstance(drop_group, dict):
                        for group in drop_group.get("groups", []):
                            for item in group.get("items", []):
                                if isinstance(item, dict):
                                    detail.kill_drops.append(item.get("name", str(item)))
                    elif isinstance(drop_group, str):
                        detail.kill_drops.append(drop_group)

            # petAcquisition: capture locations, evolution
            acq = raw.get("petAcquisition", {})
            if isinstance(acq, dict):
                locs = acq.get("locations", [])
                detail.capture_locations = []
                detail.capture_maps = []
                for loc in (locs or []):
                    if isinstance(loc, dict):
                        nm = loc.get("mapName", loc.get("name", loc.get("title", "")))
                        cnt = loc.get("count", "")
                        if nm:
                            detail.capture_locations.append(f"{nm}({cnt}处)" if cnt else nm)
                            if nm not in detail.capture_maps:
                                detail.capture_maps.append(nm)
                    elif isinstance(loc, str):
                        detail.capture_locations.append(loc)
                # evolution: dict with 'nodes' key (list of pet dicts)
                evol = acq.get("evolution", {})
                if isinstance(evol, dict):
                    nodes = evol.get("nodes", [])
                    detail.evolution_chain = [
                        {"id": n.get("id",""), "name": n.get("name",""), "stage": n.get("stage","")}
                        if isinstance(n, dict) else str(n)
                        for n in nodes
                    ]
                elif isinstance(evol, list):
                    detail.evolution_chain = [(e.get("name", str(e)) if isinstance(e, dict) else str(e)) for e in evol]

            # skills (top-level skills array)
            skills_list = raw.get("skills", [])
            if isinstance(skills_list, list) and skills_list:
                detail.skills = [{"title": s.get("title", ""), "body": s.get("body", "")} if isinstance(s, dict) else str(s) for s in skills_list]

            # petSkills: duel tags
            pet_skills = raw.get("petSkills", {})
            if isinstance(pet_skills, dict):
                duel_tags = pet_skills.get("tags", [])
                detail.duel_tags = [(t.get("name", str(t)) if isinstance(t, dict) else str(t)) for t in (duel_tags or [])]

            # petProgress: marks (印记)
            pet_prog = raw.get("petProgress", {})
            if isinstance(pet_prog, dict):
                pulse = pet_prog.get("pulse", {})
                if isinstance(pulse, dict):
                    marks_raw = pulse.get("marks", pulse.get("elements", []))
                    if marks_raw:
                        detail.marks = [(m.get("name", str(m)) if isinstance(m, dict) else str(m)) for m in marks_raw]

            detail.catalog_raw = raw

        page.remove_listener("response", on_response)
    except Exception as e:
        print(f"  ⚠ Lỗi {pet.name}: {e}")
    return detail


async def scrape_all_details(pets: list) -> list:
    """Scrape trang chi tiết của từng pet"""
    to_scrape = pets[:MAX_DETAIL] if MAX_DETAIL else pets
    details = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=HEADLESS)
        ctx = await browser.new_context(user_agent=HEADERS["User-Agent"])
        page = await ctx.new_page()
        for i, pet in enumerate(to_scrape, 1):
            alt = "异色 " if pet.is_alt_color else ""
            print(f"  [{i}/{len(to_scrape)}] No.{pet.number} {alt}{pet.name} (ID={pet.id})")
            det = await scrape_pet_detail(page, pet)
            details.append(det)
            await asyncio.sleep(DELAY_SEC)
        await browser.close()
    return details


# ─────────────────── Step 4: Save Results ───────────────────
def save_results(details: list, json_path: Path, csv_path: Path):
    OUTPUT_DIR.mkdir(exist_ok=True)
    data = []
    for d in details:
        item = asdict(d)
        if isinstance(item.get("jobs"), list):
            item["jobs"] = "、".join(item["jobs"])
        # Remove heavy raw field from CSV-friendly version
        item.pop("catalog_raw", None)
        data.append(item)

    with open(json_path, "w", encoding="utf-8") as f:
        # Include catalog_raw in JSON
        full_data = [asdict(d) for d in details]
        for item in full_data:
            if isinstance(item.get("jobs"), list):
                item["jobs"] = "、".join(item["jobs"])
        json.dump(full_data, f, ensure_ascii=False, indent=2)
    print(f"  ✓ JSON: {json_path} ({len(data)} records)")

    csv_fields = ["id", "number", "name", "is_alt_color", "element",
                  "battle_role", "stage", "jobs", "race", "size", "mount_type",
                  "hp", "atk", "def_", "spd", "is_special",
                  "capture_locations", "capture_maps", "farm_outputs",
                  "farm_daily_expected", "kill_drops", "evolution_chain",
                  "duel_tags", "marks", "description", "ecology", "url"]
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=csv_fields, extrasaction="ignore")
        writer.writeheader()
        for item in data:
            row = {k: (json.dumps(v, ensure_ascii=False)
                       if isinstance(v, (list, dict)) else v)
                   for k, v in item.items() if k in csv_fields}
            writer.writerow(row)
    print(f"  ✓ CSV: {csv_path}")


def save_basic_list(pets: list, json_path: Path):
    OUTPUT_DIR.mkdir(exist_ok=True)
    data = []
    for p in pets:
        item = asdict(p)
        if isinstance(item.get("jobs"), list):
            item["jobs"] = "、".join(item["jobs"])
        data.append(item)
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"  ✓ All pets list: {json_path} ({len(data)} records)")


# ─────────────────── Main ───────────────────
async def main():
    print("=" * 60)
    print("  Azur Promilia Wiki - Kibo/Pet Scraper")
    print(f"  Target: Element={ELEMENT_FILTER} (Dark) pets")
    print("=" * 60)

    # Phase 1: Lấy danh sách pets với filter element=暗
    print("\n[Phase 1] Scrape danh sách pets (Element=暗)...")
    dark_pets = await scrape_list_page(LIST_URL, element=ELEMENT_FILTER)
    print(f"  → Tìm thấy {len(dark_pets)} dark pets")

    if not dark_pets:
        print("  ⚠ Không tìm thấy pets. Thử fallback catalog...")
        try:
            records = download_catalog()
            # Hiển thị cấu trúc catalog
            if records:
                print(f"  Catalog keys: {list(records[0].keys()) if isinstance(records[0], dict) else type(records[0])}")
        except Exception as e:
            print(f"  ✗ {e}")
        return

    print(f"\n  Preview:")
    for p in dark_pets[:8]:
        alt = "异色 " if p.is_alt_color else ""
        jobs = "、".join(p.jobs) if p.jobs else "-"
        print(f"    No.{p.number:<5} {alt}{p.name:<10} | {p.battle_role:<4} · {p.stage:<4} | {jobs} | ID={p.id}")

    # Phase 2: Scrape chi tiết
    print(f"\n[Phase 2] Scrape chi tiết {len(dark_pets)} pets...")
    details = await scrape_all_details(dark_pets)

    # Phase 3: Lưu kết quả
    print(f"\n[Phase 3] Lưu kết quả...")
    save_results(details, OUTPUT_JSON, OUTPUT_CSV)

    # Bonus: Toàn bộ 215 pets
    print(f"\n[Bonus] Lấy danh sách toàn bộ 215 pets...")
    all_pets = await scrape_all_pages()
    if all_pets:
        save_basic_list(all_pets, OUTPUT_ALL_JSON)

    print(f"\n{'=' * 60}")
    print(f"  HOÀN THÀNH!")
    print(f"  Output: {OUTPUT_DIR.absolute()}")
    print(f"  - {OUTPUT_JSON.name}   : Chi tiết {len(details)} pets 暗")
    print(f"  - {OUTPUT_CSV.name}    : CSV của pets 暗")
    print(f"  - {OUTPUT_ALL_JSON.name}: Danh sách toàn bộ pets")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())




