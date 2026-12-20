/**
 * Gia Viên Wiki (Dynamic List & Detail Renderer) - Azur Promilia Wiki
 * Loads all records dynamically from data/home/home.json (with file:// fallback).
 */
(function () {
  const PAGE_SIZE = 48;

  const state = {
    category: 'all',
    search: '',
    page: 1,
    items: [],
    map: {}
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

  async function loadHomeData() {
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('../data/home/home.json');
        if (res.ok) return await res.json();
      } catch (err) {
        console.warn('Fetch home.json failed, falling back:', err);
      }
    }
    if (window.AZUR_HOME_DATA) {
      return window.AZUR_HOME_DATA;
    }
    try {
      await loadScript('../data/home/home-bundle.js');
      return window.AZUR_HOME_DATA || {};
    } catch (err) {
      console.warn('Failed to load home-bundle.js:', err);
      return {};
    }
  }

  function getImageUrl(item) {
    if (!item) return '';
    if (item.image_url) return item.image_url;
    if (item.image && item.image.url) return item.image.url;
    return '';
  }

  function getDetailHref(id) {
    return `home-detail.html?id=${encodeURIComponent(id)}`;
  }

  function renderCategoryFilters() {
    const root = document.getElementById('home-wiki-cat-filters');
    if (!root) return;

    const cats = [];
    const seen = new Set();
    for (const item of state.items) {
      const c = item && item.category;
      if (c && !seen.has(c)) {
        seen.add(c);
        cats.push(c);
      }
    }

    const buttons = [
      `<button type="button" class="home-wiki-btn ${state.category === 'all' ? 'active' : ''}" data-cat="all">Tất cả</button>`,
      ...cats.map(
        c =>
          `<button type="button" class="home-wiki-btn ${state.category === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
    ];

    root.innerHTML = buttons.join('');
    root.querySelectorAll('.home-wiki-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat || 'all';
        state.page = 1;
        root.querySelectorAll('.home-wiki-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderGrid();
      });
    });
  }

  function renderGrid() {
    const container = document.getElementById('home-wiki-grid');
    const pagRoot = document.getElementById('home-wiki-pagination');
    if (!container) return;

    const q = state.search.trim().toLowerCase();
    const filtered = state.items.filter(item => {
      if (!item) return false;
      if (state.category !== 'all' && item.category !== state.category) return false;
      if (q) {
        const title = (item.title || '').toLowerCase();
        const summary = (item.summary || '').toLowerCase();
        const subtitle = (item.subtitle || '').toLowerCase();
        const cat = (item.category || '').toLowerCase();
        if (!title.includes(q) && !summary.includes(q) && !subtitle.includes(q) && !cat.includes(q)) {
          return false;
        }
      }
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="home-wiki-empty">Không tìm thấy dữ liệu phù hợp.</div>';
      if (pagRoot) pagRoot.innerHTML = '';
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    container.innerHTML = pageItems
      .map(item => {
        const img = getImageUrl(item);
        const sub = item.subtitle ? `${item.category} · ${item.subtitle}` : item.category || '';
        const desc = item.summary || item.body || '';
        return `
          <a href="${getDetailHref(item.id)}" class="home-wiki-card">
            ${img ? `<img src="${escapeHtml(img)}" class="home-wiki-img" alt="${escapeHtml(item.title)}" loading="lazy" />` : '<div class="home-wiki-img"></div>'}
            <div class="home-wiki-info">
              <h2 class="home-wiki-title">${escapeHtml(item.title)}</h2>
              <div class="home-wiki-cat">${escapeHtml(sub)}</div>
              <p class="home-wiki-desc">${escapeHtml(desc)}</p>
            </div>
          </a>
        `;
      })
      .join('');

    if (pagRoot) {
      if (totalPages <= 1) {
        pagRoot.innerHTML = '';
      } else {
        pagRoot.innerHTML = `
          <button type="button" class="home-wiki-btn" id="home-prev-page" ${state.page <= 1 ? 'disabled' : ''}>Trang trước</button>
          <button type="button" class="home-wiki-btn" id="home-next-page" ${state.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
        `;
        const prev = document.getElementById('home-prev-page');
        const next = document.getElementById('home-next-page');
        if (prev) {
          prev.addEventListener('click', () => {
            if (state.page > 1) {
              state.page--;
              renderGrid();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          });
        }
        if (next) {
          next.addEventListener('click', () => {
            if (state.page < totalPages) {
              state.page++;
              renderGrid();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          });
        }
      }
    }
  }

  function renderDetail() {
    const root = document.getElementById('home-detail-root');
    if (!root) return;

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id') || '';
    const item = state.map[id];

    if (!item) {
      root.innerHTML = `
        <div class="home-wiki-empty">
          Không tìm thấy bản ghi.
          <div style="margin-top: 16px;">
            <a href="home.html" class="home-wiki-btn">Quay lại Gia Viên</a>
          </div>
        </div>
      `;
      return;
    }

    document.title = `${item.title} - Azur Promilia Wiki`;
    const img = getImageUrl(item);
    const sub = item.subtitle ? `${item.category} · ${item.subtitle}` : item.category || '';

    const attrsHtml =
      Array.isArray(item.attributes) && item.attributes.length > 0
        ? `
        <section class="home-detail-section">
          <h2>Thuộc Tính</h2>
          <table class="home-detail-table">
            <tbody>
              ${item.attributes
                .map(
                  a => `
                <tr>
                  <th>${escapeHtml(a.label)}</th>
                  <td>${escapeHtml(a.value)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `
        : '';

    const matsHtml =
      Array.isArray(item.materials) && item.materials.length > 0
        ? `
        <section class="home-detail-section">
          <h2>Nguyên Liệu</h2>
          <table class="home-detail-table">
            <tbody>
              ${item.materials
                .map(
                  m => `
                <tr>
                  <th>${escapeHtml(m.name)}</th>
                  <td>x${escapeHtml(m.quantity ?? m.count ?? 1)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `
        : '';

    const rewardsHtml =
      Array.isArray(item.rewards) && item.rewards.length > 0
        ? `
        <section class="home-detail-section">
          <h2>Phần Thưởng / Sản Phẩm</h2>
          <table class="home-detail-table">
            <tbody>
              ${item.rewards
                .map(
                  r => `
                <tr>
                  <th>${escapeHtml(r.name)}</th>
                  <td>${r.quantity !== undefined ? `x${escapeHtml(r.quantity)}` : ''}${r.note ? ` (${escapeHtml(r.note)})` : ''}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `
        : '';

    const relationsHtml =
      Array.isArray(item.relations) && item.relations.length > 0
        ? `
        <section class="home-detail-section">
          <h2>Liên Kết</h2>
          <table class="home-detail-table">
            <tbody>
              ${item.relations
                .map(rel => {
                  const targetHtml = rel.targetId && state.map[rel.targetId]
                    ? `<a href="${getDetailHref(rel.targetId)}">${escapeHtml(rel.target)}</a>`
                    : escapeHtml(rel.target);
                  return `
                  <tr>
                    <th>${escapeHtml(rel.relation)}</th>
                    <td>${targetHtml}</td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </section>
      `
        : '';

    root.innerHTML = `
      <div style="margin-bottom: 18px;">
        <a href="home.html" class="home-wiki-btn">← Gia Viên</a>
      </div>
      <div class="home-detail-hero">
        ${img ? `<img src="${escapeHtml(img)}" class="home-detail-img" alt="${escapeHtml(item.title)}" />` : ''}
        <div class="home-detail-head">
          <h1>${escapeHtml(item.title)}</h1>
          <div class="home-detail-sub">${escapeHtml(sub)}</div>
          <p class="home-detail-body">${escapeHtml(item.body || item.summary || '')}</p>
        </div>
      </div>
      ${attrsHtml}
      ${matsHtml}
      ${rewardsHtml}
      ${relationsHtml}
    `;
  }

  async function init() {
    const data = await loadHomeData();
    state.map = data || {};
    state.items = Object.values(state.map);

    if (document.body.dataset.homeView === 'detail') {
      renderDetail();
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const catParam = params.get('cat') || document.body.dataset.homeCategory;
    if (catParam) state.category = catParam;

    renderCategoryFilters();
    const searchInput = document.getElementById('home-wiki-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.search = searchInput.value;
        state.page = 1;
        renderGrid();
      });
    }
    renderGrid();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
