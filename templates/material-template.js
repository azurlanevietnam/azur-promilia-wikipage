/**
 * MASTER TEMPLATE: Material Detail View
 * Azur Promilia Wiki
 * 
 * Dynamically fetches material data from data/materials/materials.json and bundle.js
 * and renders the complete Fincantieri FREMM EVO layout with authentic styling.
 */
(function() {
  const CATEGORY_LABELS = {
    'vu_khi': 'Vũ khí',
    'ao_tren': 'Áo trên',
    'quan_duoi': 'Quần dưới',
    'khuyen_tai': 'Khuyên tai',
    'nhan': 'Nhẫn'
  };

  const RARITY_MAP = {
    5: { name: 'Vàng', cls: 'rarity-val-gold' },
    4: { name: 'Tím', cls: 'rarity-val-purple' },
    3: { name: 'Lam', cls: 'rarity-val-blue' },
    2: { name: 'Lục', cls: 'rarity-val-green' },
    1: { name: 'Trắng', cls: 'rarity-val-white' }
  };

  function getMaterialRarityNumber(m) {
    if (m && m.rarity !== undefined) return Number(m.rarity) || 1;
    return 1;
  }

  function getMaterialRarityInfo(rNum) {
    return RARITY_MAP[rNum] || RARITY_MAP[1];
  }

  function getEquipmentRarityNumber(w) {
    if (w.base_rarity !== undefined) return w.base_rarity + 1;
    if (w.rarity !== undefined) return Number(w.rarity);
    if (w.max_stars && w.max_stars.includes('6')) return 5;
    if (w.max_stars && w.max_stars.includes('5')) return 4;
    return 3;
  }

  function getMaxStarsCount(w) {
    if (w.max_stars) {
      const m = w.max_stars.match(/(\d+)\s*sao/i);
      if (m) return parseInt(m[1], 10);
    }
    if (w.star_ascensions && w.star_ascensions.length > 0) {
      let max = 0;
      w.star_ascensions.forEach(a => {
        const m = (a.star_level || '').match(/(\d+)/);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      if (max > 0) return max;
    }
    const r = getEquipmentRarityNumber(w);
    if (r === 5) return 6;
    if (r === 4) return 3;
    if (r === 3) return 3;
    if (r === 2) return 2;
    return 1;
  }

  function renderCardStarsHtml(count, rel) {
    if (!count || count <= 0) return '';
    const stars = Array.from({ length: count }, () => `<img src="${rel}assets/star.png" class="bwiki-star-unit" alt="★">`).join('');
    return `<div class="bwiki-card-stars">${stars}</div>`;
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

  async function fetchMaterialData(itemId, rel) {
    if (window.__ITEM_DATA__ && window.__ITEM_DATA__.id === itemId && window.__ITEM_DATA__.description) {
      return window.__ITEM_DATA__;
    }
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch(`${rel}data/materials/materials.json`);
        if (res.ok) {
          const mats = await res.json();
          if (mats[itemId]) return mats[itemId];
        }
      } catch (err) {
        console.warn('Fetch materials.json failed, falling back:', err);
      }
    }

    if (window.AZUR_DATA && window.AZUR_DATA.materials && window.AZUR_DATA.materials[itemId]) {
      return window.AZUR_DATA.materials[itemId];
    }

    try {
      await loadScript(`${rel}data/bundle.js`);
      if (window.AZUR_DATA && window.AZUR_DATA.materials && window.AZUR_DATA.materials[itemId]) {
        return window.AZUR_DATA.materials[itemId];
      }
    } catch (e) {
      console.error('Failed to load bundle data fallback:', e);
    }

    return window.__ITEM_DATA__ || null;
  }

  async function getUsedEquipments(itemId, rel) {
    let allEquips = [];

    if (window.AZUR_DATA && window.AZUR_DATA.equipments) {
      allEquips = Array.isArray(window.AZUR_DATA.equipments) ? window.AZUR_DATA.equipments : Object.values(window.AZUR_DATA.equipments);
    } else {
      if (window.location.protocol !== 'file:') {
        try {
          const res = await fetch(`${rel}data/equipments/equipments.json`);
          if (res.ok) {
            allEquips = await res.json();
          }
        } catch (e) {}
      }
      if (allEquips.length === 0 && window.AZUR_DATA && window.AZUR_DATA.equipments) {
        allEquips = Array.isArray(window.AZUR_DATA.equipments) ? window.AZUR_DATA.equipments : Object.values(window.AZUR_DATA.equipments);
      }
      if (allEquips.length === 0 && window.AZUR_DATA && window.AZUR_DATA.weapons) {
        allEquips = Array.isArray(window.AZUR_DATA.weapons) ? window.AZUR_DATA.weapons : Object.values(window.AZUR_DATA.weapons);
      }
      if (allEquips.length === 0) {
        try {
          await loadScript(`${rel}data/bundle.js`);
          if (window.AZUR_DATA && window.AZUR_DATA.equipments) {
            allEquips = Array.isArray(window.AZUR_DATA.equipments) ? window.AZUR_DATA.equipments : Object.values(window.AZUR_DATA.equipments);
          } else if (window.AZUR_DATA && window.AZUR_DATA.weapons) {
            allEquips = Array.isArray(window.AZUR_DATA.weapons) ? window.AZUR_DATA.weapons : Object.values(window.AZUR_DATA.weapons);
          }
        } catch (e) {}
      }
    }

    return allEquips.filter(eq => {
      if (eq.star_ascensions) {
        for (const a of eq.star_ascensions) {
          if (a.upgrade_cost && a.upgrade_cost.some(c => c.material_id === itemId)) return true;
        }
      }
      if (eq.enhancement_materials) {
        for (const eh of eq.enhancement_materials) {
          if (eh.materials && eh.materials.some(m => m.material_id === itemId)) return true;
        }
      }
      if (eq.craft_materials) {
        for (const cm of eq.craft_materials) {
          if (cm.material_id === itemId) return true;
        }
      }
      return false;
    });
  }

  function sortEquipments(equips) {
    const catPriority = { 'vu_khi': 1, 'ao_tren': 2, 'quan_duoi': 3, 'khuyen_tai': 4, 'nhan': 5 };
    return equips.slice().sort((a, b) => {
      // 1. Rarity descending
      const rA = getEquipmentRarityNumber(a);
      const rB = getEquipmentRarityNumber(b);
      if (rB !== rA) return rB - rA;

      // 2. Category order
      const cA = catPriority[a.category] || 99;
      const cB = catPriority[b.category] || 99;
      if (cA !== cB) return cA - cB;

      // 3. Name alphabetical (Vietnamese locale)
      return (a.name || '').localeCompare(b.name || '', 'vi');
    });
  }

  function renderMaterialMain(m, usedEquips, rel, pagesRel) {
    if (!pagesRel) {
      const d = document.body.dataset.depth ? parseInt(document.body.dataset.depth, 10) : 2;
      pagesRel = d === 2 ? '../' : d === 1 ? '' : 'pages/';
    }

    const rNum = getMaterialRarityNumber(m);
    const rarityInfo = getMaterialRarityInfo(rNum);
    const categoryName = m.category || 'Nguyên liệu';
    const introText = m.intro || 'Nguyên liệu cường hóa và thám hiểm.';
    const loreText = m.description ? m.description.replace(/\n/g, '<br>') : introText;

    // Sort equipments
    const sortedEquips = sortEquipments(usedEquips);

    // Identify unique categories among used equipments
    const usedCatSet = new Set(sortedEquips.map(e => e.category || 'vu_khi'));
    const availableCats = ['vu_khi', 'ao_tren', 'quan_duoi', 'khuyen_tai', 'nhan']
      .filter(c => usedCatSet.has(c))
      .map(c => ({ id: c, label: CATEGORY_LABELS[c] || c }));

    const sortedEquipsCardsHtml = sortedEquips.map(w => {
      const wRarity = getEquipmentRarityNumber(w);
      const starCount = getMaxStarsCount(w);
      const catKey = w.category || 'vu_khi';
      return `
        <a href="${pagesRel}equipments/${w.id}.html" class="bwiki-item-card r${wRarity}" data-eq-category="${catKey}" title="${w.name} (${CATEGORY_LABELS[catKey] || 'Trang bị'})">
          <div class="bwiki-item-visual">
            <img class="bwiki-item-img" src="${rel}assets/equipment/${w.id}.png" alt="${w.name}" loading="lazy">
          </div>
          ${renderCardStarsHtml(starCount, rel)}
          <div class="bwiki-item-name-box">
            <span class="bwiki-item-name-text">${w.name}</span>
          </div>
        </a>`;
    }).join('');

    // Sources badges
    const sources = m.acquisition_sources || [];
    const sourceBadgesHtml = sources.map(s => `
      <div class="source-badge">
        <span>✦</span>
        <span>${s}</span>
      </div>
    `).join('');

    return `
    <div class="fremm-layout">
      
      <!-- LEFT RAIL: Integrated Breadcrumb Stack + Dynamic Vertical Gauge -->
      <aside class="fremm-sidebar" id="fremm-sidebar">
        <div class="fremm-breadcrumb-stack">
          <a href="${pagesRel}homepage.html" class="fremm-bc-item fremm-bc-l1">TRANG CHỦ</a>
          <a href="${pagesRel}materials.html" class="fremm-bc-item fremm-bc-l2">NGUYÊN LIỆU</a>
          <div class="fremm-bc-item fremm-bc-l3">${m.name}</div>
        </div>

        <div class="fremm-gauge-container" id="fremm-gauge-container">
          <div class="fremm-gauge-ruler" id="fremm-gauge-ruler" aria-hidden="true">
            ${Array.from({length: 15}, (_, i) => `<div class="fremm-ruler-tick" data-tick="${i}" style="top: calc(${i} * var(--gauge-tick-spacing, 28px)); opacity: ${[7, 13, 14].includes(i) ? '0' : '1'};"></div>`).join('')}
          </div>
          <nav class="fremm-gauge-track" id="fremm-gauge-track">
            <a href="#screen-mat-overview" class="fremm-gauge-item is-active" data-index="0" data-target="screen-mat-overview" style="top: calc(7 * var(--gauge-tick-spacing, 28px));">
              <span class="fremm-item-dash"></span>
              <span class="fremm-item-label">TỔNG QUAN NGUYÊN LIỆU</span>
            </a>
            <a href="#screen-mat-equipments" class="fremm-gauge-item is-future" data-index="1" data-target="screen-mat-equipments" style="top: calc(13 * var(--gauge-tick-spacing, 28px));">
              <span class="fremm-item-dash"></span>
              <span class="fremm-item-label">${Array.isArray(m.recipe) && m.recipe.length > 0 ? 'CÔNG THỨC' : 'TRANG BỊ SỬ DỤNG'}</span>
            </a>
            <a href="#screen-mat-sources" class="fremm-gauge-item is-future" data-index="2" data-target="screen-mat-sources" style="top: calc(14 * var(--gauge-tick-spacing, 28px));">
              <span class="fremm-item-dash"></span>
              <span class="fremm-item-label">NGUỒN GỐC THU THẬP</span>
            </a>
          </nav>
        </div>
      </aside>

      <!-- RIGHT COLUMN: INDEPENDENT SCREEN SECTIONS -->
      <div class="fremm-content">
        
        <!-- SCREEN 1: TỔNG QUAN NGUYÊN LIỆU -->
        <section id="screen-mat-overview" class="detail-screen" data-step="1">
          <div class="screen-header">
            <h2>Tổng Quan Nguyên Liệu</h2>
          </div>

          <div class="screen-overview-layout">
            <div class="screen-visual-frame r${rNum}-frame">
              <img class="screen-visual-icon" src="${m.image ? (m.image.startsWith('http') || m.image.startsWith('/') ? m.image : `${rel}${m.image.replace(/^(\.\.\/)+/, '')}`) : `${rel}assets/materials/${m.id}.png`}" alt="${m.name}">
              <div class="screen-stars-row" title="${rNum} sao">
                ${Array.from({ length: rNum }, () => `<img src="${rel}assets/star.png" class="screen-star-unit" alt="★">`).join('')}
              </div>
            </div>

            <div class="screen-overview-info">
              <h1>${m.name}</h1>
              <div class="screen-overview-original-name">${m.original_name ? `CN: ${m.original_name}` : ''}</div>

              <div class="screen-meta-grid">
                <div class="screen-meta-box">
                  <div class="meta-k">Phân loại</div>
                  <div class="meta-v">${categoryName}</div>
                </div>
                <div class="screen-meta-box">
                  <div class="meta-k">Độ hiếm</div>
                  <div class="meta-v ${rarityInfo.cls}">${rarityInfo.name}</div>
                </div>
                ${m.sell_price !== undefined ? (() => {
                  const currencyId = m.sell_currency || 'dongxulaplanh';
                  return `
                <div class="screen-meta-box">
                  <div class="meta-k">Giá bán</div>
                  <div class="meta-v" style="display:flex;align-items:center;gap:6px;">
                    <span>${m.sell_price}</span>
                    <a href="${rel}pages/materials/${currencyId}.html" title="Đồng Xu Lấp Lánh" style="display:inline-flex;align-items:center;">
                      <img src="${rel}assets/materials/${currencyId}.png" alt="Đồng Xu Lấp Lánh" style="width:18px;height:18px;object-fit:contain;border-radius:0;">
                    </a>
                  </div>
                </div>`;
                })() : ''}
                ${m.kibo_satiety !== undefined ? `
                <div class="screen-meta-box">
                  <div class="meta-k">Độ no Kibo</div>
                  <div class="meta-v">${m.kibo_satiety}</div>
                </div>` : ''}
                <div class="screen-meta-box" style="grid-column: 1 / -1;">
                  <div class="meta-k">Giới thiệu</div>
                  <div class="meta-v" title="${introText}">${introText}</div>
                </div>
              </div>

              <div class="screen-lore-card">
                <div>${loreText}</div>
              </div>
            </div>
          </div>
        </section>

        <!-- SCREEN 2: CÔNG THỨC / TRANG BỊ SỬ DỤNG -->
        <section id="screen-mat-equipments" class="detail-screen" data-step="2">
          <div class="screen-header">
            <h2>${Array.isArray(m.recipe) && m.recipe.length > 0 ? 'Công Thức' : 'Trang Bị Sử Dụng'}</h2>
          </div>

          ${Array.isArray(m.recipe) && m.recipe.length > 0 ? `
            <div class="bwiki-items-grid" style="justify-content: flex-start; align-items: flex-start;">
              ${m.recipe.map(r => {
                const imgSrc = r.image
                  ? (r.image.startsWith('http') || r.image.startsWith('/') ? r.image : `${rel}${r.image.replace(/^(\.\.\/)+/, '')}`)
                  : (r.id ? `${rel}assets/materials/${r.id}.png` : `${rel}assets/materials/${m.id}.png`);
                const rRarity = r.rarity || 1;
                const inner = `
                  <div class="bwiki-item-visual">
                    <img src="${imgSrc}" class="bwiki-item-img" alt="${r.name}" loading="lazy">
                  </div>
                  <div class="bwiki-item-name-box">
                    <span class="bwiki-item-name-text">${r.name}</span>
                  </div>
                `;
                const cardHtml = r.id
                  ? `<a href="${rel}pages/materials/${r.id}.html" class="bwiki-item-card r${rRarity}" title="${r.name}">${inner}</a>`
                  : `<div class="bwiki-item-card r${rRarity}" title="${r.name}">${inner}</div>`;
                return `
                  <div style="display: flex; flex-direction: column; align-items: center; gap: 2px;">
                    ${cardHtml}
                    <div style="font-size: 1.05rem; font-weight: 700; color: var(--text-primary, #1f2937); line-height: 1.1; margin-top: -1px;">x${r.quantity}</div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : sortedEquips.length > 0 ? `
            ${availableCats.length > 1 ? `
              <div class="mat-equips-toolbar">
                <div class="mat-cat-filter-tabs" id="mat-cat-filter-tabs">
                  <button type="button" class="mat-filter-tab active" data-cat="all">Tất cả</button>
                  ${availableCats.map(c => `<button type="button" class="mat-filter-tab" data-cat="${c.id}">${c.label}</button>`).join('')}
                </div>
              </div>
            ` : ''}
            <div class="bwiki-items-grid" id="mat-equips-grid" style="justify-content: flex-start;">
              ${sortedEquipsCardsHtml}
            </div>
          ` : `
            <div class="empty-state">
              <p>Hiện chưa có trang bị nào trong cơ sở dữ liệu yêu cầu nguyên liệu này để cường hóa hoặc thăng cấp.</p>
            </div>
          `}
        </section>

        <!-- SCREEN 3: NGUỒN GỐC THU THẬP -->
        <section id="screen-mat-sources" class="detail-screen" data-step="3">
          <div class="screen-header">
            <h2>Nguồn Gốc Thu Thập</h2>
          </div>

          <div class="source-badges">
            ${sourceBadgesHtml || '<div class="source-badge"><span>✦</span><span>Ủy thác thám hiểm & Sản vật Mục Trường</span></div>'}
          </div>
        </section>

      </div>
    </div>`;
  }

  function initMaterialInteractivity() {
    if (window.SiteLayout && typeof window.SiteLayout.initFremmGauge === 'function') {
      window.SiteLayout.initFremmGauge();
    }


    // Filter toolbar handling
    const filterTabs = document.querySelectorAll('.mat-filter-tab');
    const equipCards = document.querySelectorAll('#mat-equips-grid .bwiki-item-card');

    filterTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        filterTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        const selectedCat = tab.dataset.cat;
        equipCards.forEach(card => {
          if (selectedCat === 'all' || card.dataset.eqCategory === selectedCat) {
            card.style.display = '';
          } else {
            card.style.display = 'none';
          }
        });
      });
    });
  }

  async function initMaterialPage() {
    const rootEl = document.getElementById('material-detail-root') || document.querySelector('main.detail-container');
    if (!rootEl) return;

    const itemId = document.body.dataset.itemId ||
                   new URLSearchParams(window.location.search).get('id') ||
                   window.location.pathname.split('/').pop().replace(/\.html$/, '');

    if (!itemId) {
      rootEl.innerHTML = `<div class="empty-state"><p>Không tìm thấy mã nguyên liệu.</p></div>`;
      return;
    }

    const depth = document.body.dataset.depth ? parseInt(document.body.dataset.depth, 10) : 2;
    const rel = depth === 1 ? '../' : depth === 2 ? '../../' : '';
    const pagesRel = depth === 2 ? '../' : depth === 1 ? '' : 'pages/';

    rootEl.innerHTML = `<div style="text-align:center; padding: 100px 0; color: #64748b;">Đang tải dữ liệu nguyên liệu...</div>`;

    const material = await fetchMaterialData(itemId, rel);
    if (!material) {
      rootEl.innerHTML = `
        <div class="empty-state">
          <h2>Không tìm thấy dữ liệu</h2>
          <p>Không thể tải dữ liệu nguyên liệu từ cơ sở dữ liệu: <code>${itemId}</code></p>
          <a href="${pagesRel}materials.html" style="color:var(--accent-azure); font-weight:700;">Quay lại danh sách nguyên liệu</a>
        </div>`;
      return;
    }

    const usedEquips = await getUsedEquipments(itemId, rel);

    document.title = `${material.name} - Azur Promilia Wiki`;
    rootEl.innerHTML = renderMaterialMain(material, usedEquips, rel, pagesRel);
    initMaterialInteractivity();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMaterialPage);
  } else {
    initMaterialPage();
  }

  window.MaterialTemplate = {
    fetchMaterialData,
    renderMaterialMain,
    initMaterialPage
  };
})();
