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
import io
import json
import re
import time
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

import requests

# ─────────────────── Config ───────────────────
BASE_URL = "https://promilia.wiki"
CATALOG_URL = f"{BASE_URL}/content/v2/catalogs/items.json.gz"
OUTPUT_DIR = Path("data/materials")
OUTPUT_JSON = OUTPUT_DIR / "items_daoju.json"
MATERIALS_JSON = OUTPUT_DIR / "materials.json"

DEFAULT_MAIN_TAG = "道具"
DEFAULT_SUBTAGS = ["料理材料", "材料", "药剂"]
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


# ─────────────────── Step 1: Download Catalog ───────────────────
def download_catalog() -> list[dict]:
    """Tải items.json.gz từ promilia.wiki."""
    print(f"[Catalog] Đang tải: {CATALOG_URL}")
    resp = requests.get(CATALOG_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    with gzip.GzipFile(fileobj=io.BytesIO(resp.content)) as gz:
        data = json.loads(gz.read().decode("utf-8"))
    items = data.get("items", []) if isinstance(data, dict) else data
    print(f"[Catalog] Tổng {len(items)} items.")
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


def main() -> None:
    parser = argparse.ArgumentParser(description="Cào dữ liệu items (道具) từ promilia.wiki")
    parser.add_argument("--subtags", nargs="*", default=DEFAULT_SUBTAGS, help="Các tag phụ cần lọc (mặc định: 食用作物 种子)")
    parser.add_argument("--all", action="store_true", help="Lấy tất cả items có tag chính 道具 (bỏ qua lọc tag phụ)")
    parser.add_argument("--limit", type=int, default=None, help="Giới hạn số lượng item để test nhanh")
    parser.add_argument("--merge", action="store_true", help="Gộp kết quả vào data/materials/materials.json")
    parser.add_argument("--check", action="store_true", help="Chỉ kiểm tra file output hiện có")
    args = parser.parse_args()

    if args.check:
        check_output(OUTPUT_JSON)
        return

    catalog = download_catalog()
    subtags = None if args.all else args.subtags
    targets = filter_items(catalog, main_tag=DEFAULT_MAIN_TAG, subtags=subtags)
    if args.limit:
        targets = targets[: args.limit]

    results: dict[str, dict] = {}
    for idx, cat_item in enumerate(targets, 1):
        detail_url = cat_item.get("detailUrl")
        detail = None
        if detail_url:
            try:
                detail = fetch_detail(detail_url)
            except Exception as exc:
                print(f"  [Warn] Lỗi tải detail {detail_url}: {exc}")
        record = build_item_record(cat_item, detail)
        results[record.id] = asdict(record)
        if idx % 20 == 0 or idx == len(targets):
            print(f"[Progress] {idx}/{len(targets)} items...")
        if DELAY_SEC > 0:
            time.sleep(DELAY_SEC)

    save_json_pretty(OUTPUT_JSON, results)

    if args.merge:
        existing = {}
        if MATERIALS_JSON.exists():
            existing = json.load(open(MATERIALS_JSON, encoding="utf-8"))
        # Map original_name -> existing key để hợp nhất bản ghi trùng
        orig_to_key = {
            v.get("original_name"): k
            for k, v in existing.items()
            if isinstance(v, dict) and v.get("original_name")
        }
        for rec_id, rec in results.items():
            orig = rec.get("original_name")
            if orig and orig in orig_to_key:
                old_key = orig_to_key[orig]
                old_rec = existing[old_key]
                merged = {**rec, **old_rec}
                # Cập nhật các trường mới nếu bản ghi cũ chưa có
                for field_name in ("wiki_id", "tags", "tags_zh", "url"):
                    if rec.get(field_name) and not old_rec.get(field_name):
                        merged[field_name] = rec[field_name]
                existing[old_key] = merged
            else:
                existing[rec_id] = rec
        save_json_pretty(MATERIALS_JSON, existing)


if __name__ == "__main__":
    main()
