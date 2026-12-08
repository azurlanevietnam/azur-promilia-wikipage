(function () {
  const JOB_ORDER = [
    "fire",
    "handmade",
    "wood",
    "element",
    "plant",
    "water",
    "mine",
    "care",
    "forge",
  ];

  const TALENT_JOB_AFFINITY = {
    熔炼天性: ["fire"],
    熔炼先锋: ["fire"],
    小胃口的好帮手: ["fire", "wood"],
    纺织天性: ["handmade", "forge"],
    纺织先锋: ["handmade", "forge"],
    制革天性: ["handmade", "forge"],
    制革先锋: ["handmade", "forge"],
    磨制天性: ["handmade"],
    磨制先锋: ["handmade"],
    锻造先锋: ["forge"],
    采伐先锋: ["wood"],
    伐木直觉: ["wood"],
    种植先锋: ["plant"],
    浇水先锋: ["water"],
    元素先锋: ["element"],
    提炼天性: ["element"],
    光元素能手: ["element"],
    冰元素能手: ["element"],
    地元素能手: ["element"],
    木元素能手: ["element"],
    水元素能手: ["element"],
    火元素能手: ["element"],
    雷元素能手: ["element"],
    风元素能手: ["element"],
    暗元素能手: ["element"],
    采石先锋: ["mine"],
    采矿先锋: ["mine"],
    采矿直觉: ["mine"],
    狩猎先锋: ["care"],
    狩猎直觉: ["care"],
    促进孵化: ["care"],
  };

  const isServer = window.location.protocol !== "file:";

  function normalizeAssetPath(p) {
    if (!p) return "";
    return p.replace(/^(\.\.\/)+/, "../");
  }

  function getKiboHref(id) {
    return isServer ? `/kibo/${id}` : `kibo/${id}.html`;
  }

  function getMaterialHref(matId) {
    return isServer ? `/materials/${matId}` : `materials/${matId}.html`;
  }

  function formatScoreRange(min, max) {
    const a = Number(min);
    const b = Number(max);
    if (Number.isNaN(a) && Number.isNaN(b)) return "—";
    if (a === b) return `${a}`;
    return `${a} - ${b}`;
  }

  function formatQtyRange(min, max) {
    const a = Number(min);
    const b = Number(max);
    if (a === b) return `×${a}`;
    return `${a} - ${b}`;
  }

  function parseNoRank(noStr) {
    const m = String(noStr || "").match(/(\d+)([A-Za-z]*)/);
    if (!m) return 9999;
    return parseInt(m[1], 10) * 10 + (m[2] ? m[2].charCodeAt(0) - 64 : 0);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function loadKiboDatabase() {
    if (window.location.protocol !== "file:") {
      const paths = [
        "../data/kibo/kibo.json",
        "/data/kibo/kibo.json",
      ];
      for (const url of paths) {
        try {
          const res = await fetch(url);
          if (res.ok) {
            return await res.json();
          }
        } catch (_) {}
      }
    }
    if (window.KIBO_DATA) return window.KIBO_DATA;
    await loadScript("../data/kibo/kibo.js");
    if (window.KIBO_DATA) return window.KIBO_DATA;
    throw new Error("Không thể tải dữ liệu Kibo.");
  }

  function getTalentCategory(origName) {
    if (origName.endsWith("天性")) return "refund";
    if (origName.endsWith("先锋") || origName === "促进孵化") return "speed";
    if (origName.endsWith("能手") || origName.endsWith("直觉")) return "double";
    return "utility";
  }

  function hasMatchingTalent(kibo, jobId) {
    const talents = (kibo.homestead && kibo.homestead.talents) || [];
    return talents.some((t) =>
      (TALENT_JOB_AFFINITY[t.original_name] || []).includes(jobId),
    );
  }

  function sortEntriesByPriority(entries) {
    return [...entries].sort((a, b) => {
      if (b.score_max !== a.score_max) return b.score_max - a.score_max;
      if (b.score_min !== a.score_min) return b.score_min - a.score_min;
      if (a.matchesTalent !== b.matchesTalent) return a.matchesTalent ? -1 : 1;
      const jobsA = ((a.kibo.homestead && a.kibo.homestead.jobs) || []).length;
      const jobsB = ((b.kibo.homestead && b.kibo.homestead.jobs) || []).length;
      if (jobsB !== jobsA) return jobsB - jobsA;
      return parseNoRank(a.kibo.no) - parseNoRank(b.kibo.no);
    });
  }

  function buildGuideModel(kiboMap) {
    const kibos = Object.values(kiboMap);
    const jobsMap = new Map();
    const talentsMap = new Map();
    const materialsMap = new Map();

    kibos.forEach((k) => {
      const hs = k.homestead || {};
      const jobs = hs.jobs || [];
      const talents = hs.talents || [];
      const drops = hs.ranch_drops || [];
      const cycleS = hs.production_cycle_s;

      jobs.forEach((j) => {
        if (!jobsMap.has(j.id)) {
          jobsMap.set(j.id, {
            id: j.id,
            name: j.name,
            original_name: j.original_name,
            icon: normalizeAssetPath(j.icon),
            entries: [],
          });
        }
        jobsMap.get(j.id).entries.push({
          kibo: k,
          score_min: Number(j.score_min) || 0,
          score_max: Number(j.score_max) || 0,
          matchesTalent: hasMatchingTalent(k, j.id),
        });
      });

      talents.forEach((t) => {
        const key = t.original_name || t.name;
        if (!talentsMap.has(key)) {
          const iconPath = t.icon
            ? normalizeAssetPath(t.icon)
            : t.labor_id
              ? `../assets/kibo/jobs/${t.labor_id}.png`
              : "";
          talentsMap.set(key, {
            key,
            name: t.name,
            original_name: t.original_name,
            labor_id: t.labor_id || "",
            category: getTalentCategory(t.original_name || ""),
            icon: iconPath,
            levels: t.levels || [],
            kibos: [],
          });
        }
        talentsMap.get(key).kibos.push(k);
      });

      drops.forEach((d) => {
        const mKey = d.item_id || d.name;
        const mRarity = Number(d.rarity) || 1;
        const mCat =
          d.category ||
          (d.linkable === false
            ? "Nguyên Liệu Đặc Sản"
            : mRarity >= 3
              ? "Nguyên Liệu Hiếm"
              : "Nguyên Liệu Thường");
        const mCycle = Number(d.interval_s) || Number(cycleS) || 0;
        if (!materialsMap.has(mKey)) {
          materialsMap.set(mKey, {
            item_id: d.item_id,
            mat_id: d.mat_id || null,
            linkable: d.linkable !== false,
            name: d.name,
            original_name: d.original_name,
            category: mCat,
            rarity: mRarity,
            icon: normalizeAssetPath(d.icon),
            cycle_s: mCycle,
            qty_min: Number(d.qty_min) || 1,
            qty_max: Number(d.qty_max) || 1,
            producers: [],
          });
        }
        materialsMap.get(mKey).producers.push({
          kibo: k,
          rate: Number(d.rate) || 0,
          expected_per_day: Number(d.expected_per_day) || 0,
          interval_s: mCycle,
          qty_min: Number(d.qty_min) || 1,
          qty_max: Number(d.qty_max) || 1,
        });
      });
    });

    const orderedJobs = JOB_ORDER.map((id) => jobsMap.get(id)).filter(Boolean);

    const talentsList = Array.from(talentsMap.values()).sort((a, b) => {
      return (
        b.kibos.length - a.kibos.length || a.name.localeCompare(b.name, "vi")
      );
    });
    talentsList.forEach((t) => {
      t.kibos.sort((a, b) => {
        const aMax = Math.max(
          0,
          ...((a.homestead && a.homestead.jobs) || []).map((j) => j.score_max),
        );
        const bMax = Math.max(
          0,
          ...((b.homestead && b.homestead.jobs) || []).map((j) => j.score_max),
        );
        if (bMax !== aMax) return bMax - aMax;
        return parseNoRank(a.no) - parseNoRank(b.no);
      });
    });

    const catRank = {
      "Nguyên Liệu Hiếm": 1,
      "Nguyên Liệu Thường": 2,
      "Nguyên Liệu Đặc Sản": 3,
    };
    const materialsList = Array.from(materialsMap.values()).sort((a, b) => {
      const ca = catRank[a.category] || 9;
      const cb = catRank[b.category] || 9;
      if (ca !== cb) return ca - cb;
      if (b.rarity !== a.rarity) return b.rarity - a.rarity;
      return a.name.localeCompare(b.name, "vi");
    });
    materialsList.forEach((m) => {
      m.producers.sort((a, b) => {
        if (b.expected_per_day !== a.expected_per_day)
          return b.expected_per_day - a.expected_per_day;
        if (b.rate !== a.rate) return b.rate - a.rate;
        return parseNoRank(a.kibo.no) - parseNoRank(b.kibo.no);
      });
    });

    const RANCH_SELL_PRICES = {
      trungtuoi: 1,
      matong: 1,
      suatuoidamda: 1,
      dathodiemquang: 10,
      vayuquang: 3,
      banhxematvan: 3,
      dungdichtinhchat: 3,
      vomemdichchuyen: 3,
      linhkienhaomon: 3,
      longtominmang: 3,
      ngungchatnguyento: 3,
      thotrenhoidat: 3,
      longvubansac: 3,
      mangmonglanquang: 10,
      tinhhachngunghinh: 10,
      modongminmang: 10,
      voxacroirung: 10,
      loihangdinh: 10,
      sunglinhthu: 10,
      catbanthan: 10,
      laphongmach: 10,
      moysacnhon: 10,
    };

    const kiboRanchList = [];
    kibos.forEach((k) => {
      const hs = k.homestead || {};
      const drops = hs.ranch_drops || [];
      if (!drops.length) return;
      let totalDailyValue = 0;
      const mappedDrops = drops.map((d) => {
        const expDay = Number(d.expected_per_day) || 0;
        const sellPrice =
          d.sell_price !== undefined
            ? Number(d.sell_price)
            : RANCH_SELL_PRICES[d.mat_id] !== undefined
              ? RANCH_SELL_PRICES[d.mat_id]
              : Number(d.rarity) >= 3
                ? 10
                : 3;
        totalDailyValue += expDay * sellPrice;
        return {
          ...d,
          expected_per_day: expDay,
          sell_price: sellPrice,
          daily_value: expDay * sellPrice,
          icon: normalizeAssetPath(d.icon),
        };
      });
      mappedDrops.sort((a, b) => b.daily_value - a.daily_value);
      kiboRanchList.push({
        kibo: k,
        drops: mappedDrops,
        totalDailyValue,
      });
    });
    kiboRanchList.sort((a, b) => {
      if (b.totalDailyValue !== a.totalDailyValue)
        return b.totalDailyValue - a.totalDailyValue;
      return parseNoRank(a.kibo.no) - parseNoRank(b.kibo.no);
    });

    const recommendedKiboRanchList = buildRecommendedKiboRanchList(
      materialsList,
      kiboRanchList,
    );

    return {
      orderedJobs,
      talentsList,
      materialsList,
      kiboRanchList,
      recommendedKiboRanchList,
    };
  }

  function buildRecommendedKiboRanchList(materialsList, kiboRanchList) {
    const TARGET_SLOTS = 36;
    const MIN_PER_MATERIAL = 2;
    if (!kiboRanchList.length) return [];

    const coverage = new Map();
    const selected = [];

    // 1. Cover every material with at least 2 highest-yield Kibos
    materialsList.forEach((m) => {
      const matKey = m.mat_id || m.name;
      while (
        (coverage.get(matKey) || 0) < MIN_PER_MATERIAL &&
        selected.length < TARGET_SLOTS
      ) {
        let bestEntry = null;
        let bestYield = -1;
        for (const entry of kiboRanchList) {
          const drop = entry.drops.find(
            (d) => (d.mat_id || d.name) === matKey,
          );
          if (!drop) continue;
          const yieldVal = Number(drop.expected_per_day) || 0;
          if (
            yieldVal > bestYield ||
            (yieldVal === bestYield &&
              bestEntry &&
              entry.totalDailyValue > bestEntry.totalDailyValue)
          ) {
            bestYield = yieldVal;
            bestEntry = entry;
          }
        }
        if (!bestEntry) break;
        selected.push(bestEntry);
        bestEntry.drops.forEach((d) => {
          const dKey = d.mat_id || d.name;
          coverage.set(dKey, (coverage.get(dKey) || 0) + 1);
        });
      }
    });

    // 2. Fill remaining slots evenly across top daily-value Kibos from different material groups
    if (selected.length < TARGET_SLOTS) {
      const maxDailyValue = kiboRanchList[0].totalDailyValue;
      const topKibos = kiboRanchList.filter(
        (e) => Math.abs(e.totalDailyValue - maxDailyValue) < 1e-6,
      );
      const groupMap = new Map();
      topKibos.forEach((entry) => {
        const primaryDrop = entry.drops[0];
        const groupKey = primaryDrop
          ? primaryDrop.mat_id || primaryDrop.name
          : entry.kibo.id;
        if (!groupMap.has(groupKey)) groupMap.set(groupKey, []);
        groupMap.get(groupKey).push(entry);
      });

      const groups = Array.from(groupMap.values());
      const roundRobinTop = [];
      let added = true;
      let idx = 0;
      while (added) {
        added = false;
        for (const g of groups) {
          if (idx < g.length) {
            roundRobinTop.push(g[idx]);
            added = true;
          }
        }
        idx += 1;
      }

      let rrIdx = 0;
      while (selected.length < TARGET_SLOTS && roundRobinTop.length) {
        selected.push(roundRobinTop[rrIdx % roundRobinTop.length]);
        rrIdx += 1;
      }
    }

    // Aggregate counts per Kibo
    const countMap = new Map();
    selected.forEach((entry) => {
      const id = entry.kibo.id;
      if (!countMap.has(id)) {
        countMap.set(id, { entry, count: 0 });
      }
      countMap.get(id).count += 1;
    });

    return Array.from(countMap.values());
  }

  async function initKiboGuide() {
    if (
      window.SiteLayout &&
      typeof window.SiteLayout.initFremmGauge === "function"
    ) {
      window.SiteLayout.initFremmGauge();
    }

    const statContainer = document.getElementById("stat-container");
    const overviewGrid = document.getElementById("job-overview-grid");
    const statFilterPills = document.getElementById("stat-filter-pills");
    const talentsGrid = document.getElementById("talents-grid");
    const matGrid = document.getElementById("material-grid");

    let model;
    try {
      const kiboDB = await loadKiboDatabase();
      model = buildGuideModel(kiboDB);
    } catch (err) {
      statContainer.innerHTML = `<div class="guide-empty-state">${escapeHtml(err.message || "Lỗi tải dữ liệu.")}</div>`;
      return;
    }

    // State
    let activeJob = model.orderedJobs[0] ? model.orderedJobs[0].id : "";
    let statQuery = "";
    let activeTalentCat = "all";
    let activeTalentLv = 3;
    let talentQuery = "";
    let activeMatCat = "all";
    let matQuery = "";
    let activeRanchMode = "product";
    let kiboRanchPage = 1;
    const expandedMats = new Set();
    const expandedTalents = new Set();

    // 1. Render Overview Grid + Job Filter Pills
    function renderOverviewAndJobPills() {
      overviewGrid.innerHTML = model.orderedJobs
        .map((job) => {
          const bestEntry = sortEntriesByPriority(job.entries)[0];
          const peakText = bestEntry
            ? `Đỉnh ${formatScoreRange(bestEntry.score_min, bestEntry.score_max)}`
            : "";
          return `
          <button type="button" class="job-overview-btn" data-jump-job="${job.id}">
            <img src="${job.icon}" alt="${escapeHtml(job.name)}" class="job-overview-icon">
            <div class="job-overview-meta">
              <span class="job-overview-name">${escapeHtml(job.name)}</span>
              <span class="job-overview-peak">${escapeHtml(peakText)}</span>
            </div>
          </button>`;
        })
        .join("");

      statFilterPills.innerHTML = model.orderedJobs
        .map(
          (job) => `
        <button type="button" class="filter-pill ${activeJob === job.id ? "active" : ""}" data-stat="${job.id}">
          <img src="${job.icon}" alt="" class="pill-job-icon">
          <span>${escapeHtml(job.name)}</span>
        </button>`,
        )
        .join("");

      overviewGrid.querySelectorAll("[data-jump-job]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeJob = btn.dataset.jumpJob;
          updateStatFilterUI();
          renderJobSections();
          const sec = document.getElementById("sec-stats");
          if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });

      statFilterPills.querySelectorAll(".filter-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          activeJob = pill.dataset.stat;
          updateStatFilterUI();
          renderJobSections();
        });
      });
    }

    function updateStatFilterUI() {
      statFilterPills.querySelectorAll(".filter-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.stat === activeJob);
      });
    }

    // 2. Render Job Sections Algorithmically
    function renderJobSections() {
      const q = statQuery.toLowerCase().trim();
      const visibleJobs = model.orderedJobs.filter(
        (j) => !activeJob || j.id === activeJob,
      );

      const htmlParts = [];
      visibleJobs.forEach((job) => {
        const matchedEntries = job.entries.filter((ent) => {
          if (!q) return true;
          const k = ent.kibo;
          const talentsStr = ((k.homestead && k.homestead.talents) || [])
            .map((t) => `${t.name} ${t.original_name}`)
            .join(" ");
          const hay =
            `${k.name} ${k.original_name} ${job.name} ${talentsStr}`.toLowerCase();
          return hay.includes(q);
        });

        if (matchedEntries.length === 0) return;

        const sortedEntries = sortEntriesByPriority(matchedEntries);

        function renderKiboCard(ent) {
          const k = ent.kibo;
          const rawJobs = (k.homestead && k.homestead.jobs) || [];
          const talents = (k.homestead && k.homestead.talents) || [];

          // Đưa chỉ số của tab đang chọn lên đầu
          const orderedJobs = [...rawJobs].sort((a, b) => {
            if (a.id === job.id && b.id !== job.id) return -1;
            if (b.id === job.id && a.id !== job.id) return 1;
            return 0;
          });

          const jobsBadges = orderedJobs
            .map((jj) => {
              const isPrimary = jj.id === job.id || orderedJobs.length === 1;
              const roleClass = isPrimary ? "is-primary" : "is-secondary";
              return `
              <span class="mini-job-item ${roleClass}" title="${escapeHtml(jj.name)}">
                <img src="${normalizeAssetPath(jj.icon)}" alt="${escapeHtml(jj.name)}" class="mini-job-icon">
                <span>${formatScoreRange(jj.score_min, jj.score_max)}</span>
              </span>`;
            })
            .join("");

          const talentsListHtml = talents.length
            ? talents
                .map((t) => {
                  const lvObj =
                    (t.levels && t.levels[t.levels.length - 1]) || null;
                  return `
                  <li>
                    <img src="${normalizeAssetPath(t.icon)}" alt="">
                    <span><strong>${escapeHtml(t.name)}</strong>${lvObj ? `: ${escapeHtml(lvObj.desc)}` : ""}</span>
                  </li>`;
                })
                .join("")
            : `<li class="no-talents-msg">Kibo này không có Thiên phú gia viên</li>`;

          const talentsBlockHtml = `
              <button type="button" class="kibo-talents-toggle" aria-expanded="false">
                <span>Thiên phú gia viên</span>
                <span class="kibo-talents-arrow" aria-hidden="true">▾</span>
              </button>
              <ul class="top-kibo-talents">
                ${talentsListHtml}
              </ul>`;

          return `
            <article class="top-kibo-card">
              <div class="top-kibo-head">
                <img src="${normalizeAssetPath(k.image)}" alt="${escapeHtml(k.name)}" class="top-kibo-img" loading="lazy">
                <div class="top-kibo-info">
                  <a href="${getKiboHref(k.id)}" class="top-kibo-name" title="${escapeHtml(k.name)}">${escapeHtml(k.name)}</a>
                  <div class="top-kibo-jobs">${jobsBadges}</div>
                </div>
              </div>
              ${talentsBlockHtml}
            </article>`;
        }

        const maxCeiling = Math.max(...sortedEntries.map((e) => e.score_max));
        const maxFloor = Math.max(...sortedEntries.map((e) => e.score_min));

        const bothBestEntries = sortedEntries.filter(
          (e) => e.score_max === maxCeiling && e.score_min === maxFloor,
        );
        const ceilingBestEntries = sortedEntries.filter(
          (e) => e.score_max === maxCeiling,
        );
        const floorBestEntries = [...sortedEntries]
          .filter((e) => e.score_min === maxFloor)
          .sort((a, b) => {
            if (b.score_min !== a.score_min) return b.score_min - a.score_min;
            if (b.score_max !== a.score_max) return b.score_max - a.score_max;
            return parseNoRank(a.kibo.no) - parseNoRank(b.kibo.no);
          });

        const displayedIds = new Set();
        let highlightSectionsHtml = "";

        if (bothBestEntries.length > 0) {
          bothBestEntries.forEach((e) => displayedIds.add(e.kibo.id));
          highlightSectionsHtml += `
            <h4 class="top-kibo-heading">Chỉ Số Cao Nhất</h4>
            <div class="top-kibo-grid">${bothBestEntries.map(renderKiboCard).join("")}</div>
          `;

          const exceptionCeilingEntries = ceilingBestEntries.filter(
            (e) => !displayedIds.has(e.kibo.id),
          );
          if (exceptionCeilingEntries.length > 0) {
            exceptionCeilingEntries.forEach((e) => displayedIds.add(e.kibo.id));
            highlightSectionsHtml += `
              <h4 class="top-kibo-heading" style="margin-top: 24px;">Chỉ Số Trần Cao Nhất</h4>
              <div class="top-kibo-grid">${exceptionCeilingEntries.map(renderKiboCard).join("")}</div>
            `;
          }
        } else {
          ceilingBestEntries.forEach((e) => displayedIds.add(e.kibo.id));
          highlightSectionsHtml += `
            <h4 class="top-kibo-heading">Chỉ Số Trần Cao Nhất</h4>
            <div class="top-kibo-grid">${ceilingBestEntries.map(renderKiboCard).join("")}</div>
          `;

          const remainingFloorEntries = floorBestEntries.filter(
            (e) => !displayedIds.has(e.kibo.id),
          );
          if (remainingFloorEntries.length > 0) {
            remainingFloorEntries.forEach((e) => displayedIds.add(e.kibo.id));
            highlightSectionsHtml += `
              <h4 class="top-kibo-heading" style="margin-top: 24px;">Chỉ Số Sàn Cao Nhất</h4>
              <div class="top-kibo-grid">${remainingFloorEntries.map(renderKiboCard).join("")}</div>
            `;
          }
        }

        const bracketMap = new Map();
        sortedEntries.forEach((ent) => {
          if (displayedIds.has(ent.kibo.id)) return;
          const bKey = `${ent.score_min}_${ent.score_max}`;
          if (!bracketMap.has(bKey)) {
            bracketMap.set(bKey, {
              score_min: ent.score_min,
              score_max: ent.score_max,
              items: [],
            });
          }
          bracketMap.get(bKey).items.push(ent);
        });

        const remainingBrackets = Array.from(bracketMap.values()).sort(
          (a, b) => {
            if (b.score_max !== a.score_max) return b.score_max - a.score_max;
            return b.score_min - a.score_min;
          },
        );

        const otherEntries = remainingBrackets.flatMap((br) => br.items);
        const otherKibosHtml = otherEntries.length
          ? `<div class="top-kibo-grid other-kibo-grid">${otherEntries.map(renderKiboCard).join("")}</div>`
          : "";

        htmlParts.push(`
          <div class="stat-section" data-stat-id="${job.id}">
            <div class="stat-sec-header">
              <div class="stat-sec-title-wrap">
                <img src="${job.icon}" alt="${escapeHtml(job.name)}" class="stat-sec-icon">
                <h3 class="stat-sec-title">${escapeHtml(job.name)}</h3>
              </div>
            </div>

            ${highlightSectionsHtml}

            ${
              otherKibosHtml
                ? `
              <h4 class="tier-sec-title" style="margin-top: 28px;">Các Kibo Khác</h4>
              ${otherKibosHtml}
            `
                : ""
            }
          </div>`);
      });

      statContainer.innerHTML = htmlParts.length
        ? htmlParts.join("")
        : '<div class="guide-empty-state">Không tìm thấy Kibo phù hợp với bộ lọc hiện tại.</div>';
    }

    // Event delegation cho nút đóng/mở thiên phú trên thẻ Kibo
    statContainer.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest(".kibo-talents-toggle");
      if (!toggleBtn) return;
      const card = toggleBtn.closest(".top-kibo-card");
      if (!card) return;
      const isOpen = card.classList.toggle("is-talents-open");
      toggleBtn.setAttribute("aria-expanded", String(isOpen));
    });

    // 3. Render Homestead Talents Section
    function getKiboTalentScore(k, t) {
      const jobs = (k.homestead && k.homestead.jobs) || [];
      if (t.labor_id) {
        const matched = jobs.find((j) => j.id === t.labor_id);
        if (matched) return Number(matched.score_max) || 0;
      }
      return Math.max(0, ...jobs.map((j) => Number(j.score_max) || 0));
    }

    function renderTalentsSection() {
      const q = talentQuery.toLowerCase().trim();
      const filtered = model.talentsList.filter((t) => {
        if (activeTalentCat !== "all" && t.category !== activeTalentCat)
          return false;
        if (!q) return true;
        const kNames = t.kibos
          .map((k) => `${k.name} ${k.original_name}`)
          .join(" ");
        const lvDesc = (t.levels || []).map((l) => l.desc).join(" ");
        return `${t.name} ${t.original_name} ${lvDesc} ${kNames}`
          .toLowerCase()
          .includes(q);
      });

      if (!filtered.length) {
        talentsGrid.innerHTML =
          '<div class="guide-empty-state" style="grid-column:1/-1;">Không tìm thấy thiên phú phù hợp.</div>';
        return;
      }

      talentsGrid.innerHTML = filtered
        .map((t) => {
          const lvRow =
            (t.levels || []).find((l) => Number(l.level) === activeTalentLv) ||
            (t.levels && t.levels[t.levels.length - 1]);

          const sortedKibos = [...t.kibos].sort((a, b) => {
            const sa = getKiboTalentScore(a, t);
            const sb = getKiboTalentScore(b, t);
            if (sb !== sa) return sb - sa;
            return parseNoRank(a.no) - parseNoRank(b.no);
          });

          const topScore = sortedKibos.length
            ? getKiboTalentScore(sortedKibos[0], t)
            : 0;
          const topKibos = sortedKibos.filter(
            (k) => getKiboTalentScore(k, t) === topScore,
          );
          const isExpanded = expandedTalents.has(t.key) || q.length > 0;
          const hasMore = sortedKibos.length > topKibos.length;
          const shownKibos = isExpanded ? sortedKibos : topKibos;

          const kiboChips = shownKibos
            .map((k) => {
              const jobsIcons = ((k.homestead && k.homestead.jobs) || [])
                .map(
                  (j) =>
                    `<img src="${normalizeAssetPath(j.icon)}" alt="${escapeHtml(j.name)}" title="${escapeHtml(j.name)} ${formatScoreRange(j.score_min, j.score_max)}">`,
                )
                .join("");
              return `
            <a href="${getKiboHref(k.id)}" class="tier-kibo-item">
              <img src="${normalizeAssetPath(k.image)}" alt="${escapeHtml(k.name)}" class="tier-kibo-avatar" loading="lazy">
              <span>${escapeHtml(k.name)}</span>
              ${jobsIcons ? `<span class="tier-kibo-extra">${jobsIcons}</span>` : ""}
            </a>`;
            })
            .join("");

          const iconHtml = t.icon
            ? `<img src="${t.icon}" alt="${escapeHtml(t.name)}" class="talent-card-icon" loading="lazy">`
            : "";

          const expandBtnHtml =
            hasMore && !q
              ? `<button type="button" class="mat-expand-btn" data-expand-talent="${escapeHtml(t.key)}">${isExpanded ? "Thu gọn" : "Xem thêm"}</button>`
              : "";

          return `
          <article class="talent-guide-card">
            <div class="talent-card-head">
              ${iconHtml}
              <div>
                <h3 class="talent-card-title">${escapeHtml(t.name)}</h3>
                <div class="talent-card-orig">${escapeHtml(t.original_name)}</div>
              </div>
            </div>
            <div class="talent-card-desc">${escapeHtml(lvRow ? lvRow.desc : "")}</div>
            <div class="talent-kibo-list">${kiboChips}</div>
            ${expandBtnHtml}
          </article>`;
        })
        .join("");

      talentsGrid.querySelectorAll("[data-expand-talent]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.expandTalent;
          if (expandedTalents.has(key)) expandedTalents.delete(key);
          else expandedTalents.add(key);
          renderTalentsSection();
        });
      });
    }

    // 4. Render Ranch Materials Section (Theo Sản Phẩm / Theo Kibo)
    function renderMaterialsSection() {
      const q = matQuery.toLowerCase().trim();
      const matFilterPillsWrap = document.getElementById("mat-filter-pills");
      if (matFilterPillsWrap) {
        matFilterPillsWrap.style.display =
          activeRanchMode === "product" ? "" : "none";
      }

      function renderKiboRanchCard(entry, recommendedCount) {
        const k = entry.kibo;
        const dropsHtml = entry.drops
          .map((d) => {
            const matHref =
              d.mat_id && d.linkable !== false
                ? getMaterialHref(d.mat_id)
                : "";
            const rateText = d.expected_per_day
              ? `${d.expected_per_day}/ngày`
              : `${d.rate || 0}%`;
            return matHref
              ? `<a href="${matHref}" class="mat-kibo-chip">
                   <img src="${d.icon}" alt="${escapeHtml(d.name)}" class="mat-kibo-avatar" loading="lazy">
                   <span>${escapeHtml(d.name)}</span>
                   <span class="mat-kibo-rate">${rateText}</span>
                 </a>`
              : `<span class="mat-kibo-chip">
                   <img src="${d.icon}" alt="${escapeHtml(d.name)}" class="mat-kibo-avatar" loading="lazy">
                   <span>${escapeHtml(d.name)}</span>
                   <span class="mat-kibo-rate">${rateText}</span>
                 </span>`;
          })
          .join("");

        const dailyValueText = `Giá trị sản lượng theo ngày: ${entry.totalDailyValue.toLocaleString("vi-VN")}`;
        const countLine =
          recommendedCount > 0
            ? `<span>Số lượng đề xuất: ${recommendedCount}</span>`
            : "";

        return `
        <article class="material-guide-card">
          <div class="mat-card-header">
            <div class="mat-card-img-wrap">
              <img src="${normalizeAssetPath(k.image)}" alt="${escapeHtml(k.name)}" class="mat-card-img" loading="lazy">
            </div>
            <div class="mat-card-info">
              <h3><a href="${getKiboHref(k.id)}">${escapeHtml(k.name)}</a></h3>
              <div class="mat-meta-line">
                <span>${escapeHtml(dailyValueText)}</span>
                ${countLine}
              </div>
            </div>
          </div>
          <div>
            <div class="mat-producers-header">Sản Phẩm Trang Trại</div>
            <div class="mat-kibo-list">${dropsHtml}</div>
          </div>
        </article>`;
      }

      if (activeRanchMode === "recommended") {
        const filteredRec = model.recommendedKiboRanchList.filter(({ entry }) => {
          if (!q) return true;
          const k = entry.kibo;
          const dNames = entry.drops
            .map((d) => `${d.name} ${d.original_name}`)
            .join(" ");
          return `${k.name} ${k.original_name} ${dNames}`
            .toLowerCase()
            .includes(q);
        });

        if (!filteredRec.length) {
          matGrid.innerHTML =
            '<div class="guide-empty-state" style="grid-column:1/-1;">Không tìm thấy Kibo đề xuất phù hợp.</div>';
          return;
        }

        matGrid.innerHTML = filteredRec
          .map(({ entry, count }) => renderKiboRanchCard(entry, count))
          .join("");
        return;
      }

      if (activeRanchMode === "kibo") {
        const filteredKibos = model.kiboRanchList.filter((entry) => {
          if (!q) return true;
          const k = entry.kibo;
          const dNames = entry.drops
            .map((d) => `${d.name} ${d.original_name}`)
            .join(" ");
          return `${k.name} ${k.original_name} ${dNames}`
            .toLowerCase()
            .includes(q);
        });

        if (!filteredKibos.length) {
          matGrid.innerHTML =
            '<div class="guide-empty-state" style="grid-column:1/-1;">Không tìm thấy Kibo sản xuất phù hợp.</div>';
          return;
        }

        const perPage = 10;
        const totalPages = Math.max(1, Math.ceil(filteredKibos.length / perPage));
        if (kiboRanchPage > totalPages) kiboRanchPage = totalPages;
        if (kiboRanchPage < 1) kiboRanchPage = 1;
        const pageItems = filteredKibos.slice(
          (kiboRanchPage - 1) * perPage,
          kiboRanchPage * perPage,
        );

        const cardsHtml = pageItems
          .map((entry) => renderKiboRanchCard(entry, 0))
          .join("");

        let paginationHtml = "";
        if (totalPages > 1) {
          const pageButtons = Array.from({ length: totalPages }, (_, idx) => {
            const p = idx + 1;
            return `<button type="button" class="filter-pill${p === kiboRanchPage ? " active" : ""}" data-krpage="${p}">${p}</button>`;
          }).join("");

          paginationHtml = `
            <div class="kibo-ranch-pagination" style="grid-column:1/-1; display:flex; justify-content:center; align-items:center; gap:8px; flex-wrap:wrap; margin-top:8px;">
              <button type="button" class="filter-pill" data-krpage="${kiboRanchPage - 1}"${kiboRanchPage <= 1 ? " disabled" : ""}>‹</button>
              ${pageButtons}
              <button type="button" class="filter-pill" data-krpage="${kiboRanchPage + 1}"${kiboRanchPage >= totalPages ? " disabled" : ""}>›</button>
            </div>`;
        }

        matGrid.innerHTML = cardsHtml + paginationHtml;

        matGrid.querySelectorAll("[data-krpage]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const targetPage = Number(btn.dataset.krpage);
            if (!targetPage || targetPage < 1 || targetPage > totalPages) return;
            kiboRanchPage = targetPage;
            renderMaterialsSection();
          });
        });
        return;
      }

      const filtered = model.materialsList.filter((m) => {
        if (activeMatCat !== "all" && m.category !== activeMatCat) return false;
        if (!q) return true;
        const kNames = m.producers
          .map((p) => `${p.kibo.name} ${p.kibo.original_name}`)
          .join(" ");
        return `${m.name} ${m.original_name} ${m.category} ${kNames}`
          .toLowerCase()
          .includes(q);
      });

      if (!filtered.length) {
        matGrid.innerHTML =
          '<div class="guide-empty-state" style="grid-column:1/-1;">Không tìm thấy sản vật phù hợp.</div>';
        return;
      }

      matGrid.innerHTML = filtered
        .map((m) => {
          const key = m.item_id || m.name;
          const isExpanded = expandedMats.has(key) || q.length > 0;
          const limit = 12;
          const shownProducers = isExpanded
            ? m.producers
            : m.producers.slice(0, limit);
          const hasMore = m.producers.length > limit;

          const titleHtml =
            m.mat_id && m.linkable !== false
              ? `<a href="${getMaterialHref(m.mat_id)}">${escapeHtml(m.name)}</a>`
              : escapeHtml(m.name);

          const cycleMins = m.cycle_s ? Math.floor(m.cycle_s / 60) : 0;
          const cycleRem = m.cycle_s ? m.cycle_s % 60 : 0;
          const cycleText = m.cycle_s
            ? cycleMins > 0 && cycleRem === 0
              ? `Chu kỳ ${cycleMins} phút`
              : cycleMins > 0
                ? `Chu kỳ ${cycleMins} phút ${cycleRem} giây`
                : `Chu kỳ ${m.cycle_s} giây`
            : "";
          const qtyText = `Số lượng ${formatQtyRange(m.qty_min, m.qty_max)}`;

          const chipsHtml = shownProducers
            .map((p) => {
              const rateBadge = p.expected_per_day
                ? `${p.expected_per_day}/ngày`
                : `${p.rate}%`;
              return `
          <a href="${getKiboHref(p.kibo.id)}" class="mat-kibo-chip">
            <img src="${normalizeAssetPath(p.kibo.image)}" alt="${escapeHtml(p.kibo.name)}" class="mat-kibo-avatar" loading="lazy">
            <span>${escapeHtml(p.kibo.name)}</span>
            <span class="mat-kibo-rate">${rateBadge}</span>
          </a>`;
            })
            .join("");

          const expandBtnHtml =
            hasMore && !q
              ? `<button type="button" class="mat-expand-btn" data-expand-mat="${escapeHtml(key)}">${isExpanded ? "Thu gọn" : "Xem toàn bộ"}</button>`
              : "";

          return `
          <article class="material-guide-card">
            <div class="mat-card-header">
              <div class="mat-card-img-wrap">
                <img src="${m.icon}" alt="${escapeHtml(m.name)}" class="mat-card-img" loading="lazy">
              </div>
              <div class="mat-card-info">
                <h3>${titleHtml}</h3>
                <div class="mat-meta-line">
                  <span class="mat-meta-cat">${escapeHtml(m.category)}</span>
                  ${cycleText ? `<span>${escapeHtml(cycleText)}</span>` : ""}
                  <span>${escapeHtml(qtyText)}</span>
                </div>
              </div>
            </div>
            <div>
              <div class="mat-producers-header">Kibo Sản Xuất Theo Sản Lượng / Ngày</div>
              <div class="mat-kibo-list">${chipsHtml}</div>
              ${expandBtnHtml}
            </div>
          </article>`;
        })
        .join("");

      matGrid.querySelectorAll("[data-expand-mat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.expandMat;
          if (expandedMats.has(key)) expandedMats.delete(key);
          else expandedMats.add(key);
          renderMaterialsSection();
        });
      });
    }

    // Bind Talent & Material Controls
    document.getElementById("stat-search").addEventListener("input", (e) => {
      statQuery = e.target.value;
      renderJobSections();
    });

    document
      .querySelectorAll("#talent-cat-pills .filter-pill")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          activeTalentCat = btn.dataset.tcat;
          document
            .querySelectorAll("#talent-cat-pills .filter-pill")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          renderTalentsSection();
        });
      });

    document
      .querySelectorAll("#talent-lv-pills .filter-pill")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          activeTalentLv = parseInt(btn.dataset.lv, 10) || 3;
          document
            .querySelectorAll("#talent-lv-pills .filter-pill")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          renderTalentsSection();
        });
      });

    document.getElementById("talent-search").addEventListener("input", (e) => {
      talentQuery = e.target.value;
      renderTalentsSection();
    });

    document
      .querySelectorAll("#ranch-mode-tabs .filter-pill")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          activeRanchMode = btn.dataset.rmode || "product";
          kiboRanchPage = 1;
          document
            .querySelectorAll("#ranch-mode-tabs .filter-pill")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          renderMaterialsSection();
        });
      });

    document
      .querySelectorAll("#mat-filter-pills .filter-pill")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          activeMatCat = btn.dataset.filter;
          document
            .querySelectorAll("#mat-filter-pills .filter-pill")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          renderMaterialsSection();
        });
      });

    document.getElementById("mat-search").addEventListener("input", (e) => {
      matQuery = e.target.value;
      kiboRanchPage = 1;
      renderMaterialsSection();
    });

    // Initial Render
    renderOverviewAndJobPills();
    renderJobSections();
    renderTalentsSection();
    renderMaterialsSection();

    if (
      window.SiteLayout &&
      typeof window.SiteLayout.initFremmGauge === "function"
    ) {
      window.SiteLayout.initFremmGauge();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initKiboGuide);
  } else {
    initKiboGuide();
  }
})();
