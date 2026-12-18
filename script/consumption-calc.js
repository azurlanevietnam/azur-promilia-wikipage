(() => {
  const SATIETY_PER_SEC = 0.2; // 5s tiêu thụ 1 đơn vị độ no
  const FOOD_TIME_SEC = 1; // Bánh Bột Lọc Nhân Mặn: 1s
  const FOOD_COST_SATIETY = FOOD_TIME_SEC * SATIETY_PER_SEC; // 0.2
  const CREPE_BASE_TIME_SEC = 11; // 11s thành phẩm
  const MILLING_TIME_PER_ITEM_SEC = 1; // 1s mỗi nguyên liệu xay bột
  const CRAFT_BASE_TIME_SEC = 12; // 12s thành phẩm

  const MILLING_REFUND_RATE = 0.12; // Xay bột: 12% hoàn trả nguyên liệu thô
  const DOUBLE_OUTPUT_RATE = 0.10; // Nấu ăn & chế đồ thủ công: 10% cho 2 thành phẩm
  const SMELTING_REFUND_RATE = 0.11; // Luyện kim: 11% hoàn trả nguyên liệu thô

  const EXPECTED_COOK_CRAFT_YIELD = 1 + DOUBLE_OUTPUT_RATE; // 1.1 thành phẩm / lần chế tạo

  const CRAFT_UNIT_TIME_B = {
    thoisatrong: 3, // Thỏi Không Thiết: 3s/thỏi
    gothan: 1, // Than Gỗ: 1s/cái
    gachdacung: 1, // Gạch Kiên Nham: 1s/viên
    vangocung: 1, // Ván Gỗ Cứng: 1s/tấm
  };
  const CRAFT_REFUND_B = {
    thoisatrong: SMELTING_REFUND_RATE,
    gachdacung: SMELTING_REFUND_RATE,
    gothan: 0.02, // Phương án B: tăng tỉ lệ hoàn trả nguyên liệu thô của Than Gỗ lên 2%
  };

  const CRAFT_UNIT_TIME_C = {
    thoisatrong: 6, // Phương án C: Thỏi Không Thiết 6s/thỏi
    gothan: 1, // Than Gỗ giữ nguyên 1s/cái
    gachdacung: 2, // Phương án C: Gạch Kiên Nham 2s/viên
    vangocung: 1, // Ván Gỗ Cứng: 1s/tấm
  };
  const CRAFT_REFUND_C = {
    thoisatrong: 0.02,
    gachdacung: 0.02,
    gothan: 0.02, // Phương án C: cả 3 đều hoàn trả 2% nguyên liệu thô
  };

  const DOUBLE_OUTPUT_ITEMS = new Set(['vangocung']); // Ván gỗ tính là đồ thủ công (10% x2)

  const WHEAT_PER_FOOD = 4; // 4 Lúa Mì Vàng / lần chế tạo Bánh Bột Lọc Nhân Mặn
  const WHEAT_PER_CREPE = 6 * (1 - MILLING_REFUND_RATE); // 6 Bột Lúa Mì Vàng với 12% hoàn trả nguyên liệu thô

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

  function isMilledIngredient(itemId) {
    const item = materialsData[itemId];
    if (!item || !Array.isArray(item.acquisition_sources)) return false;
    return item.acquisition_sources.some((src) =>
      String(src).toLowerCase().includes('cối xay')
    );
  }

  function calcCrepeTimeSec(crepeItem) {
    const recipe = Array.isArray(crepeItem && crepeItem.recipe) ? crepeItem.recipe : [];
    if (recipe.length === 0) {
      return CREPE_BASE_TIME_SEC + 14;
    }
    const millingTimeSec = recipe.reduce((sum, ing) => {
      if (!isMilledIngredient(ing.id)) return sum;
      return sum + (Number(ing.quantity) || 0) * MILLING_TIME_PER_ITEM_SEC;
    }, 0);
    return CREPE_BASE_TIME_SEC + millingTimeSec;
  }

  function calcIngredientCraftTimeSec(
    itemId,
    quantity,
    unitTimeMap,
    refundRateMap,
    visited = new Set()
  ) {
    const unitTime = unitTimeMap[itemId];
    if (!unitTime || visited.has(itemId)) return 0;

    const nextVisited = new Set(visited);
    nextVisited.add(itemId);

    const item = materialsData[itemId];
    const subRecipe = Array.isArray(item && item.recipe) ? item.recipe : [];
    const refundRate = refundRateMap[itemId] || 0;
    const refundFactor = 1 - refundRate;
    const yieldFactor = DOUBLE_OUTPUT_ITEMS.has(itemId) ? EXPECTED_COOK_CRAFT_YIELD : 1;

    const subTimePerCraft = subRecipe.reduce(
      (sum, sub) =>
        sum +
        calcIngredientCraftTimeSec(
          sub.id,
          (Number(sub.quantity) || 0) * refundFactor,
          unitTimeMap,
          refundRateMap,
          nextVisited
        ),
      0
    );

    return (quantity / yieldFactor) * (unitTime + subTimePerCraft);
  }

  function calcCraftTimeSec(craftItem, unitTimeMap, refundRateMap) {
    const recipe = Array.isArray(craftItem && craftItem.recipe) ? craftItem.recipe : [];
    if (recipe.length === 0) {
      return CRAFT_BASE_TIME_SEC + 25;
    }
    const ingredientsTimeSec = recipe.reduce(
      (sum, ing) =>
        sum +
        calcIngredientCraftTimeSec(
          ing.id,
          Number(ing.quantity) || 0,
          unitTimeMap,
          refundRateMap
        ),
      0
    );
    return CRAFT_BASE_TIME_SEC + ingredientsTimeSec;
  }

  function calculateAndRender() {
    const wheatTotal = Math.max(0, Number(els.wheatInput.value) || 0);
    const quality = els.qualitySelect.value;
    const ids = getIdsByQuality(quality);

    const foodItem = materialsData[ids.food] || {};
    const crepeItem = materialsData[ids.crepe] || {};
    const craftId = els.craftTargetSelect.value;
    const craftItem = materialsData[craftId] || {};

    const crepeCostSatiety = calcCrepeTimeSec(crepeItem) * SATIETY_PER_SEC;
    const craftCostSatietyB =
      calcCraftTimeSec(craftItem, CRAFT_UNIT_TIME_B, CRAFT_REFUND_B) * SATIETY_PER_SEC;
    const craftCostSatietyC =
      calcCraftTimeSec(craftItem, CRAFT_UNIT_TIME_C, CRAFT_REFUND_C) * SATIETY_PER_SEC;

    const foodSatiety = Number(foodItem.kibo_satiety ?? 25);
    const netSatietyPerFoodCraft = Math.max(
      0,
      foodSatiety * EXPECTED_COOK_CRAFT_YIELD - FOOD_COST_SATIETY
    );
    const crepePrice = Number(crepeItem.purchase_price ?? 0);
    const hasCraftPrice = craftItem.purchase_price != null;
    const craftPrice = Number(craftItem.purchase_price ?? 0);

    // Phương án A: Sản xuất Bánh Crepe Đùi Gà Vàng + bổ sung Bánh Bột Lọc Nhân Mặn vừa đủ độ no
    let bestCrepeCrafts = 0;
    let bestFoodCraftsForCrepe = 0;
    const maxPossibleCrepeCrafts = Math.floor(wheatTotal / WHEAT_PER_CREPE);
    for (let c = maxPossibleCrepeCrafts; c >= 0; c--) {
      const neededSatiety = c * crepeCostSatiety;
      const foodCraftsNeeded =
        netSatietyPerFoodCraft > 0 ? Math.ceil(neededSatiety / netSatietyPerFoodCraft) : 0;
      const totalWheatUsed = c * WHEAT_PER_CREPE + foodCraftsNeeded * WHEAT_PER_FOOD;
      if (totalWheatUsed <= wheatTotal) {
        bestCrepeCrafts = c;
        bestFoodCraftsForCrepe = foodCraftsNeeded;
        break;
      }
    }
    const bestFoodForCrepe = bestFoodCraftsForCrepe * EXPECTED_COOK_CRAFT_YIELD;
    const bestCrepeCount = bestCrepeCrafts * EXPECTED_COOK_CRAFT_YIELD;
    const totalNetSatietyA = bestFoodCraftsForCrepe * netSatietyPerFoodCraft;
    const wheatUsedA =
      bestCrepeCrafts * WHEAT_PER_CREPE + bestFoodCraftsForCrepe * WHEAT_PER_FOOD;
    const revenueA = bestCrepeCount * crepePrice;

    // Phương án B: Toàn bộ Lúa Mì Vàng -> Bánh Bột Lọc Nhân Mặn -> nuôi Kibo sản xuất Thủ Công Mỹ Nghệ
    const foodCraftsB = Math.floor(wheatTotal / WHEAT_PER_FOOD);
    const foodCountB = foodCraftsB * EXPECTED_COOK_CRAFT_YIELD;
    const wheatUsedB = foodCraftsB * WHEAT_PER_FOOD;
    const totalNetSatietyB = foodCraftsB * netSatietyPerFoodCraft;
    const craftCountB =
      Math.floor(totalNetSatietyB / craftCostSatietyB) * EXPECTED_COOK_CRAFT_YIELD;
    const revenueB = craftCountB * craftPrice;

    // Phương án C: Toàn bộ Lúa Mì Vàng -> Bánh Bột Lọc Nhân Mặn -> nuôi Kibo sản xuất Thủ Công Mỹ Nghệ (thời gian & hoàn trả mới)
    const craftCountC =
      Math.floor(totalNetSatietyB / craftCostSatietyC) * EXPECTED_COOK_CRAFT_YIELD;
    const revenueC = craftCountC * craftPrice;

    const plans = [
      { key: 'A', label: 'Phương án A (Bánh Crepe Đùi Gà Vàng)', revenue: revenueA },
      { key: 'B', label: `Phương án B (${craftItem.name || 'Thủ Công Mỹ Nghệ'})`, revenue: revenueB },
      { key: 'C', label: `Phương án C (${craftItem.name || 'Thủ Công Mỹ Nghệ'})`, revenue: revenueC },
    ];
    const maxRevenue = Math.max(revenueA, revenueB, revenueC);
    const winners = plans.filter((p) => p.revenue === maxRevenue);
    const winner = winners.length === 1 ? winners[0].key : 'tie';

    let verdictText = 'Các phương án cao nhất cho doanh thu bằng nhau (0%).';
    if (!hasCraftPrice) {
      verdictText = `Phương án A (Bánh Crepe Đùi Gà Vàng) đạt ${formatNum(revenueA)} Đồng Xu Lấp Lánh. Sản phẩm Thủ Công (${craftItem.name || craftId}) chưa có giá bán trong cơ sở dữ liệu.`;
    } else if (winners.length === 1) {
      const secondBest = Math.max(
        ...plans.filter((p) => p.key !== winners[0].key).map((p) => p.revenue)
      );
      const diff = maxRevenue - secondBest;
      const pctText = secondBest > 0 ? ` (+${formatNum((diff / secondBest) * 100, 1)}%)` : '';
      verdictText = `${winners[0].label} cho doanh thu cao nhất, hơn phương án kế tiếp ${formatNum(diff)} Đồng Xu Lấp Lánh${pctText}.`;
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

        <section class="calc-plan ${winner === 'C' ? 'is-winner' : ''}">
          <h2>Phương án C: ${craftItem.name || 'Thủ Công Mỹ Nghệ'}</h2>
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
              <span class="calc-stat-value">${formatNum(craftCountC)}</span>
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
              <span class="calc-stat-value calc-revenue">${formatNum(revenueC)}</span>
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
