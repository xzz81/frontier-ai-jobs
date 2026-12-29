(() => {
  "use strict";

  const CHANNELS = [
    ["all", "全部"], ["basemodel", "基模"], ["embodied", "具身"], ["agent", "AI Agent"],
    ["talent", "顶尖人才专项"], ["overseas", "海外 Lab"],
  ];
  const STAGE_ORDER = ["日常实习", "暑期实习", "顶尖人才专项", "校招 / 秋招", "社招"];
  const INTERN = new Set(["日常实习", "暑期实习", "顶尖人才专项"]);
  const PAGE = 60;
  const DEFAULTS = { ch: "all", type: "intern", city: "", track: "", company: "", q: "", fresh: false, saved: false };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const md = (d) => (d ? `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日` : "");
  const STAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L10 14.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" fill="currentColor"/></svg>';

  const state = { ...DEFAULTS, limit: PAGE };
  let JOBS = [], META = null, LINKS = { talent: [], direct: [], overseas: [] }, TODAY = "", COMPANY = {};
  let saved = new Set();
  try { saved = new Set(JSON.parse(localStorage.getItem("faj:saved") || "[]")); } catch (_) { /* private mode */ }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 1800);
  }

  // ------------------------------------------------------------ url state
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const k of ["ch", "type", "city", "track", "company", "q"]) if (p.has(k)) state[k] = p.get(k);
    if (p.get("type") === "all") state.type = "";
    state.fresh = p.get("new") === "1";
    state.saved = p.get("saved") === "1";
    if (!CHANNELS.some(([k]) => k === state.ch)) state.ch = "all";
  }
  function writeHash() {
    const p = new URLSearchParams();
    for (const k of ["ch", "city", "track", "company", "q"]) if (state[k] && state[k] !== DEFAULTS[k]) p.set(k, state[k]);
    if (state.type !== DEFAULTS.type) p.set("type", state.type || "all");
    if (state.fresh) p.set("new", "1");
    if (state.saved) p.set("saved", "1");
    const s = p.toString();
    history.replaceState(null, "", s ? `#${s}` : location.pathname + location.search);
  }

  // ----------------------------------------------------------------- data
  async function load() {
    const get = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
    const [j, m, l] = await Promise.all(["data/jobs.json", "data/meta.json", "data/links.json"].map(get));
    JOBS = j.jobs; META = m; LINKS = { talent: [], direct: [], overseas: [], ...l };
    TODAY = (m.generated_at || "").slice(0, 10);
    for (const c of m.companies) COMPANY[c.slug] = c;
    for (const job of JOBS) {
      job._hay = `${job.title} ${job.company} ${COMPANY[job.slug]?.team || ""} ${job.tracks.join(" ")} ${job.cities.join(" ")} ${job.stage}`.toLowerCase();
    }
  }

  function counted(list, key) {
    const m = new Map();
    for (const j of list) for (const v of [].concat(j[key])) if (v) m.set(v, (m.get(v) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }

  // ----------------------------------------------------------------- intro
  function intro() {
    const t = META.totals;
    $("#lede").innerHTML = `汇总 <b>${t.companies}</b> 家公司官网的 <b>${fmt(t.jobs)}</b> 个在招岗位，今天新增 <b>${fmt(t.new_today)}</b> 个。每天早上 9 点更新，点岗位直接去官网投递。`;
    const upd = META.generated_at.slice(0, 16).replace("T", " ");
    $("#updated").textContent = ` 数据更新于 ${upd}（北京时间）。`;
  }

  // -------------------------------------------------------------- controls
  function option(v, label, sel) { return `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`; }

  function label(sel, out) { $(out).textContent = sel.options[sel.selectedIndex]?.text || ""; }
  const PICKS = [["#fCh", "#tCh"], ["#fType", "#tType"], ["#fCity", "#tCity"]];

  function buildControls() {
    $("#fCh").innerHTML = CHANNELS.map(([k, v]) => option(k, k === "all" ? "任意" : v)).join("");
    const stages = counted(JOBS, "stage").map(([v]) => v).sort((a, b) => STAGE_ORDER.indexOf(a) - STAGE_ORDER.indexOf(b));
    $("#fType").innerHTML = option("intern", "实习和专项") + option("", "所有岗位") + stages.map((s) => option(s, `${s}岗位`)).join("");
    $("#fCity").innerHTML = option("", "不限") + counted(JOBS, "cities").slice(0, 16).map(([v]) => option(v, v)).join("");
    $("#fTrack").innerHTML = option("", "不限") + counted(JOBS, "tracks").map(([v, n]) => option(v, `${v}（${n}）`)).join("");
    $("#fCompany").innerHTML = option("", "不限") + META.companies.filter((c) => c.count).map((c) => option(c.slug, `${c.name}（${c.count}）`)).join("");

    for (const [id, key] of [["#fCh", "ch"], ["#fType", "type"], ["#fCity", "city"], ["#fTrack", "track"], ["#fCompany", "company"]]) {
      $(id).addEventListener("change", (e) => { state[key] = e.target.value; state.limit = PAGE; render(); });
    }
    const q = $("#q");
    let deb;
    q.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(() => { state.q = q.value.trim(); state.limit = PAGE; render(); }, 120); });
    $("#fNew").addEventListener("click", () => { state.fresh = !state.fresh; state.limit = PAGE; render(); });
    $("#fSaved").addEventListener("click", () => { state.saved = !state.saved; state.limit = PAGE; render(); });
    $("#clearBtn").addEventListener("click", () => { Object.assign(state, DEFAULTS, { limit: PAGE }); render(); });
    $("#shareBtn").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(location.href); toast("链接已复制，发给同学就能看到同样的筛选"); } catch (_) { toast(location.href); }
    });
    $("#moreBtn").addEventListener("click", () => { state.limit += PAGE; render(); });
    $("#talentJump").addEventListener("click", () => {
      Object.assign(state, DEFAULTS, { ch: "talent", limit: PAGE }); render();
      $("#board").scrollIntoView({ behavior: "smooth" });
    });
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName || "";
      if (e.key === "/" && !/input|select|textarea/i.test(tag)) { e.preventDefault(); q.focus(); }
      if (e.key === "Escape" && document.activeElement === q) { q.value = ""; state.q = ""; render(); q.blur(); }
    });
    const top = $(".top");
    addEventListener("scroll", () => top.classList.toggle("scrolled", scrollY > 4), { passive: true });
  }

  function syncControls() {
    $("#q").value !== state.q && ($("#q").value = state.q);
    for (const [id, key] of [["#fCh", "ch"], ["#fType", "type"], ["#fCity", "city"], ["#fTrack", "track"], ["#fCompany", "company"]]) {
      const el = $(id);
      el.value = state[key];
      if (el.value !== state[key]) { state[key] = DEFAULTS[key]; el.value = state[key]; }
    }
    PICKS.forEach(([s, t]) => label($(s), t));
    $("#fTrack").parentElement.classList.toggle("on", !!state.track);
    $("#fCompany").parentElement.classList.toggle("on", !!state.company);
    $("#fNew").setAttribute("aria-pressed", state.fresh);
    $("#fSaved").setAttribute("aria-pressed", state.saved);
    $("#savedN").textContent = saved.size;
  }

  // ---------------------------------------------------------------- filter
  function matches(j) {
    if (state.saved && !saved.has(j.id)) return false;
    if (!["all", "overseas"].includes(state.ch) && !j.channels.includes(state.ch)) return false;
    if (state.type === "intern" ? !INTERN.has(j.stage) : state.type && j.stage !== state.type) return false;
    if (state.city && !j.cities.includes(state.city)) return false;
    if (state.track && !j.tracks.includes(state.track)) return false;
    if (state.company && j.slug !== state.company) return false;
    if (state.fresh && j.first_seen !== TODAY) return false;
    if (state.q) for (const w of state.q.toLowerCase().split(/\s+/)) if (w && !j._hay.includes(w)) return false;
    return true;
  }

  function render() {
    writeHash(); syncControls();
    const dirty = Object.keys(DEFAULTS).some((k) => state[k] !== DEFAULTS[k]);
    $("#clearBtn").hidden = !dirty;

    if (state.ch === "overseas") {
      $("#count").innerHTML = `<b>${LINKS.overseas.length}</b> 家海外 Lab`;
      $("#list").innerHTML = `<p class="day">海外 Lab 的官方招聘入口<span>岗位要去官网看</span></p><ul class="labs labs-inline">${labItems()}</ul>`;
      $("#moreBtn").hidden = true;
      return;
    }

    const list = JOBS.filter(matches);
    const fresh = list.filter((j) => j.first_seen === TODAY).length;
    $("#count").innerHTML = `找到 <b>${fmt(list.length)}</b> 个岗位${fresh && !state.fresh ? `，今天新增 ${fmt(fresh)} 个` : ""}`;

    if (!list.length) {
      $("#list").innerHTML = state.saved
        ? `<div class="empty"><b>还没有收藏</b>点岗位右边的星星就能收藏，收藏只存在你的浏览器里。</div>`
        : `<div class="empty"><b>没有符合条件的岗位</b>换个关键词，或者<button type="button" class="link" data-clear>清空筛选</button>再看看。</div>`;
      $("#list [data-clear]")?.addEventListener("click", () => { Object.assign(state, DEFAULTS, { limit: PAGE }); render(); });
      $("#moreBtn").hidden = true;
      return;
    }

    const shown = list.slice(0, state.limit);
    const todayN = list.filter((j) => j.first_seen === TODAY).length;
    let html = "", group = null;
    for (const j of shown) {
      const g = j.first_seen === TODAY ? "today" : "earlier";
      if (g !== group) {
        group = g;
        html += g === "today"
          ? `<p class="day">今天新增<span>${fmt(todayN)} 个</span></p>`
          : `<p class="day">之前收录<span>${fmt(list.length - todayN)} 个</span></p>`;
      }
      html += row(j);
    }
    $("#list").innerHTML = html;
    const left = list.length - shown.length;
    $("#moreBtn").hidden = left <= 0;
    $("#moreBtn").textContent = `再显示 ${Math.min(PAGE, left)} 个（还有 ${fmt(left)} 个）`;
  }

  function row(j) {
    const team = COMPANY[j.slug]?.team;
    const cls = j.stage === "顶尖人才专项" ? "talent" : INTERN.has(j.stage) ? "intern" : "";
    const on = saved.has(j.id);
    return `<div class="row" data-url="${esc(j.url)}">
      <div class="main">
        <a class="title" href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.title)}</a>
        <div class="sub"><span class="co">${esc(j.company)}</span>${team ? `<span>${esc(team)}</span>` : ""}${j.tracks.length ? `<span class="tr">${esc(j.tracks.join("、"))}</span>` : ""}</div>
      </div>
      <div class="meta">
        <span class="city">${esc(j.cities.slice(0, 3).join("、") || "城市未注明")}</span>
        <span class="stage ${cls}">${esc(j.stage)}</span>
        <span class="date">${j.posted ? md(j.posted) : ""}</span>
      </div>
      <button type="button" class="star${on ? " on" : ""}" data-id="${esc(j.id)}" aria-pressed="${on}" aria-label="${on ? "取消收藏" : "收藏"}">${STAR}</button>
      <a class="apply" href="${esc(j.url)}" target="_blank" rel="noopener">投递</a>
    </div>`;
  }

  function bindList() {
    $("#list").addEventListener("click", (e) => {
      const star = e.target.closest(".star");
      if (star) {
        const id = star.dataset.id;
        saved.has(id) ? saved.delete(id) : saved.add(id);
        try { localStorage.setItem("faj:saved", JSON.stringify([...saved])); } catch (_) { /* ignore */ }
        const on = saved.has(id);
        star.classList.toggle("on", on);
        star.setAttribute("aria-pressed", on);
        star.setAttribute("aria-label", on ? "取消收藏" : "收藏");
        $("#savedN").textContent = saved.size;
        toast(on ? "已收藏，点上方「我的收藏」查看" : "已取消收藏");
        return;
      }
      if (e.target.closest("a, button")) return;
      const r = e.target.closest(".row");
      if (r && !getSelection().toString()) window.open(r.dataset.url, "_blank", "noopener");
    });
  }

  // ---------------------------------------------------------------- extras
  function labItems() {
    return LINKS.overseas.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener"><b>${esc(l.name)}</b><span>${esc(l.kind)}</span></a></li>`).join("");
  }
  function extras() {
    $("#programList").innerHTML = LINKS.talent.map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">
      <span class="co">${esc(p.company)}</span><b>${esc(p.name)}</b><span class="note">${esc(p.note)}</span></a></li>`).join("");
    $("#talentJump").textContent = `看 ${fmt(META.channels.talent)} 个专项岗位`;
    $("#labList").innerHTML = labItems();
    $("#companyList").innerHTML = META.companies.filter((c) => c.count).map((c) =>
      `<li><button type="button" data-slug="${esc(c.slug)}"><span class="nm">${esc(c.name)}</span><span class="n">${fmt(c.count)}</span></button></li>`).join("");
    $("#companyList").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-slug]");
      if (!b) return;
      Object.assign(state, DEFAULTS, { company: b.dataset.slug, type: "", limit: PAGE }); render();
      $("#board").scrollIntoView({ behavior: "smooth" });
    });
    $("#directList").innerHTML = LINKS.direct.map((d) => `<li><a href="${esc(d.url)}" target="_blank" rel="noopener" title="${esc(d.note || "")}">${esc(d.name)}</a></li>`).join("");
  }

  // ------------------------------------------------------------------ boot
  load().then(() => {
    readHash();
    intro(); buildControls(); bindList(); extras();
    render();
  }).catch((err) => {
    $("#list").innerHTML = `<div class="empty"><b>数据加载失败</b>请刷新页面重试。</div>`;
    console.error(err);
  });
})();
