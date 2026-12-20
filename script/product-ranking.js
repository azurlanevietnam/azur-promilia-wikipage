/**
 * Xếp Hạng Sản Phẩm - Azur Promilia Wiki
 * Tab 1: Giá bán ra / Giá nguyên liệu gốc (cao -> thấp) - Món Ăn & Thủ Công Mỹ Nghệ
 * Tab 2: Độ no Kibo / Giá nguyên liệu gốc (cao -> thấp) - Món Ăn
 */
(function () {
  const RARITY_INFO = {
    5: { name: 'Vàng', cls: 'r5' },
    4: { name: 'Tím', cls: 'r4' },
    3: { name: 'Lam', cls: 'r3' },
    2: { name: 'Lục', cls: 'r2' },
    1: { name: 'Trắng', cls: 'r1' }
  };

  let state = {
    tab: 'profit',
    rarity: 'all',
    search: '',
    rows: []
  };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function loadMaterialsMap() {
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('../data/materials/materials.json');
        if (res.ok) return await res.json();
      } catch (err) {
        console.warn('Fetch materials.json failed, falling back:', err);
      }
    }
    if (window.AZUR_DATA && window.AZUR_DATA.materials) {
      return window.AZUR_DATA.materials;
    }
    await loadScript('../data/bundle.js');
    return (window.AZUR_DATA && window.AZUR_DATA.materials) || {};
  }

  function normalizeImg(img, id) {
    if (!img) return `../assets/materials/${id}.png`;
    if (img.startsWith('http') || img.startsWith('/')) return img;
    return `../${img.replace(/^(\.\.\/)+/, '')}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Đệ quy tính tổng giá nguyên liệu gốc và gom số lượng từng nguyên liệu gốc.
   * Trả về { cost, breakdown } hoặc null nếu thiếu giá bán ở bất kỳ nguyên liệu gốc nào.
   */
  function resolveRawCost(item, matsMap, multiplier = 1, visited = new Set(), breakdown = new Map()) {
    if (!item || visited.has(item.id)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(item.id);

    const unitPrice =
      item.sell_price !== undefined && item.sell_price !== null
        ? item.sell_price
        : item.purchase_price;

    if (
      (item.is_base_material && unitPrice !== undefined && unitPrice !== null) ||
      !Array.isArray(item.recipe) ||
      item.recipe.length === 0
    ) {
      if (unitPrice === undefined || unitPrice === null) return null;
      const existing = breakdown.get(item.id) || {
        id: item.id,
        name: item.name,
        image: normalizeImg(item.image, item.id),
        qty: 0
      };
      existing.qty += multiplier;
      breakdown.set(item.id, existing);
      return unitPrice * multiplier;
    }

    let total = 0;
    for (const req of item.recipe) {
      const ref = req.id ? matsMap[req.id] : null;
      if (!ref) return null;
      const subCost = resolveRawCost(ref, matsMap, multiplier * (req.quantity || 1), nextVisited, breakdown);
      if (subCost === null) return null;
      total += subCost;
    }
    return total;
  }

  function buildProductRows(matsMap) {
    const rows = [];
    for (const m of Object.values(matsMap)) {
      const tags = Array.isArray(m.tags) ? m.tags : [];
      const isFood = tags.includes('Món Ăn') || m.source_type === 'food';
      const isHandmade = tags.includes('Thủ Công Mỹ Nghệ');
      if ((!isFood && !isHandmade) || !Array.isArray(m.recipe) || m.recipe.length === 0) continue;

      const breakdown = new Map();
      const rawCost = resolveRawCost(m, matsMap, 1, new Set(), breakdown);
      if (!rawCost || rawCost <= 0) continue;

      const sellPrice =
        typeof m.sell_price === 'number'
          ? m.sell_price
          : typeof m.purchase_price === 'number'
            ? m.purchase_price
            : null;
      const kiboSatiety = typeof m.kibo_satiety === 'number' ? m.kibo_satiety : null;

      rows.push({
        id: m.id,
        name: m.name,
        rarity: Number(m.rarity) || 1,
        image: normalizeImg(m.image, m.id),
        rawCost,
        rawBreakdown: Array.from(breakdown.values()),
        sellPrice,
        kiboSatiety,
        profitRatio: sellPrice !== null ? sellPrice / rawCost : null,
        satietyRatio: kiboSatiety !== null ? kiboSatiety / rawCost : null
      });
    }
    return rows;
  }

  function renderTable() {
    const container = document.getElementById('food-rank-content');
    if (!container) return;

    const isProfit = state.tab === 'profit';
    const q = state.search.trim().toLowerCase();

    const filtered = state.rows
      .filter(r => {
        if (isProfit && r.profitRatio === null) return false;
        if (!isProfit && r.satietyRatio === null) return false;
        if (state.rarity !== 'all' && String(r.rarity) !== state.rarity) return false;
        if (q && !r.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const ratioA = isProfit ? a.profitRatio : a.satietyRatio;
        const ratioB = isProfit ? b.profitRatio : b.satietyRatio;
        if (ratioB !== ratioA) return ratioB - ratioA;
        if (b.rarity !== a.rarity) return b.rarity - a.rarity;
        return a.name.localeCompare(b.name, 'vi');
      });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="food-rank-empty">Không tìm thấy sản phẩm phù hợp.</div>';
      return;
    }

    const coinIcon = '../assets/materials/dongxulaplanh.png';
    const metricHeader = isProfit ? 'Giá Bán' : 'Độ No Kibo';
    const ratioHeader = isProfit ? 'Tỉ Lệ Bán / Gốc' : 'Tỉ Lệ No / Gốc';

    const rowsHtml = filtered.map((r, idx) => {
      const rank = idx + 1;
      const topCls = rank <= 3 ? `top-${rank}` : '';
      const rInfo = RARITY_INFO[r.rarity] || RARITY_INFO[1];
      const rawHtml = r.rawBreakdown.map(b => `
        <a href="materials/${escapeHtml(b.id)}.html" class="food-raw-entry" title="${escapeHtml(b.name)}">
          <img src="${escapeHtml(b.image)}" class="food-raw-icon" alt="${escapeHtml(b.name)}" loading="lazy" />
          <span>${escapeHtml(b.name)} × ${b.qty}</span>
        </a>
      `).join('');

      const metricCell = isProfit
        ? `<span class="food-price-inline"><span>${r.sellPrice.toLocaleString('vi-VN')}</span><img src="${coinIcon}" class="food-coin-icon" alt="Đồng Xu Lấp Lánh" /></span>`
        : `${r.kiboSatiety.toLocaleString('vi-VN')}`;

      const ratioVal = isProfit ? r.profitRatio : r.satietyRatio;
      const ratioText = isProfit ? `${ratioVal.toFixed(2)}×` : ratioVal.toFixed(2);

      return `
        <tr>
          <td class="food-rank-pos ${topCls}">${rank}</td>
          <td>
            <a href="materials/${escapeHtml(r.id)}.html" class="food-rank-item-link">
              <img src="${escapeHtml(r.image)}" class="food-rank-item-img" alt="${escapeHtml(r.name)}" loading="lazy" />
              <div>
                <div class="food-rank-item-name">${escapeHtml(r.name)}</div>
                <div class="food-rank-rarity-text ${rInfo.cls}">${rInfo.name}</div>
              </div>
            </a>
          </td>
          <td>
            <div class="food-raw-list">${rawHtml}</div>
          </td>
          <td class="food-num-cell">
            <span class="food-price-inline">
              <span>${r.rawCost.toLocaleString('vi-VN')}</span>
              <img src="${coinIcon}" class="food-coin-icon" alt="Đồng Xu Lấp Lánh" />
            </span>
          </td>
          <td class="food-num-cell">${metricCell}</td>
          <td class="food-ratio-cell">${ratioText}</td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <table class="food-rank-table">
        <thead>
          <tr>
            <th>Hạng</th>
            <th>Sản Phẩm</th>
            <th>Nguyên Liệu Gốc</th>
            <th class="num-col">Giá Nguyên Liệu Gốc</th>
            <th class="num-col">${metricHeader}</th>
            <th class="num-col">${ratioHeader}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function bindEvents() {
    document.querySelectorAll('.food-rank-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (!tab || tab === state.tab) return;
        state.tab = tab;
        document.querySelectorAll('.food-rank-tab').forEach(b => {
          const active = b.dataset.tab === tab;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderTable();
      });
    });

    document.querySelectorAll('.food-rarity-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.rarity = btn.dataset.rarity || 'all';
        document.querySelectorAll('.food-rarity-btn').forEach(b => {
          b.classList.toggle('active', b === btn);
        });
        renderTable();
      });
    });

    const searchInput = document.getElementById('food-rank-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.search = searchInput.value;
        renderTable();
      });
    }
  }

  async function init() {
    bindEvents();
    const matsMap = await loadMaterialsMap();
    state.rows = buildProductRows(matsMap);
    renderTable();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
