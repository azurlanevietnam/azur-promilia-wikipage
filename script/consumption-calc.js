(() => {
  const SATIETY_PER_SEC = 0.2; // 5s tiêu thụ 1 đơn vị độ no
  const MILLING_REFUND_RATE = 0.12; // Xay bột: 12% hoàn trả nguyên liệu thô
  const DOUBLE_OUTPUT_RATE = 0.10; // Nấu ăn & chế đồ thủ công: 10% cho 2 thành phẩm
  const SMELTING_REFUND_RATE = 0.11; // Luyện kim: 11% hoàn trả nguyên liệu thô
  const EXPECTED_COOK_CRAFT_YIELD = 1 + DOUBLE_OUTPUT_RATE; // 1.1 thành phẩm / lần chế tạo

  const WHEAT_PER_FOOD = 4; // 4 Lúa Mì Vàng / lần chế tạo Bánh Bột Lọc Nhân Mặn
  const DOUBLE_OUTPUT_ITEMS = new Set(['vangocung']); // Ván gỗ tính là đồ thủ công (10% x2)

  const STORAGE_KEY_TIMES = 'azur_calc_time_settings_v1';

  const DEFAULT_TIMES = {
    food: 1,
    crepe: 11,
    flourPipa: 1,
    flourWheat: 1,
    flourPotato: 1,
    craftMusicbox: 12,
    craftWindow: 12,
    compPlank: 1,
    compCharcoal: 1,
    compIngotB: 3,
    compIngotC: 6,
    compBrickB: 1,
    compBrickC: 2,
  };

  const CRAFT_REFUND_B = {
    thoisatrong: SMELTING_REFUND_RATE,
    gachdacung: SMELTING_REFUND_RATE,
    gothan: 0.02,
  };

  const CRAFT_REFUND_C = {
    thoisatrong: 0.02,
    gachdacung: 0.02,
    gothan: 0.02,
  };

  const RAW_MATERIAL_LABELS = {
    wheat: 'Lúa Mì Vàng',
    pipa: 'Quả Pipa',
    potato: 'Khoai Trăng Non',
    meat: 'Thịt Thú Tươi',
    ore: 'Quặng Không Thiết',
    charcoal: 'Than Gỗ',
    wood: 'Gỗ Cứng',
    rock: 'Kiên Nham',
  };

  const CRAFT_RAW_KEY_BY_ID = {
    quangsatrong: 'ore',
    gothan: 'charcoal',
    gochac: 'wood',
    kiennham: 'rock',
  };

  let materialsData = {};

  const els = {
    qualitySelect: document.getElementById('calc-quality'),
    craftTargetSelect: document.getElementById('calc-craft-target'),
    resultsRoot: document.getElementById('calc-results'),
    stockInputs: {
      wheat: document.getElementById('calc-wheat'),
      pipa: document.getElementById('calc-pipa'),
      potato: document.getElementById('calc-potato'),
      meat: document.getElementById('calc-meat'),
      ore: document.getElementById('calc-ore'),
      charcoal: document.getElementById('calc-charcoal'),
      wood: document.getElementById('calc-wood'),
      rock: document.getElementById('calc-rock'),
    },
    settingsBtn: document.getElementById('calc-settings-btn'),
    settingsModal: document.getElementById('calc-settings-modal'),
    settingsClose: document.getElementById('calc-settings-close'),
    settingsReset: document.getElementById('calc-settings-reset'),
    settingsDone: document.getElementById('calc-settings-done'),
    timeInputs: {
      food: document.getElementById('time-food'),
      crepe: document.getElementById('time-crepe'),
      flourPipa: document.getElementById('time-flour-pipa'),
      flourWheat: document.getElementById('time-flour-wheat'),
      flourPotato: document.getElementById('time-flour-potato'),
      craftMusicbox: document.getElementById('time-craft-musicbox'),
      craftWindow: document.getElementById('time-craft-window'),
      compPlank: document.getElementById('time-comp-plank'),
      compCharcoal: document.getElementById('time-comp-charcoal'),
      compIngotB: document.getElementById('time-comp-ingot-b'),
      compIngotC: document.getElementById('time-comp-ingot-c'),
      compBrickB: document.getElementById('time-comp-brick-b'),
      compBrickC: document.getElementById('time-comp-brick-c'),
    },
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

  function readStock() {
    const stock = {};
    for (const [key, input] of Object.entries(els.stockInputs)) {
      stock[key] = Math.max(0, Number(input && input.value) || 0);
    }
    return stock;
  }

  function readTimes() {
    const times = {};
    for (const [key, defVal] of Object.entries(DEFAULT_TIMES)) {
      const input = els.timeInputs[key];
      const raw = input ? Number(input.value) : defVal;
      const minVal = key === 'food' || key === 'crepe' || key.startsWith('craft') ? 0.1 : 0;
      times[key] = Number.isFinite(raw) ? Math.max(minVal, raw) : defVal;
    }
    return times;
  }

  function applyTimesToInputs(times) {
    for (const [key, input] of Object.entries(els.timeInputs)) {
      if (input && times[key] != null) {
        input.value = String(times[key]);
      }
    }
  }

  function loadSavedTimes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_TIMES);
      if (!raw) return { ...DEFAULT_TIMES };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_TIMES, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch {
      return { ...DEFAULT_TIMES };
    }
  }

  function saveTimes(times) {
    try {
      localStorage.setItem(STORAGE_KEY_TIMES, JSON.stringify(times));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function isMilledIngredient(itemId) {
    const item = materialsData[itemId];
    if (!item || !Array.isArray(item.acquisition_sources)) return false;
    return item.acquisition_sources.some((src) =>
      String(src).toLowerCase().includes('cối xay')
    );
  }

  function classifyCrepeIngredient(ing) {
    const item = materialsData[ing.id];
    const name = String((item && item.name) || ing.name || '').toLowerCase();
    if (name.includes('pipa')) return { rawKey: 'pipa', timeKey: 'flourPipa' };
    if (name.includes('lúa mì') || name.includes('lua mi')) {
      return { rawKey: 'wheat', timeKey: 'flourWheat' };
    }
    if (name.includes('khoai')) return { rawKey: 'potato', timeKey: 'flourPotato' };
    if (ing.id === 'thitthutuoi' || name.includes('thịt')) {
      return { rawKey: 'meat', timeKey: null };
    }
    return null;
  }

  function getCrepeCostProfile(crepeItem, times) {
    const recipe = Array.isArray(crepeItem && crepeItem.recipe) ? crepeItem.recipe : [];
    const rawNeeds = { wheat: 0, pipa: 0, potato: 0, meat: 0 };
    let millingTimeSec = 0;

    if (recipe.length === 0) {
      rawNeeds.pipa = 4 * 3 * (1 - MILLING_REFUND_RATE);
      rawNeeds.wheat = 6 * 3 * (1 - MILLING_REFUND_RATE);
      rawNeeds.potato = 4 * 3 * (1 - MILLING_REFUND_RATE);
      rawNeeds.meat = 1;
      millingTimeSec = 4 * times.flourPipa + 6 * times.flourWheat + 4 * times.flourPotato;
      return {
        timeSec: times.crepe + millingTimeSec,
        rawNeeds,
      };
    }

    for (const ing of recipe) {
      const qty = Number(ing.quantity) || 0;
      const cls = classifyCrepeIngredient(ing);
      const subItem = materialsData[ing.id];

      if (isMilledIngredient(ing.id)) {
        const unitTime = cls && cls.timeKey ? times[cls.timeKey] : 1;
        millingTimeSec += qty * unitTime;
        const subRecipe = Array.isArray(subItem && subItem.recipe) ? subItem.recipe : [];
        const subQty = subRecipe.length > 0 ? Number(subRecipe[0].quantity) || 3 : 3;
        if (cls && cls.rawKey) {
          rawNeeds[cls.rawKey] += qty * subQty * (1 - MILLING_REFUND_RATE);
        }
      } else if (cls && cls.rawKey) {
        rawNeeds[cls.rawKey] += qty;
      }
    }

    return {
      timeSec: times.crepe + millingTimeSec,
      rawNeeds,
    };
  }

  function collectIngredientCost(
    itemId,
    quantity,
    unitTimeMap,
    refundRateMap,
    rawNeeds,
    visited = new Set()
  ) {
    if (quantity <= 0) return 0;

    const rawKey = CRAFT_RAW_KEY_BY_ID[itemId];
    if (rawKey) {
      rawNeeds[rawKey] = (rawNeeds[rawKey] || 0) + quantity;
    }

    const unitTime = unitTimeMap[itemId];
    if (unitTime == null || visited.has(itemId)) return 0;

    const nextVisited = new Set(visited);
    nextVisited.add(itemId);

    const item = materialsData[itemId];
    const subRecipe = Array.isArray(item && item.recipe) ? item.recipe : [];
    const refundRate = refundRateMap[itemId] || 0;
    const refundFactor = 1 - refundRate;
    const yieldFactor = DOUBLE_OUTPUT_ITEMS.has(itemId) ? EXPECTED_COOK_CRAFT_YIELD : 1;

    let subTimePerCraft = 0;
    for (const sub of subRecipe) {
      const subQty = (Number(sub.quantity) || 0) * refundFactor;
      subTimePerCraft += collectIngredientCost(
        sub.id,
        subQty,
        unitTimeMap,
        refundRateMap,
        rawNeeds,
        nextVisited
      );
    }

    // Gạch/Ván lấy từ Gỗ Cứng / Kiên Nham làm nguyên liệu đầu vào trực tiếp
    if (itemId === 'vangocung') {
      rawNeeds.wood = (rawNeeds.wood || 0) + (quantity / yieldFactor) * 3;
      return (quantity / yieldFactor) * unitTime;
    }

    if (itemId === 'gachdacung') {
      rawNeeds.rock = (rawNeeds.rock || 0) + quantity * 3 * refundFactor;
      return quantity * unitTime;
    }

    return (quantity / yieldFactor) * (unitTime + subTimePerCraft);
  }

  function getCraftCostProfile(craftId, craftItem, baseTimeSec, unitTimeMap, refundRateMap) {
    const recipe = Array.isArray(craftItem && craftItem.recipe) ? craftItem.recipe : [];
    const rawNeeds = {};

    if (recipe.length === 0) {
      return {
        timeSec: baseTimeSec + 25,
        rawNeeds,
      };
    }

    let ingredientsTimeSec = 0;
    for (const ing of recipe) {
      const qty = Number(ing.quantity) || 0;
      if (ing.id === 'vangocung') {
        const crafts = qty / EXPECTED_COOK_CRAFT_YIELD;
        rawNeeds.wood = (rawNeeds.wood || 0) + crafts * 3;
        ingredientsTimeSec += crafts * (unitTimeMap.vangocung || 0);
      } else if (ing.id === 'gachdacung') {
        const refundFactor = 1 - (refundRateMap.gachdacung || 0);
        rawNeeds.rock = (rawNeeds.rock || 0) + qty * 3 * refundFactor;
        ingredientsTimeSec += qty * (unitTimeMap.gachdacung || 0);
      } else {
        ingredientsTimeSec += collectIngredientCost(
          ing.id,
          qty,
          unitTimeMap,
          refundRateMap,
          rawNeeds
        );
      }
    }

    return {
      timeSec: baseTimeSec + ingredientsTimeSec,
      rawNeeds,
    };
  }

  function renderMaterialRows(usedMap, stock) {
    return Object.entries(usedMap)
      .map(([key, used]) => {
        const label = RAW_MATERIAL_LABELS[key] || key;
        const avail = stock[key] ?? 0;
        const decimals = Math.abs(used - Math.round(used)) > 0.005 ? 1 : 0;
        return `
          <div class="calc-stat-row">
            <span class="calc-stat-label">${label} đã dùng</span>
            <span class="calc-stat-value">${formatNum(used, decimals)} / ${formatNum(avail)}</span>
          </div>
        `;
      })
      .join('');
  }

  function calculateCraftPlan(stock, netSatietyPerFoodCraft, craftProfile) {
    const foodCraftsMax = Math.floor(stock.wheat / WHEAT_PER_FOOD);
    const totalNetSatietyMax = foodCraftsMax * netSatietyPerFoodCraft;
    const craftCostSatiety = craftProfile.timeSec * SATIETY_PER_SEC;

    const maxBySatiety =
      craftCostSatiety > 0 ? Math.floor(totalNetSatietyMax / craftCostSatiety) : 0;

    let maxByMaterials = Infinity;
    for (const [key, needPerCraft] of Object.entries(craftProfile.rawNeeds)) {
      if (needPerCraft > 0) {
        maxByMaterials = Math.min(maxByMaterials, Math.floor((stock[key] || 0) / needPerCraft));
      }
    }
    if (!Number.isFinite(maxByMaterials)) maxByMaterials = 0;

    const craftCycles = Math.max(0, Math.min(maxBySatiety, maxByMaterials));
    const craftCount = craftCycles * EXPECTED_COOK_CRAFT_YIELD;
    const neededSatiety = craftCycles * craftCostSatiety;
    const foodCraftsUsed =
      netSatietyPerFoodCraft > 0 && neededSatiety > 0
        ? Math.min(foodCraftsMax, Math.ceil(neededSatiety / netSatietyPerFoodCraft))
        : 0;
    const foodCountUsed = foodCraftsUsed * EXPECTED_COOK_CRAFT_YIELD;
    const totalNetSatiety = foodCraftsUsed * netSatietyPerFoodCraft;

    const usedMaterials = {
      wheat: foodCraftsUsed * WHEAT_PER_FOOD,
    };
    for (const [key, needPerCraft] of Object.entries(craftProfile.rawNeeds)) {
      usedMaterials[key] = craftCycles * needPerCraft;
    }

    return {
      foodCount: foodCountUsed,
      totalNetSatiety,
      craftCount,
      usedMaterials,
    };
  }

  function calculateAndRender() {
    const stock = readStock();
    const times = readTimes();
    const quality = els.qualitySelect.value;
    const ids = getIdsByQuality(quality);

    const foodItem = materialsData[ids.food] || {};
    const crepeItem = materialsData[ids.crepe] || {};
    const craftId = els.craftTargetSelect.value;
    const craftItem = materialsData[craftId] || {};

    const foodCostSatiety = times.food * SATIETY_PER_SEC;
    const foodSatiety = Number(foodItem.kibo_satiety ?? 25);
    const netSatietyPerFoodCraft = Math.max(
      0,
      foodSatiety * EXPECTED_COOK_CRAFT_YIELD - foodCostSatiety
    );

    const crepeProfile = getCrepeCostProfile(crepeItem, times);
    const crepeCostSatiety = crepeProfile.timeSec * SATIETY_PER_SEC;

    const craftBaseTime =
      craftId === 'trangtricuasokinhmau' ? times.craftWindow : times.craftMusicbox;

    const unitTimeB = {
      thoisatrong: times.compIngotB,
      gothan: times.compCharcoal,
      gachdacung: times.compBrickB,
      vangocung: times.compPlank,
    };
    const unitTimeC = {
      thoisatrong: times.compIngotC,
      gothan: times.compCharcoal,
      gachdacung: times.compBrickC,
      vangocung: times.compPlank,
    };

    const craftProfileB = getCraftCostProfile(
      craftId,
      craftItem,
      craftBaseTime,
      unitTimeB,
      CRAFT_REFUND_B
    );
    const craftProfileC = getCraftCostProfile(
      craftId,
      craftItem,
      craftBaseTime,
      unitTimeC,
      CRAFT_REFUND_C
    );

    const crepePrice = Number(crepeItem.purchase_price ?? 0);
    const hasCraftPrice = craftItem.purchase_price != null;
    const craftPrice = Number(craftItem.purchase_price ?? 0);

    // Phương án A: Bánh Crepe Đùi Gà Vàng + Bánh Bột Lọc Nhân Mặn vừa đủ độ no
    let bestCrepeCrafts = 0;
    let bestFoodCraftsForCrepe = 0;
    let maxPossibleCrepeCrafts = Infinity;
    for (const [key, need] of Object.entries(crepeProfile.rawNeeds)) {
      if (need > 0) {
        maxPossibleCrepeCrafts = Math.min(
          maxPossibleCrepeCrafts,
          Math.floor((stock[key] || 0) / need)
        );
      }
    }
    if (!Number.isFinite(maxPossibleCrepeCrafts)) maxPossibleCrepeCrafts = 0;

    for (let c = maxPossibleCrepeCrafts; c >= 0; c--) {
      const neededSatiety = c * crepeCostSatiety;
      if (neededSatiety > 0 && netSatietyPerFoodCraft <= 0) continue;
      const foodCraftsNeeded =
        netSatietyPerFoodCraft > 0 ? Math.ceil(neededSatiety / netSatietyPerFoodCraft) : 0;
      const totalWheatUsed =
        c * (crepeProfile.rawNeeds.wheat || 0) + foodCraftsNeeded * WHEAT_PER_FOOD;
      if (totalWheatUsed <= stock.wheat) {
        bestCrepeCrafts = c;
        bestFoodCraftsForCrepe = foodCraftsNeeded;
        break;
      }
    }

    const bestFoodForCrepe = bestFoodCraftsForCrepe * EXPECTED_COOK_CRAFT_YIELD;
    const bestCrepeCount = bestCrepeCrafts * EXPECTED_COOK_CRAFT_YIELD;
    const totalNetSatietyA = bestFoodCraftsForCrepe * netSatietyPerFoodCraft;
    const usedMaterialsA = {
      wheat:
        bestCrepeCrafts * (crepeProfile.rawNeeds.wheat || 0) +
        bestFoodCraftsForCrepe * WHEAT_PER_FOOD,
      pipa: bestCrepeCrafts * (crepeProfile.rawNeeds.pipa || 0),
      potato: bestCrepeCrafts * (crepeProfile.rawNeeds.potato || 0),
      meat: bestCrepeCrafts * (crepeProfile.rawNeeds.meat || 0),
    };
    const revenueA = bestCrepeCount * crepePrice;

    // Phương án B & C
    const planB = calculateCraftPlan(stock, netSatietyPerFoodCraft, craftProfileB);
    const revenueB = planB.craftCount * craftPrice;

    const planC = calculateCraftPlan(stock, netSatietyPerFoodCraft, craftProfileC);
    const revenueC = planC.craftCount * craftPrice;

    const plans = [
      { key: 'A', label: 'Phương án A (Bánh Crepe Đùi Gà Vàng)', revenue: revenueA },
      {
        key: 'B',
        label: `Phương án B (${craftItem.name || 'Thủ Công Mỹ Nghệ'})`,
        revenue: revenueB,
      },
      {
        key: 'C',
        label: `Phương án C (${craftItem.name || 'Thủ Công Mỹ Nghệ'})`,
        revenue: revenueC,
      },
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
              <span class="calc-stat-value">${formatNum(bestFoodForCrepe, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng độ no ròng cung cấp</span>
              <span class="calc-stat-value">${formatNum(totalNetSatietyA, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng thành phẩm món ăn</span>
              <span class="calc-stat-value">${formatNum(bestCrepeCount, 1)}</span>
            </div>
            <div class="calc-stat-section-title">Tiêu hao nguyên liệu thô</div>
            ${renderMaterialRows(usedMaterialsA, stock)}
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
              <span class="calc-stat-value">${formatNum(planB.foodCount, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng độ no ròng cung cấp</span>
              <span class="calc-stat-value">${formatNum(planB.totalNetSatiety, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng thành phẩm thủ công</span>
              <span class="calc-stat-value">${formatNum(planB.craftCount, 1)}</span>
            </div>
            <div class="calc-stat-section-title">Tiêu hao nguyên liệu thô</div>
            ${renderMaterialRows(planB.usedMaterials, stock)}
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
              <span class="calc-stat-value">${formatNum(planC.foodCount, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Tổng độ no ròng cung cấp</span>
              <span class="calc-stat-value">${formatNum(planC.totalNetSatiety, 1)}</span>
            </div>
            <div class="calc-stat-row">
              <span class="calc-stat-label">Số lượng thành phẩm thủ công</span>
              <span class="calc-stat-value">${formatNum(planC.craftCount, 1)}</span>
            </div>
            <div class="calc-stat-section-title">Tiêu hao nguyên liệu thô</div>
            ${renderMaterialRows(planC.usedMaterials, stock)}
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

  function openSettingsModal() {
    if (!els.settingsModal) return;
    els.settingsModal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSettingsModal() {
    if (!els.settingsModal) return;
    els.settingsModal.hidden = true;
    document.body.style.overflow = '';
  }

  function bindSettingsEvents() {
    if (els.settingsBtn) {
      els.settingsBtn.addEventListener('click', openSettingsModal);
    }
    if (els.settingsClose) {
      els.settingsClose.addEventListener('click', closeSettingsModal);
    }
    if (els.settingsDone) {
      els.settingsDone.addEventListener('click', () => {
        saveTimes(readTimes());
        calculateAndRender();
        closeSettingsModal();
      });
    }
    if (els.settingsReset) {
      els.settingsReset.addEventListener('click', () => {
        applyTimesToInputs(DEFAULT_TIMES);
        saveTimes(DEFAULT_TIMES);
        calculateAndRender();
      });
    }
    if (els.settingsModal) {
      els.settingsModal.addEventListener('click', (e) => {
        if (e.target === els.settingsModal) closeSettingsModal();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.settingsModal && !els.settingsModal.hidden) {
        closeSettingsModal();
      }
    });
    for (const input of Object.values(els.timeInputs)) {
      if (input) {
        input.addEventListener('input', () => {
          saveTimes(readTimes());
          calculateAndRender();
        });
      }
    }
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
    applyTimesToInputs(loadSavedTimes());
    bindSettingsEvents();

    try {
      materialsData = await loadMaterialsMap();
    } catch (err) {
      console.error('Không thể tải dữ liệu materials:', err);
    }

    calculateAndRender();

    for (const input of Object.values(els.stockInputs)) {
      if (input) {
        input.addEventListener('input', calculateAndRender);
      }
    }
    els.qualitySelect.addEventListener('change', calculateAndRender);
    els.craftTargetSelect.addEventListener('change', calculateAndRender);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
