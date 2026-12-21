/**
 * MASTER TEMPLATE: Home Facility Detail View
 * Azur Promilia Wiki
 *
 * Renders home facility detail pages in pages/home/<slug>.html
 * using the unified Fincantieri FREMM EVO layout from style.css.
 */
(function () {

  // ── Vật Phẩm Chế Tạo mapping (slug → filter rule) ──────────────────────────
  const FACILITY_CRAFTS = {
    'lodanguyento':   { type: 'furnace',  furnaceStation: 'Lò Đá Nguyên Tố' },
    'coixay':         { type: 'source',   sourcePattern: 'Cối xay' },
    'nhahang':        { type: 'tag',      tag: 'Món Ăn' },
    'phongthu':       { type: 'tag',      tag: 'Đồ Thủ Công' },
    'cuahangluyenkim':{ type: 'names',    names: ['Than Gỗ','Thỏi Phong Đồng','Gạch Trần Thạch','Thỏi Thanh Đồng','Thỏi Kính Thiết','Gạch Kiên Nham','Thỏi Không Thiết'] },
    'cuahangdetmay':  { type: 'names',    names: ['Vải Gai Trăng','Vải Bông Mây'] },
    'xuongthuocda':   { type: 'names',    names: ['Da Thuộc Thô','Da Thuộc Tinh Xảo'] }
  };

  function filterCraftItems(allMats, rule) {
    const vals = Object.values(allMats);
    if (rule.type === 'furnace') {
      return vals.filter(m => m.furnace_station === rule.furnaceStation);
    }
    if (rule.type === 'source') {
      const pat = rule.sourcePattern.toLowerCase();
      return vals.filter(m => Array.isArray(m.acquisition_sources) &&
        m.acquisition_sources.some(s => s.toLowerCase().includes(pat)));
    }
    if (rule.type === 'tag') {
      return vals.filter(m => Array.isArray(m.tags) && m.tags.includes(rule.tag));
    }
    if (rule.type === 'names') {
      const nameSet = new Set(rule.names.map(n => n.toLowerCase()));
      return vals.filter(m => m.name && nameSet.has(m.name.toLowerCase()));
    }
    return [];
  }

  function rarityClass(r) {
    const n = parseInt(r, 10) || 1;
    if (n >= 5) return 'rarity-5';
    if (n >= 4) return 'rarity-4';
    if (n >= 3) return 'rarity-3';
    if (n >= 2) return 'rarity-2';
    return 'rarity-1';
  }

  function renderCraftSection(craftItems) {
    if (!craftItems || craftItems.length === 0) {
      return '<p style="color:var(--text-secondary);font-size:0.9rem;">Chưa có dữ liệu vật phẩm chế tạo.</p>';
    }
    const cards = craftItems.map(m => {
      const imgSrc = (m.image_url || (m.image && m.image.url) || m.image || '');
      const rc = rarityClass(m.rarity);
      return `
        <a class="craft-item-card ${rc}" href="../../pages/materials/${escapeHtml(m.id || '')}.html" title="${escapeHtml(m.name || '')}">
          <div class="craft-item-icon">
            ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(m.name || '')}" loading="lazy">` : '<div class="craft-item-no-img"></div>'}
          </div>
          <div class="craft-item-name">${escapeHtml(m.name || '')}</div>
        </a>`;
    }).join('');
    return `<div class="craft-items-grid">${cards}</div>`;
  }

  function capitalizeFirst(str) {
    if (!str) return str;
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
  const TYPE_VI = {
    '加工': 'Gia Công',
    '装备': 'Trang Bị',
    '料理': 'Nấu Ăn',
    '装饰': 'Trang Trí',
    '家园采集': 'Thu Thập Gia Viên',
    '图腾柱': 'Cột Tổ Tiên',
    '宿舍': 'Ký Túc Xá',
    '饱腹值': 'Độ No',
    '旱田': 'Ruộng Khô',
    '耕作小屋': 'Nhà Canh Tác',
    '良田': 'Ruộng Tốt',
    '孵化': 'Ấp Trứng',
    '交易站': 'Trạm Giao Dịch',
    '元素仓库': 'Kho Nguyên Tố',
    '奇波展示台': 'Bệ Trưng Bày Kibo'
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function findItemInMap(map, keyOrSlug) {
    if (!map || !keyOrSlug) return null;
    if (map[keyOrSlug]) return map[keyOrSlug];
    const values = Object.values(map);
    return values.find(item => item && (item.slug === keyOrSlug || item.id === keyOrSlug)) || null;
  }

  async function fetchHomeItemData(itemKey, rel) {
    if (window.__HOME_DATA__ && (window.__HOME_DATA__.slug === itemKey || window.__HOME_DATA__.id === itemKey)) {
      return window.__HOME_DATA__;
    }
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch(`${rel}data/home/home.json`);
        if (res.ok) {
          const data = await res.json();
          const found = findItemInMap(data, itemKey);
          if (found) return found;
        }
      } catch (err) {
        console.warn('Fetch home.json failed, falling back:', err);
      }
    }
    if (window.AZUR_HOME_DATA) {
      const found = findItemInMap(window.AZUR_HOME_DATA, itemKey);
      if (found) return found;
    }
    try {
      await loadScript(`${rel}data/home/home-bundle.js`);
      const found = findItemInMap(window.AZUR_HOME_DATA, itemKey);
      if (found) return found;
    } catch (err) {
      console.error('Failed to load home-bundle.js fallback:', err);
    }
    return window.__HOME_DATA__ || null;
  }

  function getImageUrl(item) {
    if (!item) return '';
    if (item.image_url) return item.image_url;
    if (item.image && item.image.url) return item.image.url;
    return '';
  }

  function renderHomeMain(item, rel, pagesRel) {
    const displayTitle = item.title || '';
    const rawType = (item.facility && item.facility.typeName) || item.subtitle || 'Khác';
    const typeVi = TYPE_VI[rawType] || rawType;
    const categoryName = item.category || 'Công Trình Gia Viên';
    const imgUrl = getImageUrl(item);
    const introText = item.summary || 'Công trình xây dựng và vận hành trong Gia Viên.';
    const loreText = item.body ? escapeHtml(item.body).replace(/\n/g, '<br>') : escapeHtml(introText);
    const facetEntries = item.facets ? Object.entries(item.facets).filter(([, vals]) => Array.isArray(vals) && vals.length > 0) : [];
    const hasDetailsSection = facetEntries.length > 0 || (Array.isArray(item.relations) && item.relations.length > 0);

    // Craft items — read directly from item.craftItems (stored in JSON)
    const craftItems = Array.isArray(item.craftItems) ? item.craftItems : [];
    const hasCraftSection = craftItems.length > 0;

    const gaugeItems = [
      { id: 'screen-home-overview', label: 'TỔNG QUAN CÔNG TRÌNH', tick: 7 }
    ];
    if (hasCraftSection) {
      gaugeItems.push({ id: 'screen-home-craft', label: 'VẬT PHẨM CHẾ TẠO', tick: 10 });
    }
    if (hasDetailsSection) {
      gaugeItems.push({ id: 'screen-home-details', label: 'THÔNG TIN BỔ SUNG', tick: 13 });
    }

    const activeTicks = new Set(gaugeItems.map(g => g.tick));

    const maxCount = item.facility && item.facility.configuredCount !== undefined
      ? item.facility.configuredCount
      : null;

    const levelTag = Array.isArray(item.tags) && item.tags.length > 0 ? item.tags[0] : '';

    const facetsBoxesHtml = facetEntries
      .map(([k, vals]) => `
        <div class="screen-meta-box">
          <div class="meta-k">${escapeHtml(k)}</div>
          <div class="meta-v">${escapeHtml(vals.join(', '))}</div>
        </div>
      `)
      .join('');

    const relationsHtml = Array.isArray(item.relations) && item.relations.length > 0
      ? `
        <div class="screen-lore-card" style="margin-top: 16px;">
          ${item.relations
            .map(r => `<div><strong>${escapeHtml(r.relation)}:</strong> ${escapeHtml(r.target)}</div>`)
            .join('')}
        </div>`
      : '';

    return `
    <div class="fremm-layout">
      <aside class="fremm-sidebar" id="fremm-sidebar">
        <div class="fremm-breadcrumb-stack">
          <a href="${pagesRel}homepage.html" class="fremm-bc-item fremm-bc-l1">TRANG CHỦ</a>
          <a href="${pagesRel}home.html" class="fremm-bc-item fremm-bc-l2">GIA VIÊN</a>
          <div class="fremm-bc-item fremm-bc-l3">${escapeHtml(displayTitle)}</div>
        </div>

        <div class="fremm-gauge-container" id="fremm-gauge-container">
          <div class="fremm-gauge-ruler" id="fremm-gauge-ruler" aria-hidden="true">
            ${Array.from({ length: 15 }, (_, i) => `<div class="fremm-ruler-tick" data-tick="${i}" style="top: calc(${i} * var(--gauge-tick-spacing, 28px)); opacity: ${activeTicks.has(i) ? '0' : '1'};"></div>`).join('')}
          </div>
          <nav class="fremm-gauge-track" id="fremm-gauge-track">
            ${gaugeItems
              .map(
                (g, idx) => `
              <a href="#${g.id}" class="fremm-gauge-item ${idx === 0 ? 'is-active' : 'is-future'}" data-index="${idx}" data-target="${g.id}" style="top: calc(${g.tick} * var(--gauge-tick-spacing, 28px));">
                <span class="fremm-item-dash"></span>
                <span class="fremm-item-label">${g.label}</span>
              </a>`
              )
              .join('')}
          </nav>
        </div>
      </aside>

      <div class="fremm-content">
        <section id="screen-home-overview" class="detail-screen" data-step="1">
          <div class="screen-header">
            <h2>Tổng Quan Công Trình</h2>
          </div>

          <div class="screen-overview-layout">
            <div class="screen-visual-frame">
              ${imgUrl ? `<img class="screen-visual-icon" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(displayTitle)}">` : ''}
            </div>

            <div class="screen-overview-info">
              <h1>${escapeHtml(displayTitle)}</h1>

              <div class="screen-meta-grid">
                <div class="screen-meta-box">
                  <div class="meta-k">Danh mục</div>
                  <div class="meta-v">${escapeHtml(categoryName)}</div>
                </div>
                <div class="screen-meta-box">
                  <div class="meta-k">Phân loại</div>
                  <div class="meta-v">${escapeHtml(typeVi)}</div>
                </div>
                ${levelTag ? `
                <div class="screen-meta-box">
                  <div class="meta-k">Cấp độ</div>
                  <div class="meta-v">${escapeHtml(levelTag)}</div>
                </div>` : ''}
                ${maxCount !== null ? `
                <div class="screen-meta-box">
                  <div class="meta-k">Số lượng cấu hình</div>
                  <div class="meta-v">${escapeHtml(maxCount)}</div>
                </div>` : ''}
                <div class="screen-meta-box" style="grid-column: 1 / -1;">
                  <div class="meta-k">Giới thiệu</div>
                  <div class="meta-v">${escapeHtml(introText)}</div>
                </div>
              </div>

              <div class="screen-lore-card">
                <div>${loreText}</div>
              </div>
            </div>
          </div>
        </section>

        ${hasCraftSection ? `
        <section id="screen-home-craft" class="detail-screen" data-step="2">
          <div class="screen-header">
            <h2>Vật Phẩm Chế Tạo</h2>
          </div>
          ${renderCraftSection(craftItems)}
        </section>` : ''}

        ${hasDetailsSection ? `
        <section id="screen-home-details" class="detail-screen" data-step="${hasCraftSection ? 3 : 2}">
          <div class="screen-header">
            <h2>Thông Tin Bổ Sung</h2>
          </div>
          ${facetsBoxesHtml ? `<div class="screen-meta-grid">${facetsBoxesHtml}</div>` : ''}
          ${relationsHtml}
        </section>` : ''}
      </div>
    </div>`;
  }

  async function initHomePage() {
    const rootEl = document.getElementById('home-detail-root') || document.querySelector('main.detail-container');
    if (!rootEl) return;

    const itemKey = document.body.dataset.itemId ||
                    new URLSearchParams(window.location.search).get('id') ||
                    window.location.pathname.split('/').pop().replace(/\.html$/, '');

    const depth = document.body.dataset.depth ? parseInt(document.body.dataset.depth, 10) : 2;
    const rel = depth === 1 ? '../' : depth === 2 ? '../../' : '';
    const pagesRel = depth === 2 ? '../' : depth === 1 ? '' : 'pages/';

    if (!itemKey) {
      rootEl.innerHTML = `<div class="empty-state"><p>Không tìm thấy thông tin công trình.</p></div>`;
      return;
    }

    const item = await fetchHomeItemData(itemKey, rel);
    if (!item) {
      rootEl.innerHTML = `
        <div class="empty-state">
          <h2>Không tìm thấy dữ liệu</h2>
          <a href="${pagesRel}home.html" style="color:var(--accent-azure); font-weight:700;">Quay lại danh sách Gia Viên</a>
        </div>`;
      return;
    }

    document.title = `${item.title} - Azur Promilia Wiki`;
    rootEl.innerHTML = renderHomeMain(item, rel, pagesRel);

    if (window.SiteLayout && typeof window.SiteLayout.initFremmGauge === 'function') {
      window.SiteLayout.initFremmGauge();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHomePage);
  } else {
    initHomePage();
  }

  window.HomeTemplate = {
    fetchHomeItemData,
    renderHomeMain,
    initHomePage
  };
})();
