/**
 * Công Trình Gia Viên - Azur Promilia Wiki
 */
(function () {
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

  const MAIN_TYPES = new Set(['加工', '装饰', '图腾柱', '家园采集', '装备']);

  let state = {
    type: 'all',
    search: '',
    items: []
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function loadFacilities() {
    try {
      const res = await fetch('../data/home/home.json');
      if (!res.ok) return [];
      const data = await res.json();
      return Object.values(data).filter(item => item && item.category === '家园设施');
    } catch (err) {
      console.warn('Failed to load home.json:', err);
      return [];
    }
  }

  function renderGrid() {
    const container = document.getElementById('home-fac-grid');
    if (!container) return;

    const q = state.search.trim().toLowerCase();
    const filtered = state.items.filter(item => {
      const rawType = (item.facility && item.facility.typeName) || item.subtitle || '';
      if (state.type === 'other') {
        if (MAIN_TYPES.has(rawType)) return false;
      } else if (state.type !== 'all' && rawType !== state.type) {
        return false;
      }
      if (q) {
        const title = (item.title || '').toLowerCase();
        const summary = (item.summary || '').toLowerCase();
        const typeVi = (TYPE_VI[rawType] || rawType).toLowerCase();
        if (!title.includes(q) && !summary.includes(q) && !typeVi.includes(q)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="home-fac-empty">Không tìm thấy công trình phù hợp.</div>';
      return;
    }

    container.innerHTML = filtered
      .map(item => {
        const rawType = (item.facility && item.facility.typeName) || item.subtitle || 'Khác';
        const typeVi = TYPE_VI[rawType] || rawType;
        const img = item.image_url || '';
        const desc = item.summary || item.body || '';
        return `
          <article class="home-fac-card">
            <img src="${escapeHtml(img)}" class="home-fac-img" alt="${escapeHtml(item.title)}" loading="lazy" />
            <div class="home-fac-info">
              <h2 class="home-fac-title">${escapeHtml(item.title)}</h2>
              <div class="home-fac-type">${escapeHtml(typeVi)}</div>
              <p class="home-fac-desc">${escapeHtml(desc)}</p>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function bindEvents() {
    document.querySelectorAll('.home-fac-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.type = btn.dataset.type || 'all';
        document.querySelectorAll('.home-fac-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderGrid();
      });
    });

    const searchInput = document.getElementById('home-fac-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.search = searchInput.value;
        renderGrid();
      });
    }
  }

  async function init() {
    bindEvents();
    state.items = await loadFacilities();
    renderGrid();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
