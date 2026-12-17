"""
Azur Promilia Wiki - Items (道具) Data Scraper
============================================
Mở rộng từ scrape_pets.py & check_data.py để cào dữ liệu vật phẩm từ
https://promilia.wiki/items và lưu vào data/materials/.

Chiến lược:
1. Tải catalog JSON.GZ từ /content/v2/catalogs/items.json.gz
2. Lọc các item có tag chính là 道具 (category == "道具" hoặc "道具" trong tags)
   và các tag phụ tùy chọn (mặc định: 食用作物, 种子; hoặc --all để lấy tất cả 道具)
3. Tải chi tiết từng item từ /content/v2/details/items/{id}.json.gz
4. Dịch các trường tiếng Trung sang tiếng Việt (ưu tiên từ điển thuật ngữ game/Hán Việt,
   kết hợp deep_translator nếu có)
5. Xuất ra JSON tách dòng rõ ràng (indent=2, ensure_ascii=False) vào data/materials/

Yêu cầu:
    pip install requests
    (Tùy chọn để dịch tự động đầy đủ): pip install deep-translator
"""

import argparse
import gzip
import hashlib
import html
import io
import json
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

import requests

# ─────────────────── Config ───────────────────
BASE_URL = "https://promilia.wiki"
CATALOG_URLS = {
    "items": f"{BASE_URL}/content/v2/catalogs/items.json.gz",
    "food": f"{BASE_URL}/content/v2/catalogs/food.json.gz",
}
CATALOG_URL = CATALOG_URLS["items"]
OUTPUT_DIR = Path("data/materials")
OUTPUT_JSON = OUTPUT_DIR / "items_daoju.json"
MATERIALS_JSON = OUTPUT_DIR / "materials.json"
DETAIL_PAGES_DIR = Path("pages/materials")
MATERIALS_HTML = Path("pages/materials.html")

DEFAULT_MAIN_TAG = "道具"
DEFAULT_SUBTAGS = ["材料", "工艺品"]
DELAY_SEC = 0.25

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
}

# Từ điển thuật ngữ chuyên ngành & Hán Việt
TERM_DICT_ZH_VI = {
    "道具": "Đạo Cụ",
    "食用作物": "Cây Lương Thực",
    "种子": "Hạt Giống",
    "材料": "Nguyên Liệu",
    "星赐": "Tinh Tứ",
    "奇波因子果": "Quả Nhân Tử Kibo",
    "奇波回响材料": "Nguyên Liệu Hồi Âm Kibo",
    "奇波成长道具": "Đạo Cụ Trưởng Thành Kibo",
    "礼包": "Gói Quà",
    "定弦": "Định Huyền",
    "纪念品": "Kỷ Niệm Phẩm",
    "工艺品": "Thủ Công Mỹ Nghệ",
    "任务": "Nhiệm Vụ",
    "牵绊礼物": "Quà Gắn Kết",
    "家园种植": "Trồng Trọt Gia Viên",
    "区域采集": "Thu Thập Khu Vực",
    "商店购买": "Mua Tại Cửa Hàng",
    "交易站": "Trạm Giao Dịch",
    "制作": "Chế Tạo",
    "烹饪": "Nấu Ăn",
    "掉落": "Rơi Từ Quái",
    "战斗": "Chiến Đấu",
    "生存": "Sinh Tồn",
    "饱腹": "No Bụng",
    "料理": "Món Ăn",
    "野果": "Quả Dại",
}

TIER_PREFIX_MAP = {
    "普通": "Phổ Thông",
    "优质": "Ưu Tú",
    "卓越": "Trác Việt",
    "完美": "Hoàn Mỹ",
    "臻品": "Trân Phẩm",
    "耀目的": "Chói Lọi",
}

try:
    from deep_translator import GoogleTranslator
    _TRANSLATOR = GoogleTranslator(source="zh-CN", target="vi")
except Exception:
    _TRANSLATOR = None

_TRANSLATE_CACHE: dict[str, str] = {}


def translate_zh_to_vi(text: str) -> str:
    """Dịch tiếng Trung sang tiếng Việt, ưu tiên từ điển thuật ngữ."""
    if not text or not isinstance(text, str):
        return ""
    text = text.strip()
    if not text:
        return ""
    if text in TERM_DICT_ZH_VI:
        return TERM_DICT_ZH_VI[text]
    if text in _TRANSLATE_CACHE:
        return _TRANSLATE_CACHE[text]

    if _TRANSLATOR is not None:
        try:
            translated = _TRANSLATOR.translate(text)
            if translated:
                _TRANSLATE_CACHE[text] = translated
                return translated
        except Exception:
            pass

    return text


def parse_rarity(subtitle: str, tags: list[str]) -> int:
    """Trích xuất độ hiếm (1-5) từ subtitle hoặc tags dạng '1星'..'5星'."""
    for src in [subtitle, *tags]:
        m = re.search(r"(\d+)\s*星", str(src))
        if m:
            return int(m.group(1))
    return 1


# ─────────────────── Data Model ───────────────────
@dataclass
class ItemRecord:
    id: str
    wiki_id: str
    name: str
    original_name: str
    rarity: int
    category: str
    category_zh: str
    tags: list = field(default_factory=list)
    tags_zh: list = field(default_factory=list)
    intro: str = ""
    intro_zh: str = ""
    description: str = ""
    description_zh: str = ""
    acquisition_sources: list = field(default_factory=list)
    acquisition_sources_zh: list = field(default_factory=list)
    image: str = ""
    url: str = ""


def to_slug(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_str = "".join(c for c in nfkd if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "", ascii_str.lower())


def smart_title(s: str) -> str:
    return " ".join(w[0].upper() + w[1:] if w else "" for w in s.strip().split())


def download_catalog(source: str = "items") -> list[dict]:
    """Tải catalog JSON.GZ từ promilia.wiki."""
    url = CATALOG_URLS[source]
    print(f"[Catalog] Đang tải: {url}")
    resp = requests.get(url, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    with gzip.GzipFile(fileobj=io.BytesIO(resp.content)) as gz:
        data = json.loads(gz.read().decode("utf-8"))
    items = data.get("items", []) if isinstance(data, dict) else data
    print(f"[Catalog] Tổng {len(items)} {source}.")
    return items


def filter_items(
    items: list[dict],
    main_tag: str = DEFAULT_MAIN_TAG,
    subtags: Optional[list[str]] = None,
) -> list[dict]:
    """Lọc items có tag chính là 道具 và (nếu có) ít nhất một tag phụ."""
    filtered = []
    for it in items:
        cat = it.get("category", "")
        tags = it.get("tags", []) or []
        if cat != main_tag and main_tag not in tags:
            continue
        if subtags:
            if not any(st in tags for st in subtags):
                continue
        filtered.append(it)
    print(f"[Filter] Đã lọc được {len(filtered)} items (main={main_tag}, subtags={subtags or 'ALL'}).")
    return filtered


# ─────────────────── Step 2: Fetch Detail ───────────────────
def fetch_detail(detail_url: str) -> dict:
    """Tải file detail .json.gz cho một item."""
    full_url = f"{BASE_URL}{detail_url}" if detail_url.startswith("/") else detail_url
    resp = requests.get(full_url, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    with gzip.GzipFile(fileobj=io.BytesIO(resp.content)) as gz:
        return json.loads(gz.read().decode("utf-8"))


def build_item_record(cat_item: dict, detail: Optional[dict]) -> ItemRecord:
    """Chuyển đổi dữ liệu catalog + detail sang ItemRecord đã dịch."""
    wiki_id = str(cat_item.get("id", ""))
    title_zh = cat_item.get("title", "")
    subtitle = cat_item.get("subtitle", "")
    tags_zh = cat_item.get("tags", []) or []
    cat_zh = cat_item.get("category", DEFAULT_MAIN_TAG)
    intro_zh = cat_item.get("summary") or cat_item.get("body") or ""

    desc_zh = ""
    sources_zh: list[str] = []
    img_url = ""

    if detail:
        for attr in detail.get("attributes", []) or []:
            if attr.get("label") == "特殊描述" and attr.get("value"):
                desc_zh = attr["value"]
        for rel in detail.get("relations", []) or []:
            if rel.get("relation") == "获取方式" and rel.get("target"):
                target = rel["target"]
                if target not in sources_zh:
                    sources_zh.append(target)
        img_obj = detail.get("image") or cat_item.get("image") or {}
        if isinstance(img_obj, dict) and img_obj.get("url"):
            img_url = f"{BASE_URL}{img_obj['url']}" if img_obj["url"].startswith("/") else img_obj["url"]
    else:
        img_obj = cat_item.get("image") or {}
        if isinstance(img_obj, dict) and img_obj.get("url"):
            img_url = f"{BASE_URL}{img_obj['url']}" if img_obj["url"].startswith("/") else img_obj["url"]

    if not desc_zh:
        desc_zh = intro_zh

    return ItemRecord(
        id=f"item_{wiki_id}",
        wiki_id=wiki_id,
        name=translate_zh_to_vi(title_zh),
        original_name=title_zh,
        rarity=parse_rarity(subtitle, tags_zh),
        category=translate_zh_to_vi(cat_zh),
        category_zh=cat_zh,
        tags=[translate_zh_to_vi(t) for t in tags_zh],
        tags_zh=tags_zh,
        intro=translate_zh_to_vi(intro_zh),
        intro_zh=intro_zh,
        description=translate_zh_to_vi(desc_zh),
        description_zh=desc_zh,
        acquisition_sources=[translate_zh_to_vi(s) for s in sources_zh],
        acquisition_sources_zh=sources_zh,
        image=img_url,
        url=f"{BASE_URL}{cat_item.get('href', f'/items/{wiki_id}')}",
    )


# ─────────────────── Step 3: Save, Image Dedup & Check ───────────────────
ASSETS_DIR = Path("assets/materials")


def build_image_hash_index(assets_dir: Path = ASSETS_DIR) -> dict[str, str]:
    """Lập chỉ mục SHA-256 -> tên file để dùng chung ảnh giữa các bản ghi."""
    index: dict[str, str] = {}
    if not assets_dir.exists():
        return index
    for p in sorted(assets_dir.iterdir()):
        if p.is_file():
            h = hashlib.sha256(p.read_bytes()).hexdigest()
            index.setdefault(h, p.name)
    return index


def download_image_dedup(
    img_url: str,
    item_id: str,
    hash_index: dict[str, str],
    assets_dir: Path = ASSETS_DIR,
) -> str:
    """Tải ảnh và dùng lại file có sẵn nếu trùng SHA-256, trả về đường dẫn tương đối."""
    if not img_url or not img_url.startswith("http"):
        return img_url
    assets_dir.mkdir(parents=True, exist_ok=True)
    resp = requests.get(img_url, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    content = resp.content
    h = hashlib.sha256(content).hexdigest()
    if h in hash_index:
        return f"../../assets/materials/{hash_index[h]}"
    ext = Path(urlparse(img_url).path).suffix or ".png"
    filename = f"{item_id}{ext}"
    (assets_dir / filename).write_bytes(content)
    hash_index[h] = filename
    return f"../../assets/materials/{filename}"


def save_json_pretty(path: Path, data: dict | list) -> None:
    """Lưu JSON với indent=2 tách dòng rõ ràng."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"[Save] Đã lưu {path} ({len(data)} records).")


def check_output(path: Path) -> None:
    """Kiểm tra nhanh dữ liệu đã cào (tương tự check_data.py)."""
    if not path.exists():
        print(f"[Check] Không tìm thấy file: {path}")
        return
    data = json.load(open(path, encoding="utf-8"))
    print(f"[Check] Tổng số bản ghi trong {path}: {len(data)}")
    items = list(data.values()) if isinstance(data, dict) else data
    for it in items[:5]:
        print(
            f"  - {it.get('id')} | {it.get('name')} ({it.get('original_name')}) "
            f"| Rarity {it.get('rarity')} | tags={it.get('tags_zh')}"
        )


def batch_translate_records(records: list[dict]) -> None:
    """Dịch hàng loạt bằng MyMemoryTranslator và chuẩn hóa 5+1 cấp độ phẩm chất."""
    try:
        from deep_translator import MyMemoryTranslator
    except ImportError:
        print("[Translate] Không tìm thấy deep_translator, giữ nguyên văn bản gốc để dịch thủ công.")
        return

    has_zh = re.compile(r"[\u4e00-\u9fff]")
    unique_texts = set()

    # Tách tiền tố phẩm chất ở tên để dịch phần gốc nhất quán giữa các cấp
    def split_tier(orig: str) -> tuple[str, str]:
        for zh_tier, vi_tier in TIER_PREFIX_MAP.items():
            if orig.startswith(zh_tier):
                return orig[len(zh_tier):], vi_tier
        return orig, ""

    for rec in records:
        orig = rec.get("original_name", "")
        base_zh, _ = split_tier(orig)
        if base_zh and has_zh.search(base_zh) and base_zh not in TERM_DICT_ZH_VI:
            unique_texts.add(base_zh)
        for field_name in ("category", "intro", "description"):
            val = rec.get(field_name, "")
            if isinstance(val, str) and has_zh.search(val) and val.strip() not in TERM_DICT_ZH_VI:
                unique_texts.add(val.strip())
        for list_field in ("tags", "acquisition_sources"):
            for x in rec.get(list_field, []) or []:
                if isinstance(x, str) and has_zh.search(x) and x.strip() not in TERM_DICT_ZH_VI:
                    unique_texts.add(x.strip())

    texts_list = sorted(unique_texts)
    print(f"[Translate] Tổng chuỗi tiếng Trung duy nhất: {len(texts_list)}")
    cache = dict(TERM_DICT_ZH_VI)

    def _tr(t: str) -> tuple[str, str]:
        try:
            res = MyMemoryTranslator(source="zh-CN", target="vi-VN").translate(t)
            return t, res if res else t
        except Exception:
            return t, t

    with ThreadPoolExecutor(max_workers=6) as ex:
        futures = [ex.submit(_tr, t) for t in texts_list]
        done = 0
        for f in as_completed(futures):
            src, dst = f.result()
            cache[src] = dst
            done += 1
            if done % 50 == 0 or done == len(texts_list):
                print(f"[Translate] {done}/{len(texts_list)}")

    for rec in records:
        orig = rec.get("original_name", "")
        base_zh, vi_tier = split_tier(orig)
        base_vi = smart_title(cache.get(base_zh, base_zh))
        rec["name"] = f"{base_vi} {vi_tier}".strip() if vi_tier else base_vi
        for field_name in ("category", "intro", "description"):
            val = rec.get(field_name, "")
            if isinstance(val, str) and has_zh.search(val):
                rec[field_name] = cache.get(val.strip(), val)
        for list_field in ("tags", "acquisition_sources"):
            lst = rec.get(list_field)
            if isinstance(lst, list):
                rec[list_field] = [
                    cache.get(x.strip(), x) if isinstance(x, str) and has_zh.search(x) else x
                    for x in lst
                ]


def write_detail_page(item: dict) -> None:
    """Tạo trang chi tiết pages/materials/<id>.html theo mẫu chuẩn."""
    DETAIL_PAGES_DIR.mkdir(parents=True, exist_ok=True)
    slug = item["id"]
    title = html.escape(item.get("name") or slug)
    item_json = json.dumps(item, ensure_ascii=False, separators=(",", ":"))
    page_html = f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title} - Azur Promilia Wiki</title>
  <link rel="stylesheet" href="../../style.css">
  <script>window.__ITEM_DATA__ = {item_json};</script>
  <script src="../../templates/layout.js" defer></script>
  <script src="../../templates/material-template.js" defer></script>
</head>
<body data-page="material-detail" data-item-id="{slug}" data-depth="2" data-active-tab="mat">
  
  <div class="cosmic-stars"></div>

  <!-- Top Navigation Bar: Injected from master template templates/layout.js -->
  <header id="site-navbar" class="navbar"></header>

  <!-- Main Content: Injected from master template templates/material-template.js -->
  <main id="material-detail-root" class="container detail-container"></main>

  <!-- Footer: Injected from master template templates/layout.js -->
  <footer id="site-footer" class="footer"></footer>

  <script>
  if (window.location.protocol !== 'file:') {{
    const clean = window.location.pathname.replace(/\\.html$/, '').replace(/\\/index$/, '');
    if (clean !== window.location.pathname) {{
      window.history.replaceState(null, '', clean + window.location.search + window.location.hash);
    }}
  }}
</script>
</body>
</html>"""
    (DETAIL_PAGES_DIR / f"{slug}.html").write_text(page_html, encoding="utf-8")


def sync_cards_to_html(new_items: list[dict], cat_key: str) -> int:
    """Chèn thẻ mới vào pages/materials.html nếu chưa có."""
    if not MATERIALS_HTML.exists():
        return 0
    content = MATERIALS_HTML.read_text(encoding="utf-8")
    existing_ids = set(re.findall(r'href="materials/([^"]+)\.html"', content))
    cards_html = []
    for item in new_items:
        item_id = item["id"]
        if item_id in existing_ids:
            continue
        rarity = int(item.get("rarity") or 1)
        name = item.get("name") or item.get("original_name") or item_id
        orig = item.get("original_name") or ""
        cat = item.get("category") or ""
        tags_zh = item.get("tags_zh") or []
        item_cat_key = (
            "craft" if "工艺品" in tags_zh
            else "material" if "材料" in tags_zh
            else cat_key
        )
        search_name = html.escape(f"{name} {orig} {cat}".lower())
        img_src = html.escape(item.get("image", "").replace("../../assets/", "../assets/"))
        esc_name = html.escape(name)
        card = (
            f'      <a href="materials/{item_id}.html" class="bwiki-item-card r{rarity}" '
            f'data-category="{item_cat_key}" data-rarity="{rarity}" data-name="{search_name}">\n'
            f'        <div class="bwiki-item-visual">\n'
            f'          <img src="{img_src}" class="bwiki-item-img" alt="{esc_name}" loading="lazy">\n'
            f'        </div>\n'
            f'        <div class="bwiki-item-name-box">\n'
            f'          <span class="bwiki-item-name-text">{esc_name}</span>\n'
            f'        </div>\n'
            f'      </a>'
        )
        cards_html.append(card)
        existing_ids.add(item_id)
    if not cards_html:
        return 0
    marker = '    </div>\n\n    <div id="materials-empty"'
    if marker not in content:
        marker = '    </div>\r\n\r\n    <div id="materials-empty"'
    content = content.replace(marker, "\n" + "\n".join(cards_html) + "\n" + marker, 1)
    MATERIALS_HTML.write_text(content, encoding="utf-8")
    return len(cards_html)


def extract_recipe_and_satiety(
    detail: dict,
    wiki_id_map: dict[str, dict],
) -> tuple[list[dict], Optional[int | float]]:
    """Trích xuất công thức (productRecipes) và độ no Kibo (奇波饱腹值) từ detail JSON."""
    kibo_satiety: Optional[int | float] = None
    for attr in detail.get("attributes") or []:
        if isinstance(attr, dict) and attr.get("label") == "奇波饱腹值":
            val = str(attr.get("value", "")).strip()
            m = re.search(r"(\d+(?:\.\d+)?)", val)
            if m:
                num_str = m.group(1)
                kibo_satiety = float(num_str) if "." in num_str else int(num_str)
            break

    recipe: list[dict] = []
    prod_recipes = detail.get("productRecipes") or []
    if prod_recipes and isinstance(prod_recipes[0], dict):
        for req in prod_recipes[0].get("required") or []:
            if not isinstance(req, dict):
                continue
            name_zh = str(req.get("name", "")).strip()
            href = str(req.get("href", "")).strip()
            qty = req.get("quantity", 1)
            m_id = re.search(r"/items/(\d+)", href)
            req_wiki_id = m_id.group(1) if m_id else ""
            mat_info = wiki_id_map.get(req_wiki_id, {})
            entry: dict = {
                "name": mat_info.get("name") or translate_zh_to_vi(name_zh),
                "name_zh": name_zh,
                "quantity": qty,
            }
            if req_wiki_id:
                entry["wiki_id"] = req_wiki_id
            if mat_info.get("id"):
                entry["id"] = mat_info["id"]
            if mat_info.get("image"):
                entry["image"] = mat_info["image"]
            if mat_info.get("rarity") is not None:
                entry["rarity"] = mat_info["rarity"]
            recipe.append(entry)

    if not recipe:
        gs_recipe = ((detail.get("growthSources") or {}).get("item") or {}).get("recipe") or {}
        for cost in gs_recipe.get("costs") or []:
            if not isinstance(cost, dict):
                continue
            name_zh = str(cost.get("name", "")).strip()
            req_wiki_id = str(cost.get("id", "")).strip()
            qty = cost.get("quantity", 1)
            mat_info = wiki_id_map.get(req_wiki_id, {})
            entry = {
                "name": mat_info.get("name") or translate_zh_to_vi(name_zh),
                "name_zh": name_zh,
                "quantity": qty,
            }
            if req_wiki_id:
                entry["wiki_id"] = req_wiki_id
            if mat_info.get("id"):
                entry["id"] = mat_info["id"]
            if mat_info.get("image"):
                entry["image"] = mat_info["image"]
            if mat_info.get("rarity") is not None:
                entry["rarity"] = mat_info["rarity"]
            recipe.append(entry)

    return recipe, kibo_satiety


def enrich_recipes_and_satiety() -> None:
    """Cào bổ sung công thức và độ no Kibo cho tag 料理 (food) và 材料 (items)."""
    if not MATERIALS_JSON.exists():
        print(f"[Error] Không tìm thấy {MATERIALS_JSON}")
        return

    existing: dict[str, dict] = json.load(open(MATERIALS_JSON, encoding="utf-8"))
    wiki_id_map: dict[str, dict] = {}
    orig_to_key: dict[str, str] = {}
    for k, v in existing.items():
        if not isinstance(v, dict):
            continue
        if v.get("wiki_id"):
            wiki_id_map[str(v["wiki_id"])] = v
        if v.get("original_name"):
            orig_to_key[v["original_name"]] = k

    targets: list[tuple[str, dict]] = []
    food_cat = download_catalog("food")
    for item in food_cat:
        if "料理" in (item.get("tags") or []):
            targets.append(("food", item))

    items_cat = download_catalog("items")
    for item in items_cat:
        tags = item.get("tags") or []
        if "材料" in tags or "工艺品" in tags:
            targets.append(("items", item))

    print(f"[Enrich] Tổng số bản ghi cần kiểm tra (料理 + 材料): {len(targets)}")

    def _fetch_one(src: str, cat_item: dict) -> tuple[dict, Optional[dict]]:
        detail_url = cat_item.get("detailUrl") or f"/content/v2/details/{src}/{cat_item.get('id')}.json.gz"
        try:
            return cat_item, fetch_detail(detail_url)
        except Exception:
            return cat_item, None

    updated_recipe = 0
    updated_satiety = 0
    with ThreadPoolExecutor(max_workers=12) as pool:
        futures = [pool.submit(_fetch_one, src, item) for src, item in targets]
        for idx, fut in enumerate(as_completed(futures), 1):
            cat_item, detail = fut.result()
            if not detail:
                continue
            wiki_id = str(cat_item.get("id") or "")
            orig_name = str(cat_item.get("title") or cat_item.get("name") or "").strip()
            target_rec = wiki_id_map.get(wiki_id)
            if not target_rec and orig_name in orig_to_key:
                target_rec = existing[orig_to_key[orig_name]]
            if not target_rec:
                continue

            recipe, kibo_satiety = extract_recipe_and_satiety(detail, wiki_id_map)
            if recipe:
                target_rec["recipe"] = recipe
                updated_recipe += 1
            if kibo_satiety is not None:
                target_rec["kibo_satiety"] = kibo_satiety
                updated_satiety += 1

            if idx % 100 == 0 or idx == len(targets):
                print(f"  [Enrich] {idx}/{len(targets)} (recipe={updated_recipe}, kibo_satiety={updated_satiety})")

    save_json_pretty(MATERIALS_JSON, existing)
    print(f"[Enrich] Hoàn tất: {updated_recipe} công thức, {updated_satiety} độ no Kibo.")


def enrich_existing_purchase_prices() -> None:
    """Cào bổ sung 直接收购基准价 (exchangeUsage.sellEntry.price) cho các bản ghi đã có theo wiki_id."""
    if not MATERIALS_JSON.exists():
        print(f"[Enrich] Không tìm thấy {MATERIALS_JSON}")
        return
    existing = json.load(open(MATERIALS_JSON, encoding="utf-8"))
    targets = [
        (key, rec)
        for key, rec in existing.items()
        if isinstance(rec, dict) and rec.get("wiki_id")
    ]
    print(f"[Enrich] Bắt đầu kiểm tra {len(targets)} bản ghi có wiki_id...")

    def _fetch_price(key: str, rec: dict) -> tuple[str, Optional[int | float]]:
        wiki_id = str(rec["wiki_id"])
        is_food = rec.get("source_type") == "food" or "/food/" in str(rec.get("url", ""))
        module = "food" if is_food else "items"
        detail_url = f"/content/v2/details/{module}/{wiki_id}.json.gz"
        try:
            detail = fetch_detail(detail_url)
            sell_entry = (detail.get("exchangeUsage") or {}).get("sellEntry")
            if isinstance(sell_entry, dict) and sell_entry.get("price") is not None:
                return key, sell_entry["price"]
        except Exception as exc:
            print(f"  [Warn] Lỗi tải {detail_url}: {exc}")
        return key, None

    updated = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futures = [ex.submit(_fetch_price, k, r) for k, r in targets]
        for idx, fut in enumerate(as_completed(futures), 1):
            key, price = fut.result()
            if price is not None:
                existing[key]["purchase_price"] = price
                updated += 1
            if idx % 50 == 0 or idx == len(targets):
                print(f"[Enrich] {idx}/{len(targets)} (có giá: {updated})")

    save_json_pretty(MATERIALS_JSON, existing)


def main() -> None:
    parser = argparse.ArgumentParser(description="Cào dữ liệu items/food từ promilia.wiki")
    parser.add_argument("--source", choices=["items", "food"], default="items", help="Nguồn catalog (items hoặc food)")
    parser.add_argument("--subtags", nargs="*", default=DEFAULT_SUBTAGS, help="Các tag phụ cần lọc cho items")
    parser.add_argument("--all", action="store_true", help="Lấy tất cả items (bỏ qua lọc tag phụ)")
    parser.add_argument("--limit", type=int, default=None, help="Giới hạn số lượng item để test nhanh")
    parser.add_argument("--merge", action=argparse.BooleanOptionalAction, default=True, help="Gộp kết quả vào data/materials/materials.json và đồng bộ HTML")
    parser.add_argument("--enrich-prices", action="store_true", help="Cào bổ sung 直接收购基准价 cho các bản ghi đã có theo wiki_id")
    parser.add_argument("--enrich-recipes", action="store_true", help="Cào bổ sung công thức và độ no Kibo cho tag 料理 (food) và 材料 (items)")
    parser.add_argument("--check", action="store_true", help="Chỉ kiểm tra file output hiện có")
    args = parser.parse_args()

    if args.enrich_prices:
        enrich_existing_purchase_prices()
        return

    if args.enrich_recipes:
        enrich_recipes_and_satiety()
        return

    if args.check:
        check_output(MATERIALS_JSON if args.merge else OUTPUT_JSON)
        return

    catalog = download_catalog(args.source)
    if args.source == "food":
        targets = catalog
    else:
        subtags = None if args.all else args.subtags
        targets = filter_items(catalog, main_tag=DEFAULT_MAIN_TAG, subtags=subtags)
    if args.limit:
        targets = targets[: args.limit]

    existing: dict = {}
    if args.merge and MATERIALS_JSON.exists():
        existing = json.load(open(MATERIALS_JSON, encoding="utf-8"))

    wiki_id_map = {
        str(v["wiki_id"]): v
        for v in existing.values()
        if isinstance(v, dict) and v.get("wiki_id")
    }

    raw_records: list[dict] = []
    for idx, cat_item in enumerate(targets, 1):
        detail_url = cat_item.get("detailUrl")
        detail = None
        if detail_url:
            try:
                detail = fetch_detail(detail_url)
            except Exception as exc:
                print(f"  [Warn] Lỗi tải detail {detail_url}: {exc}")
        rec = asdict(build_item_record(cat_item, detail))
        if detail:
            sell_entry = (detail.get("exchangeUsage") or {}).get("sellEntry")
            if isinstance(sell_entry, dict) and sell_entry.get("price") is not None:
                rec["purchase_price"] = sell_entry["price"]
            recipe, kibo_satiety = extract_recipe_and_satiety(detail, wiki_id_map)
            if recipe:
                rec["recipe"] = recipe
            if kibo_satiety is not None:
                rec["kibo_satiety"] = kibo_satiety
        if args.source == "food":
            rec["source_type"] = "food"
        raw_records.append(rec)
        if idx % 25 == 0 or idx == len(targets):
            print(f"[Progress] {idx}/{len(targets)} records...")
        if DELAY_SEC > 0:
            time.sleep(DELAY_SEC)

    batch_translate_records(raw_records)

    used_slugs = set(existing.keys())
    wiki_id_to_key = {
        str(v.get("wiki_id")): k
        for k, v in existing.items()
        if isinstance(v, dict) and v.get("wiki_id")
    }
    orig_to_key = {
        v.get("original_name"): k
        for k, v in existing.items()
        if isinstance(v, dict) and v.get("original_name")
    }
    hash_index = build_image_hash_index(ASSETS_DIR)
    synced_list: list[dict] = []
    updated_count = 0
    added_count = 0

    for rec in raw_records:
        orig = rec.get("original_name", "")
        wiki_id = str(rec.get("wiki_id") or "")
        old_key = wiki_id_to_key.get(wiki_id) or (orig_to_key.get(orig) if orig else None)
        if old_key:
            old_rec = existing[old_key]
            merged = dict(old_rec)
            for field_name, new_val in rec.items():
                if new_val in (None, "", []):
                    continue
                old_val = old_rec.get(field_name)
                if old_val in (None, "", []):
                    merged[field_name] = new_val
            img_val = str(merged.get("image") or "")
            if not img_val or img_val.startswith("http"):
                src_img = rec.get("image") or img_val
                if src_img:
                    try:
                        merged["image"] = download_image_dedup(src_img, old_key, hash_index, ASSETS_DIR)
                    except Exception as exc:
                        print(f"  [Warn] Lỗi tải ảnh {old_key}: {exc}")
            if merged != old_rec:
                existing[old_key] = merged
                updated_count += 1
                if args.merge:
                    write_detail_page(merged)
            synced_list.append(merged)
        else:
            base_slug = to_slug(rec.get("name") or orig or rec["id"]) or rec["id"]
            slug = base_slug
            i = 2
            while slug in used_slugs:
                slug = f"{base_slug}_{i}"
                i += 1
            used_slugs.add(slug)
            rec["id"] = slug
            try:
                rec["image"] = download_image_dedup(rec.get("image", ""), slug, hash_index, ASSETS_DIR)
            except Exception as exc:
                print(f"  [Warn] Lỗi tải ảnh {slug}: {exc}")
            existing[slug] = rec
            if wiki_id:
                wiki_id_to_key[wiki_id] = slug
            if orig:
                orig_to_key[orig] = slug
            synced_list.append(rec)
            added_count += 1
            if args.merge:
                write_detail_page(rec)

    print(f"[Merge] Thêm mới: {added_count}, bổ sung thông tin: {updated_count}.")

    if args.merge:
        save_json_pretty(MATERIALS_JSON, existing)
        cat_key = "food" if args.source == "food" else "daoju"
        added_cards = sync_cards_to_html(synced_list, cat_key)
        print(f"[HTML] Đã chèn {added_cards} thẻ mới vào {MATERIALS_HTML}.")
    else:
        save_json_pretty(OUTPUT_JSON, {r["id"]: r for r in synced_list})


if __name__ == "__main__":
    main()
