(() => {
  const SATIETY_PER_SEC = 0.2; // 5s tiêu thụ 1 đơn vị độ no
  const FOOD_TIME_SEC = 1; // Bánh Bột Lọc Nhân Mặn: 1s
  const FOOD_COST_SATIETY = FOOD_TIME_SEC * SATIETY_PER_SEC; // 0.2
  const CREPE_TIME_SEC = 25; // 11s thành phẩm + 14s xay bột
  const CREPE_COST_SATIETY = CREPE_TIME_SEC * SATIETY_PER_SEC; // 5
  const CRAFT_TIME_SEC = 32; // 12s thành phẩm + 20s thành phần
  const CRAFT_COST_SATIETY = CRAFT_TIME_SEC * SATIETY_PER_SEC; // 6.4

  const WHEAT_PER_FOOD = 4; // 4 Lúa Mì Vàng / Bánh Bột Lọc Nhân Mặn
  const WHEAT_PER_CREPE = 6; // 6 Bột Lúa Mì Vàng (6 Lúa Mì Vàng) / Bánh Crepe Đùi Gà Vàng

  let materialsData = {};

  const els = {
    wheatInput: document.getElementById('calc-wheat'),
    qualitySelect: document.getElementById('calc-quality'),
    craftTargetSelect: document.getElementById('calc-craft-target'),
    resultsRoot: document.getElementById('calc-results'),
  };

  function formatNum(n, decimals = 0) {
    return Number(n).toLocaleString('vi-VN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function getIdsByQuality(q) {
    const map = {
      phothong: {
        food: 'banhbotlocnhanmanphannhophothong',
        crepe: 'banhcrepeduigavangphothong',
      },
      uutu: {
        food: 'banhbotlocnhanmanphannhouutu',
        crepe: 'banhcrepeduigavanguutu',
      },
      tracviet: {
        food: 'banhbotlocnhanmanphannhotracviet',
        crepe: 'banhcrepeduigavangtracviet',
      },
      hoanmy: {
        food: 'banhbotlocnhanmanphannhohoanmy',
        crepe: 'banhcrepeduigavanghoanmy',
      },
      tranpham: {
        food: 'banhbotlocnhanmanphannhotranpham',
        crepe: 'banhcrepeduigavangtranpham',
      },
    };
    return map[q] || map.phothong;
  }

  function calculateAndRender() {
    const wheatTotal = Math.max(0, Number(els.wheatInput.value) || 0);
    const quality = els.qualitySelect.value;
    const ids = getIdsByQuality(quality);

    const foodItem = materialsData[ids.food] || {};
    const crepeItem = materialsData[ids.crepe] || {};
    const craftId = els.craftTargetSelect.value;
    const craftItem = materialsData[craftId] || {};

    const foodSatiety = Number(foodItem.kibo_satiety ?? 25);
    const netSatietyPerFood = Math.max(0, foodSatiety - FOOD_COST_SATIETY);
    const crepePrice = Number(crepeItem.purchase_price ?? 0);
    const hasCraftPrice = craftItem.purchase_price != null;
    const craftPrice = Number(craftItem.purchase_price ?? 0);

    // Phương án A: Sản xuất Bánh Crepe Đùi Gà Vàng + bổ sung Bánh Bột Lọc Nhân Mặn vừa đủ độ no
    let bestCrepeCount = 0;
    let bestFoodForCrepe = 0;
    const maxPossibleCrepe = Math.floor(wheatTotal / WHEAT_PER_CREPE);
    for (let c = maxPossibleCrepe; c >= 0; c--) {
      const neededSatiety = c * CREPE_COST_SATIETY;
      const foodNeeded = netSatietyPerFood > 0 ? Math.ceil(neededSatiety / netSatietyPerFood) : 0;
      const totalWheatUsed = c * WHEAT_PER_CREPE + foodNeeded * WHEAT_PER_FOOD;
      if (totalWheatUsed <= wheatTotal) {
        bestCrepeCount = c;
        bestFoodForCrepe = foodNeeded;
        break;
      }
    }
    const totalNetSatietyA = bestFoodForCrepe * netSatietyPerFood;
    const wheatUsedA = bestCrepeCount * WHEAT_PER_CREPE + bestFoodForCrepe * WHEAT_PER_FOOD;
    const revenueA = bestCrepeCount * crepePrice;

    // Phương án B: Toàn bộ Lúa Mì Vàng -> Bánh Bột Lọc Nhân Mặn -> nuôi Kibo sản xuất Thủ Công Mỹ Nghệ
    const foodCountB = Math.floor(wheatTotal / WHEAT_PER_FOOD);
    const wheatUsedB = foodCountB * WHEAT_PER_FOOD;
    const totalNetSatietyB = foodCountB * netSatietyPerFood;
    const craftCountB = Math.floor(totalNetSatietyB / CRAFT_COST_SATIETY);
    const revenueB = craftCountB * craftPrice;

    const winner = revenueA > revenueB ? 'A' : revenueB > revenueA ? 'B' : 'tie';
    const diff = Math.abs(revenueA - revenueB);
    const lowerRevenue = Math.min(revenueA, revenueB);
    const pctText = lowerRevenue > 0 ? ` (+${formatNum((diff / lowerRevenue) * 100, 1)}%)` : '';

    let verdictText = 'Hai phương án cho doanh thu bằng nhau (0%).';
    if (!hasCraftPrice) {
      verdictText = `Phương án A (Bánh Crepe Đùi Gà Vàng) đạt ${formatNum(revenueA)} Đồng Xu Lấp Lánh. Sản phẩm Thủ Công (${craftItem.name || craftId}) chưa có giá bán trong cơ sở dữ liệu.`;
    } else if (winner === 'A') {
      verdictText = `Phương án A (Bánh Crepe Đùi Gà Vàng) cho doanh thu cao hơn ${formatNum(diff)} Đồng Xu Lấp Lánh${pctText}.`;
    } else if (winner === 'B') {
      verdictText = `Phương án B (${craftItem.name || 'Thủ Công Mỹ Nghệ'}) cho doanh thu cao hơn ${formatNum(diff)} Đồng Xu Lấp Lánh${pctText}.`;
    }

    const craftPriceDisplay = hasCraftPrice ? formatNum(craftPrice) : 'Chưa có dữ liệu';

    els.resultsRoot.innerHTML = `
      <div class="calc-verdict">${verdictText}</div>
      <div class="calc-comparison">
        <section class="calc-plan ${winner === 'A' ? 'is-winner' : ''}">
          <h2>Phương án A: ${crepeItem.name || 'Bánh Crepe Đùi Gà Vàng'}</h2>
          <div class="calc-stats">
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng Bánh Bột Lọc sản xuất</span>
              <span class="calc-stat-value">${formatNum(bestFoodForCrepe)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng độ no ròng cung cấp</span>
              <span class="calc-stat-value">${formatNum(totalNetSatietyA, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng thành phẩm món ăn</span>
              <span class="calc-stat-value">${formatNum(bestCrepeCount)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Lúa Mì Vàng đã dùng</span>
              <span class="calc-stat-value">${formatNum(wheatUsedA)} / ${formatNum(wheatTotal)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Đơn giá bán</span>
              <span class="calc-stat-value">${formatNum(crepePrice)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng doanh thu</span>
              <span class="calc-stat-value calc-revenue">${formatNum(revenueA)}</span>
            </div>
          </div>
        </section>

        <section class="calc-plan ${winner === 'B' ? 'is-winner' : ''}">
          <h2>Phương án B: ${craftItem.name || 'Thủ Công Mỹ Nghệ'}</h2>
          <div class="calc-stats">
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng Bánh Bột Lọc sản xuất</span>
              <span class="calc-stat-value">${formatNum(foodCountB)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng độ no ròng cung cấp</span>
              <span class="calc-stat-value">${formatNum(totalNetSatietyB, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng thành phẩm thủ công</span>
              <span class="calc-stat-value">${formatNum(craftCountB)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Lúa Mì Vàng đã dùng</span>
              <span class="calc-stat-value">${formatNum(wheatUsedB)} / ${formatNum(wheatTotal)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Đơn giá bán</span>
              <span class="calc-stat-value">${craftPriceDisplay}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng doanh thu</span>
              <span class="calc-stat-value calc-revenue">${formatNum(revenueB)}</span>
            </div>
          </div>
        </section>
      </div>
    `;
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

  async function init() {
    try {
      materialsData = await loadMaterialsMap();
    } catch (err) {
      console.error('Không thể tải dữ liệu materials:', err);
    }
    calculateAndRender();

    els.wheatInput.addEventListener('input', calculateAndRender);
    els.qualitySelect.addEventListener('change', calculateAndRender);
    els.craftTargetSelect.addEventListener('change', calculateAndRender);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
