(() => {
  "use strict";

  const CH = {
    all: { label: "全部", color: "#ecedee" },
    basemodel: { label: "基模", color: "#c6f432" },
    embodied: { label: "具身", color: "#4fd6ea" },
    agent: { label: "AI Agent", color: "#a78bff" },
    talent: { label: "顶尖专项", color: "#ffb547" },
    overseas: { label: "海外 Lab", color: "#ff7096" },
    saved: { label: "收藏", color: "#ffffff" },
  };
  const STAGE_COLOR = { "日常实习": "#c6f432", "暑期实习": "#c6f432", "顶尖人才专项": "#ffb547", "校招 / 秋招": "#4fd6ea", "社招": "#a0a6ad" };
  const STAGE_ORDER = ["日常实习", "暑期实习", "顶尖人才专项", "校招 / 秋招", "社招"];
  const INTERN = new Set(["日常实习", "暑期实习", "顶尖人才专项"]);
  const PAGE = 60;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");

  const state = { ch: "all", q: "", stage: "", track: "", city: "", company: "", intern: false, fresh: false, sort: "new", limit: PAGE };
  let JOBS = [], META = null, LINKS = { talent: [], direct: [], overseas: [] }, TODAY = "", COMPANY = {};
  let saved = new Set();
  try { saved = new Set(JSON.parse(localStorage.getItem("faj:saved") || "[]")); } catch (_) { /* private mode */ }

  // --------------------------------------------------------------- utils
  function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const MARK_COLORS = ["#c6f432", "#4fd6ea", "#a78bff", "#ffb547", "#ff7096", "#7cf0b0", "#8fb4ff", "#f5d06b"];
  const markColor = (slug) => MARK_COLORS[hash(slug) % MARK_COLORS.length];
  const short = (d) => (d ? d.slice(5).replace("-", ".") : "—");
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 1800); }

  // ---------------------------------------------------------- url state
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const k of ["ch", "q", "stage", "track", "city", "company", "sort"]) if (p.has(k)) state[k] = p.get(k);
    state.intern = p.get("intern") === "1";
    state.fresh = p.get("new") === "1";
    if (!CH[state.ch]) state.ch = "all";
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.ch !== "all") p.set("ch", state.ch);
    for (const k of ["q", "stage", "track", "city", "company"]) if (state[k]) p.set(k, state[k]);
    if (state.sort !== "new") p.set("sort", state.sort);
    if (state.intern) p.set("intern", "1");
    if (state.fresh) p.set("new", "1");
    const s = p.toString();
    history.replaceState(null, "", s ? `#${s}` : location.pathname + location.search);
  }

  // -------------------------------------------------------------- data
  async function load() {
    const [j, m, l] = await Promise.all(["data/jobs.json", "data/meta.json", "data/links.json"].map((u) => fetch(u, { cache: "no-cache" }).then((r) => r.json())));
    JOBS = j.jobs; META = m; LINKS = l;
    TODAY = (m.generated_at || "").slice(0, 10);
    for (const c of m.companies) COMPANY[c.slug] = c;
    for (const job of JOBS) job._hay = `${job.title} ${job.company} ${COMPANY[job.slug]?.team || ""} ${job.tracks.join(" ")} ${job.cities.join(" ")} ${job.stage}`.toLowerCase();
  }

  // ------------------------------------------------------------- hero
  function heroStats() {
    const t = META.totals;
    $("#ledeSources").textContent = META.totals.companies;
    document.querySelectorAll("#stats b").forEach((b) => countUp(b, t[b.dataset.k] || 0));
    const upd = META.generated_at.slice(5, 16).replace("T", " ");
    $("#navUpdated").innerHTML = `<i></i>${upd} 更新`;
    $("#footerStatus").textContent = `更新于 ${META.generated_at.slice(0, 16).replace("T", " ")} (UTC+8)`;
  }
  function countUp(el, to) {
    const start = performance.now(), dur = 1400;
    const step = (now) => { const p = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - p, 4); el.textContent = fmt(Math.round(to * e)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  function ticker() {
    // newest intern / talent roles, interleaved across companies
    const pool = JOBS.filter((j) => INTERN.has(j.stage)).slice(0, 200), byCo = new Map();
    for (const j of pool) { if (!byCo.has(j.slug)) byCo.set(j.slug, []); byCo.get(j.slug).push(j); }
    const fresh = [];
    while (fresh.length < 30 && [...byCo.values()].some((a) => a.length)) for (const a of byCo.values()) if (a.length && fresh.length < 30) fresh.push(a.shift());
    const items = fresh.map((j) => `<a class="ticker-item" href="${esc(j.url)}" target="_blank" rel="noopener"><b>${esc(j.company)}</b>${esc(j.title)}<span class="mono">${esc(j.cities[0] || "")}</span></a>`).join("");
    $("#ticker").innerHTML = items + items;
    const n = META.totals.new_today;
    $("#tickerLabel").textContent = n ? `TODAY +${n}` : "LATEST";
  }

  // ------------------------------------------------------------- radar
  function radar() {
    const canvas = $("#radar"), ctx = canvas.getContext("2d"), tip = $("#radarTip");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const comps = META.companies.filter((c) => c.count > 0);
    $("#radarCount").textContent = `${comps.length} TARGETS`;
    const maxCount = Math.max(...comps.map((c) => c.count));
    const blips = comps.map((c) => {
      const h = hash(c.slug), h2 = hash(c.slug + "#r");
      const primary = c.channels.includes("embodied") && !c.channels.includes("basemodel") ? "embodied" : "basemodel";
      const both = c.channels.length > 1;
      const band = both ? [0.5, 0.6] : primary === "basemodel" ? [0.2, 0.48] : [0.64, 0.92];
      return {
        c, angle: ((h % 3600) / 3600) * Math.PI * 2,
        r: band[0] + ((h2 % 1000) / 1000) * (band[1] - band[0]),
        size: 2.6 + Math.sqrt(c.count / maxCount) * 7.5,
        color: primary === "basemodel" ? "#c6f432" : "#4fd6ea",
        hit: -10,
      };
    });
    const labelled = new Set([...comps].sort((a, b) => b.count - a.count).slice(0, 10).map((c) => c.slug));
    let W = 0, H = 0, R = 0, cx = 0, cy = 0, dpr = 1, sweep = -Math.PI / 2, hover = null, last = performance.now();

    function resize() {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = rect.width; H = rect.height; canvas.width = W * dpr; canvas.height = H * dpr;
      cx = W / 2; cy = H / 2; R = Math.min(W, H) / 2 - 26;
    }
    const pos = (b) => [cx + Math.cos(b.angle) * b.r * R, cy + Math.sin(b.angle) * b.r * R];

    function draw(now) {
      const dt = Math.min(64, now - last) / 1000; last = now;
      if (!reduce) sweep += dt * 0.62;
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      bg.addColorStop(0, "rgba(198,244,50,0.05)"); bg.addColorStop(0.7, "rgba(255,255,255,0.012)"); bg.addColorStop(1, "rgba(255,255,255,0.0)");
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

      ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) {
        ctx.strokeStyle = i === 4 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)";
        ctx.setLineDash(i === 4 ? [] : [2, 5]);
        ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
      for (let d = 0; d < 360; d += 5) {
        const a = (d * Math.PI) / 180, l = d % 30 === 0 ? 9 : 4;
        ctx.strokeStyle = d % 30 === 0 ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.1)";
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.lineTo(cx + Math.cos(a) * (R + l), cy + Math.sin(a) * (R + l)); ctx.stroke();
      }
      ctx.font = "10px 'JetBrains Mono', monospace"; ctx.fillStyle = "rgba(255,255,255,0.28)"; ctx.textAlign = "center";
      ctx.fillText("BASE MODEL", cx, cy - R * 0.25 + 12);
      ctx.fillText("EMBODIED", cx, cy - R * 0.75 + 12);

      // sweep wedge
      const span = 0.9;
      if (ctx.createConicGradient) {
        const g = ctx.createConicGradient(sweep - span, cx, cy);
        g.addColorStop(0, "rgba(198,244,50,0)");
        g.addColorStop(span / (Math.PI * 2), "rgba(198,244,50,0.22)");
        g.addColorStop(span / (Math.PI * 2) + 0.0001, "rgba(198,244,50,0)");
        g.addColorStop(1, "rgba(198,244,50,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, sweep - span, sweep); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = "rgba(198,244,50,0.85)"; ctx.lineWidth = 1.4; ctx.shadowColor = "#c6f432"; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); ctx.stroke();
      ctx.shadowBlur = 0;

      // blips
      const sw = ((sweep % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      for (const b of blips) {
        const diff = ((sw - b.angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        if (diff < dt * 0.62 + 0.002 || reduce) b.hit = reduce ? t - 0.4 : t;
        const age = t - b.hit, glow = Math.exp(-age / 1.6);
        const [x, y] = pos(b), isHover = hover === b;
        if (age < 1.4 && !reduce) {
          ctx.strokeStyle = b.color; ctx.globalAlpha = 0.5 * (1 - age / 1.4); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, b.size + age * 22, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.fillStyle = b.color; ctx.globalAlpha = 0.28 + 0.72 * Math.max(glow, isHover ? 1 : 0);
        ctx.shadowColor = b.color; ctx.shadowBlur = 6 + 18 * glow;
        ctx.beginPath(); ctx.arc(x, y, isHover ? b.size + 2 : b.size, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
        if (labelled.has(b.c.slug) || isHover) {
          ctx.font = `${isHover ? 500 : 400} 11px 'JetBrains Mono', 'PingFang SC', monospace`;
          ctx.textAlign = x > cx ? "left" : "right";
          ctx.fillStyle = `rgba(236,237,238,${0.35 + 0.6 * Math.max(glow, isHover ? 1 : 0)})`;
          ctx.fillText(b.c.name, x + (x > cx ? 1 : -1) * (b.size + 7), y + 4);
        }
      }
      ctx.fillStyle = "#c6f432"; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
      $("#radarAngle").textContent = String(Math.round((((sweep + Math.PI / 2) * 180) / Math.PI) % 360)).padStart(3, "0");
      requestAnimationFrame(draw);
    }

    function pick(ev) {
      const rect = canvas.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
      let best = null, bd = 22;
      for (const b of blips) { const [x, y] = pos(b), d = Math.hypot(x - mx, y - my); if (d < Math.max(bd, b.size + 6) && d < bd + b.size) { bd = d; best = b; } }
      return { best, mx, my };
    }
    canvas.addEventListener("mousemove", (ev) => {
      const { best } = pick(ev);
      hover = best; canvas.style.cursor = best ? "pointer" : "crosshair";
      if (best) {
        const [x, y] = pos(best), c = best.c;
        tip.innerHTML = `<b>${esc(c.name)}</b><span>${esc(c.team)} · ${c.count} 岗 · 实习/专项 ${c.intern}</span>`;
        tip.style.left = `${x}px`; tip.style.top = `${y}px`; tip.hidden = false;
      } else tip.hidden = true;
    });
    canvas.addEventListener("mouseleave", () => { hover = null; tip.hidden = true; });
    canvas.addEventListener("click", (ev) => {
      const { best } = pick(ev);
      if (!best) return;
      Object.assign(state, { ch: "all", company: best.c.slug, limit: PAGE });
      syncControls(); render();
      $("#board").scrollIntoView({ behavior: "smooth" });
    });
    new ResizeObserver(resize).observe(canvas);
    resize();
    requestAnimationFrame(draw);
  }

  // ---------------------------------------------------------- controls
  function counted(key) {
    const m = new Map();
    for (const j of JOBS) for (const v of [].concat(j[key])) if (v) m.set(v, (m.get(v) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }
  function buildControls() {
    const stages = counted("stage").sort((a, b) => STAGE_ORDER.indexOf(a[0]) - STAGE_ORDER.indexOf(b[0]));
    $("#fStage").insertAdjacentHTML("beforeend", stages.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} · ${n}</option>`).join(""));
    $("#fTrack").insertAdjacentHTML("beforeend", counted("tracks").map(([v, n]) => `<option value="${esc(v)}">${esc(v)} · ${n}</option>`).join(""));
    $("#fCity").insertAdjacentHTML("beforeend", counted("cities").slice(0, 14).map(([v, n]) => `<option value="${esc(v)}">${esc(v)} · ${n}</option>`).join(""));
    $("#fCompany").insertAdjacentHTML("beforeend", META.companies.filter((c) => c.count).map((c) => `<option value="${esc(c.slug)}">${esc(c.name)} · ${c.count}</option>`).join(""));

    const q = $("#q");
    let deb;
    q.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(() => { state.q = q.value.trim(); state.limit = PAGE; render(); }, 120); });
    for (const [id, key] of [["#fStage", "stage"], ["#fTrack", "track"], ["#fCity", "city"], ["#fCompany", "company"], ["#fSort", "sort"]]) {
      $(id).addEventListener("change", (e) => { state[key] = e.target.value; state.limit = PAGE; render(); });
    }
    $("#fIntern").addEventListener("click", () => { state.intern = !state.intern; state.limit = PAGE; render(); });
    $("#fNew").addEventListener("click", () => { state.fresh = !state.fresh; state.limit = PAGE; render(); });
    $("#clearBtn").addEventListener("click", () => { Object.assign(state, { q: "", stage: "", track: "", city: "", company: "", intern: false, fresh: false, limit: PAGE }); syncControls(); render(); });
    $("#shareBtn").addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href); toast("链接已复制"); } catch (_) { toast(location.href); } });
    $("#moreBtn").addEventListener("click", () => { state.limit += PAGE; render(false); });
    $("#talentJump").addEventListener("click", () => { Object.assign(state, { ch: "talent", limit: PAGE }); syncControls(); render(); $("#board").scrollIntoView({ behavior: "smooth" }); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== q && !/input|select|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
      if (e.key === "Escape" && document.activeElement === q) { q.value = ""; state.q = ""; render(); q.blur(); }
    });
    new ResizeObserver(() => document.documentElement.style.setProperty("--controls-h", `${$("#controls").offsetHeight}px`)).observe($("#controls"));
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && !$("#moreBtn").hidden) { state.limit += PAGE; render(false); } }, { rootMargin: "600px" });
    io.observe($("#moreBtn"));
  }
  function syncControls() {
    $("#q").value = state.q;
    for (const [id, key] of [["#fStage", "stage"], ["#fTrack", "track"], ["#fCity", "city"], ["#fCompany", "company"], ["#fSort", "sort"]]) {
      const el = $(id); el.value = state[key]; el.classList.toggle("on", !!state[key] && key !== "sort");
    }
    $("#fIntern").setAttribute("aria-pressed", state.intern);
    $("#fNew").setAttribute("aria-pressed", state.fresh);
  }

  function tabs(counts) {
    $("#tabs").innerHTML = Object.entries(CH).map(([k, v]) => {
      const n = counts[k];
      return `<button class="tab" role="tab" data-ch="${k}" aria-selected="${state.ch === k}" style="--c:${v.color}"><i></i>${v.label}${n != null ? `<small>${fmt(n)}</small>` : ""}</button>`;
    }).join("");
    $("#tabs").querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => { state.ch = b.dataset.ch; state.limit = PAGE; render(); }));
  }

  // ------------------------------------------------------------ filter
  function matches(j, skipCh) {
    if (!skipCh) {
      if (state.ch === "saved" && !saved.has(j.id)) return false;
      if (!["all", "saved", "overseas"].includes(state.ch) && !j.channels.includes(state.ch)) return false;
    }
    if (state.stage && j.stage !== state.stage) return false;
    if (state.track && !j.tracks.includes(state.track)) return false;
    if (state.city && !j.cities.includes(state.city)) return false;
    if (state.company && j.slug !== state.company) return false;
    if (state.intern && !INTERN.has(j.stage)) return false;
    if (state.fresh && j.first_seen !== TODAY) return false;
    if (state.q) { for (const w of state.q.toLowerCase().split(/\s+/)) if (w && !j._hay.includes(w)) return false; }
    return true;
  }

  function render(rebuildTabs = true) {
    writeHash(); syncControls();
    const base = JOBS.filter((j) => matches(j, true));
    const counts = {
      all: base.length,
      basemodel: base.filter((j) => j.channels.includes("basemodel")).length,
      embodied: base.filter((j) => j.channels.includes("embodied")).length,
      agent: base.filter((j) => j.channels.includes("agent")).length,
      talent: base.filter((j) => j.channels.includes("talent")).length,
      overseas: LINKS.overseas.length,
      saved: base.filter((j) => saved.has(j.id)).length,
    };
    if (rebuildTabs) tabs(counts);
    const active = !!(state.q || state.stage || state.track || state.city || state.company || state.intern || state.fresh);
    $("#clearBtn").hidden = !active;

    if (state.ch === "overseas") {
      $("#resultText").innerHTML = `海外 Lab 官方招聘入口 · <b>${LINKS.overseas.length}</b> 家，欢迎补充`;
      $("#list").innerHTML = `<div class="lab-grid">${LINKS.overseas.map((l) => `<a class="lab" href="${esc(l.url)}" target="_blank" rel="noopener"><b>${esc(l.name)}</b><span>${esc(l.kind)}</span><em>Careers ↗</em></a>`).join("")}</div>`;
      $("#moreBtn").hidden = true;
      return;
    }

    let list = base.filter((j) => matches(j, false));
    if (state.sort === "posted") list = [...list].sort((a, b) => (b.posted > a.posted ? 1 : b.posted < a.posted ? -1 : 0));
    else if (state.sort === "company") list = [...list].sort((a, b) => a.company.localeCompare(b.company, "zh") || (b.posted > a.posted ? 1 : -1));

    const newCount = list.filter((j) => j.first_seen === TODAY).length;
    const internCount = list.filter((j) => INTERN.has(j.stage)).length;
    $("#resultText").innerHTML = `显示 <b>${fmt(Math.min(state.limit, list.length))}</b> / ${fmt(list.length)} 个岗位 · 实习/专项 ${fmt(internCount)} · 今日新增 ${fmt(newCount)}`;

    if (!list.length) {
      $("#list").innerHTML = state.ch === "saved"
        ? `<div class="empty"><b>还没有收藏</b>点岗位右侧的星标，收藏会存在你的浏览器里。</div>`
        : `<div class="empty"><b>没有匹配的岗位</b>换个关键词，或者清空筛选再试试。</div>`;
      $("#moreBtn").hidden = true;
      return;
    }

    const shown = list.slice(0, state.limit);
    let html = "", lastDay = null;
    shown.forEach((j, i) => {
      if (state.sort === "new" && j.first_seen !== lastDay) {
        lastDay = j.first_seen;
        const n = list.filter((x) => x.first_seen === lastDay).length;
        html += `<div class="day"><span>${lastDay === TODAY ? "今日收录" : short(lastDay) + " 收录"}</span><span>${fmt(n)}</span></div>`;
      }
      html += row(j, i);
    });
    $("#list").innerHTML = html;
    $("#moreBtn").hidden = shown.length >= list.length;
  }

  function row(j, i) {
    const c = markColor(j.slug), sc = STAGE_COLOR[j.stage] || "#a0a6ad";
    const isNew = j.first_seen === TODAY && META.totals.new_today < META.totals.jobs;
    const team = COMPANY[j.slug]?.team;
    return `<div class="row" data-url="${esc(j.url)}" style="--c:${c};animation-delay:${Math.min(i, 20) * 18}ms">
      <span class="mark">${esc([...j.company][0])}</span>
      <span class="main">
        <a class="title" href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.title)}${isNew ? '<span class="new">NEW</span>' : ""}</a>
        <span class="sub"><span class="co">${esc(j.company)}</span>${team ? `<span>${esc(team)}</span>` : ""}${j.tracks.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</span>
      </span>
      <span class="city">${esc(j.cities.slice(0, 3).join(" / ") || "—")}</span>
      <span class="stage" style="--sc:${sc}">${esc(j.stage)}</span>
      <span class="date">${short(j.posted)}</span>
      <button class="star ${saved.has(j.id) ? "on" : ""}" data-id="${esc(j.id)}" aria-label="收藏">${saved.has(j.id) ? "★" : "☆"}</button>
      <span class="go" aria-hidden="true">↗</span>
    </div>`;
  }

  function bindList() {
    $("#list").addEventListener("click", (e) => {
      const star = e.target.closest(".star");
      if (star) {
        e.stopPropagation();
        const id = star.dataset.id;
        saved.has(id) ? saved.delete(id) : saved.add(id);
        try { localStorage.setItem("faj:saved", JSON.stringify([...saved])); } catch (_) { /* ignore */ }
        star.classList.toggle("on", saved.has(id)); star.textContent = saved.has(id) ? "★" : "☆";
        toast(saved.has(id) ? "已收藏" : "已取消收藏");
        tabs({ ...Object.fromEntries([...$("#tabs").querySelectorAll(".tab")].map((t) => [t.dataset.ch, Number((t.querySelector("small")?.textContent || "0").replace(/,/g, ""))])), saved: JOBS.filter((j) => saved.has(j.id) && matches(j, true)).length });
        return;
      }
      if (e.target.closest("a")) return;
      const r = e.target.closest(".row");
      if (r) window.open(r.dataset.url, "_blank", "noopener");
    });
  }

  // ------------------------------------------------- talent & sources
  function talent() {
    $("#talentGrid").innerHTML = LINKS.talent.map((p) => `<a class="program" href="${esc(p.url)}" target="_blank" rel="noopener"><span class="co">${esc(p.company)}</span><b>${esc(p.name)}</b><p>${esc(p.note)}</p><span class="arrow">官方入口 ↗</span></a>`).join("");
    $("#talentJump").textContent = `查看 ${fmt(META.channels.talent)} 个专项岗位`;
  }
  function sources() {
    $("#sourceGrid").innerHTML = META.companies.map((c) => `<a class="src" href="${esc(c.home)}" target="_blank" rel="noopener" style="--ok:#c6f432">
      <b><i></i>${esc(c.name)}</b><span class="n">${fmt(c.count)}</span>
      <span>${esc(c.team)}</span><span class="n2">${c.intern ? `实习 ${c.intern}` : ""}</span></a>`).join("");
    const color = { basemodel: "#c6f432", embodied: "#4fd6ea" };
    $("#directList").innerHTML = LINKS.direct.map((d) => `<a href="${esc(d.url)}" target="_blank" rel="noopener" title="${esc(d.note)}" style="--c:${color[d.channel] || "#fff"}"><i></i>${esc(d.name)} ↗</a>`).join("");
  }

  // -------------------------------------------------------------- boot
  load().then(() => {
    readHash();
    heroStats(); ticker(); radar(); buildControls(); bindList(); talent(); sources();
    syncControls(); render();
  }).catch((err) => {
    $("#resultText").textContent = "数据加载失败，请刷新重试";
    console.error(err);
  });
})();
