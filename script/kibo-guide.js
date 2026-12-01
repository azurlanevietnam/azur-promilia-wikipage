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
    小胃口的好帮手: ["fire"],
    纺织天性: ["handmade", "forge"],
    制革天性: ["handmade", "forge"],
    磨制天性: ["handmade"],
    采伐先锋: ["wood"],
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
    采石先锋: ["mine"],
    采矿先锋: ["mine"],
    狩猎先锋: ["care"],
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
        "../datas/kibo/kibo.json",
        "/datas/kibo/kibo.json",
        "../data/kibo/kibo.json",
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
    await loadScript("../datas/kibo/kibo.js");
    if (window.KIBO_DATA) return window.KIBO_DATA;
    throw new Error("Không thể tải dữ liệu Kibo.");
  }

  function getTalentCategory(origName) {
    if (origName.endsWith("天性")) return "refund";
    if (origName.endsWith("先锋") || origName === "促进孵化") return "speed";
    if (origName.endsWith("能手")) return "double";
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
          talentsMap.set(key, {
            key,
            name: t.name,
            original_name: t.original_name,
            category: getTalentCategory(t.original_name || ""),
            icon: normalizeAssetPath(t.icon),
            levels: t.levels || [],
            kibos: [],
          });
        }
        talentsMap.get(key).kibos.push(k);
      });

      drops.forEach((d) => {
        const mKey = d.item_id || d.name;
        if (!materialsMap.has(mKey)) {
          materialsMap.set(mKey, {
            item_id: d.item_id,
            mat_id: d.mat_id || null,
            name: d.name,
            original_name: d.original_name,
            category: d.category,
            rarity: Number(d.rarity) || 1,
            icon: normalizeAssetPath(d.icon),
            cycle_s: cycleS,
            qty_min: Number(d.qty_min) || 1,
            qty_max: Number(d.qty_max) || 1,
            producers: [],
          });
        }
        materialsMap.get(mKey).producers.push({
          kibo: k,
          rate: Number(d.rate) || 0,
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
        if (b.rate !== a.rate) return b.rate - a.rate;
        return parseNoRank(a.kibo.no) - parseNoRank(b.kibo.no);
      });
    });

    return { orderedJobs, talentsList, materialsList };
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
    const expandedMats = new Set();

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

          const talentsBlockHtml = talents.length
            ? `
              <button type="button" class="kibo-talents-toggle" aria-expanded="false">
                <span>Thiên phú gia viên</span>
                <span class="kibo-talents-arrow" aria-hidden="true">▾</span>
              </button>
              <ul class="top-kibo-talents">
                ${talents
                  .map((t) => {
                    const lvObj =
                      (t.levels && t.levels[t.levels.length - 1]) || null;
                    return `
                    <li>
                      <img src="${normalizeAssetPath(t.icon)}" alt="">
                      <span><strong>${escapeHtml(t.name)}</strong>${lvObj ? `: ${escapeHtml(lvObj.desc)}` : ""}</span>
                    </li>`;
                  })
                  .join("")}
              </ul>`
            : "";

          return `
            <article class="top-kibo-card">
              <div class="top-kibo-head">
                <img src="${normalizeAssetPath(k.image)}" alt="${escapeHtml(k.name)}" class="top-kibo-img" loading="lazy">
                <div class="top-kibo-info">
                  <a href="${getKiboHref(k.id)}" class="top-kibo-name">${escapeHtml(k.name)}</a>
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

        const otherTiersHtml = remainingBrackets
          .map((br) => {
            const chipsHtml = br.items
              .map((ent) => {
                const k = ent.kibo;
                const otherJobs = (
                  (k.homestead && k.homestead.jobs) ||
                  []
                ).filter((oj) => oj.id !== job.id);
                const extraIcons = [
                  ...otherJobs.map(
                    (oj) =>
                      `<img src="${normalizeAssetPath(oj.icon)}" alt="${escapeHtml(oj.name)}" title="${escapeHtml(oj.name)} ${formatScoreRange(oj.score_min, oj.score_max)}">`,
                  ),
                  ...((k.homestead && k.homestead.talents) || [])
                    .slice(0, 1)
                    .map(
                      (t) =>
                        `<img src="${normalizeAssetPath(t.icon)}" alt="${escapeHtml(t.name)}" title="${escapeHtml(t.name)}">`,
                    ),
                ].join("");
                return `
              <a href="${getKiboHref(k.id)}" class="tier-kibo-item">
                <img src="${normalizeAssetPath(k.image)}" alt="${escapeHtml(k.name)}" class="tier-kibo-avatar" loading="lazy">
                <span>${escapeHtml(k.name)}</span>
                ${extraIcons ? `<span class="tier-kibo-extra">${extraIcons}</span>` : ""}
              </a>`;
              })
              .join("");

            return `
            <div class="tier-row">
              <div class="tier-badge">${formatScoreRange(br.score_min, br.score_max)}</div>
              <div class="tier-kibos">${chipsHtml}</div>
            </div>`;
          })
          .join("");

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
              otherTiersHtml
                ? `
              <h4 class="tier-sec-title" style="margin-top: 28px;">Các Kibo Khác</h4>
              <div class="tier-container">${otherTiersHtml}</div>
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
          const kiboChips = t.kibos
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

          return `
          <article class="talent-guide-card">
            <div class="talent-card-head">
              <img src="${t.icon}" alt="${escapeHtml(t.name)}" class="talent-card-icon" loading="lazy">
              <div>
                <h3 class="talent-card-title">${escapeHtml(t.name)}</h3>
                <div class="talent-card-orig">${escapeHtml(t.original_name)}</div>
              </div>
            </div>
            <div class="talent-card-desc">${escapeHtml(lvRow ? lvRow.desc : "")}</div>
            <div class="talent-kibo-list">${kiboChips}</div>
          </article>`;
        })
        .join("");
    }

    // 4. Render Ranch Materials Section
    function renderMaterialsSection() {
      const q = matQuery.toLowerCase().trim();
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

          const titleHtml = m.mat_id
            ? `<a href="${getMaterialHref(m.mat_id)}">${escapeHtml(m.name)}</a>`
            : escapeHtml(m.name);

          const cycleText = m.cycle_s ? `Chu kỳ ${m.cycle_s}s` : "";
          const qtyText = `Số lượng ${formatQtyRange(m.qty_min, m.qty_max)}`;

          const chipsHtml = shownProducers
            .map(
              (p) => `
          <a href="${getKiboHref(p.kibo.id)}" class="mat-kibo-chip">
            <img src="${normalizeAssetPath(p.kibo.image)}" alt="${escapeHtml(p.kibo.name)}" class="mat-kibo-avatar" loading="lazy">
            <span>${escapeHtml(p.kibo.name)}</span>
            <span class="mat-kibo-rate">${p.rate}%</span>
          </a>`,
            )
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
              <div class="mat-producers-header">Kibo Sản Xuất Theo Tỉ Lệ Rơi</div>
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
