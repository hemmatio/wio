/* global Chart */

const PILL_MAP = {
  healthy: "ok",
  degraded: "warn",
  down: "bad",
  unknown: "neu",
};
const LOG_TYPES = ["api", "ws", "ai", "err"];
const LOG_FILTER_LABELS = {
  api: "HTTP",
  ws: "WebSocket",
  ai: "AI",
  err: "Error",
};
const STATUS_COLOR = {
  ok: "rgba(39, 184, 122, 0.8)",
  redirect: "rgba(79, 143, 207, 0.8)",
  warn: "rgba(232, 151, 58, 0.8)",
  bad: "rgba(248, 113, 113, 0.8)",
};
const STATUS_FILTERS = {
  "2xx": (code) => code >= 200 && code < 300,
  "4xx": (code) => code >= 400 && code < 500,
  "5xx": (code) => code >= 500,
};
const DURATION_FILTERS = {
  "0-100": (dur) => dur < 100,
  "100-500": (dur) => dur >= 100 && dur < 500,
  "500-1000": (dur) => dur >= 500 && dur < 1000,
  "1000+": (dur) => dur >= 1000,
};
const NO_PROJECTS_HTML =
  '<div class="empty create"><div style="max-width:320px;margin:0 auto;text-align:center">' +
  '<h3 style="font:500 18px var(--sans);color:var(--text);margin:0 0 8px">No projects yet</h3>' +
  '<p style="font:15px var(--sans);color:var(--muted2);line-height:1.5;margin:0 0 16px">Create your first site with the Wio CLI. In your project directory, run:</p>' +
  '<div style="display:flex;flex-direction:column;gap:6px;text-align:left;background:var(--surf2);border:1px solid var(--border);border-radius:6px;padding:12px 16px;margin-bottom:16px"><code style="font:13px var(--mono);color:var(--text)">wio init &lt;name&gt;</code><code style="font:13px var(--mono);color:var(--text)">wio push</code></div>' +
  '<a href="https://wio.onl/docs" target="_blank" rel="noopener noreferrer">View docs -&gt;</a>' +
  "</div></div>";

const byId = (id) => document.getElementById(id);
const on = (id, event, handler) => byId(id)?.addEventListener(event, handler);

function toggleDisplay(id, isVisible, visibleDisplay = "block") {
  const node = byId(id);
  if (node) node.style.display = isVisible ? visibleDisplay : "none";
}

function updateSortHeaders(tableSelector, sortState) {
  const row = document.querySelector(`${tableSelector} thead tr`);
  if (!row) return;
  row.querySelectorAll("th.sortable").forEach((th) => {
    const key = th.dataset.sort;
    const isActive = sortState.col === key;
    th.dataset.order = isActive ? sortState.order : "asc";
    th.classList.toggle("sort-asc", isActive && sortState.order === "asc");
    th.classList.toggle("sort-desc", isActive && sortState.order === "desc");
  });
}

function toggleAccountDropdown(open) {
  const shouldOpen =
    typeof open === "boolean"
      ? open
      : !byId("accountDropdown")?.classList.contains("open");
  byId("accountDropdown")?.classList.toggle("open", shouldOpen);
  byId("accountTrigger")?.classList.toggle("open", shouldOpen);
}
let overviewActivityChart;
let overviewProblemsChart;
let overviewRoutesChart;
let trafficVolumeChart;
let trafficStatusCodesChart;
let allPathsData = [];
let allPathsSort = { col: "hits", order: "desc" };
let logsSort = { col: "time", order: "desc" };
let projectStatuses = {};
let currentSiteId = "overview";
let currentPage = "projects";
let eventsCurrentPage = 1;
let logEvents = [];
let selectedLogIndex = -1;
let filterState = { api: true, ws: true, ai: true, err: true };
let sitesData = [];
let selectedSite = null;

function parseContent(row) {
  const c = row?.content;
  if (!c) return {};
  if (typeof c === "object") return c;
  try {
    return JSON.parse(c);
  } catch {
    return {};
  }
}

function getFilterDropdownValues(name) {
  const panel = byId(`${name}Panel`);
  return panel
    ? [...panel.querySelectorAll("input:checked")].map((cb) => cb.dataset.value)
    : [];
}

function setFilterDropdownValues(name, values) {
  const panel = byId(`${name}Panel`);
  if (!panel) return;
  panel.querySelectorAll("input").forEach((cb) => {
    cb.checked = values.includes(cb.dataset.value);
  });
  updateFilterDropdownLabel(name);
}

function getFilterDropdownLabels(name) {
  const panel = byId(`${name}Panel`);
  return panel
    ? [...panel.querySelectorAll("input:checked")].map(
        (cb) => cb.dataset.label || cb.dataset.value,
      )
    : [];
}

function updateFilterDropdownLabel(name, defaultLabel) {
  const labelEl = byId(`${name}Trigger`)?.querySelector(
    ".filter-dropdown-label",
  );
  if (!labelEl) return;
  const labels = getFilterDropdownLabels(name);
  labelEl.textContent =
    labels.length === 0
      ? defaultLabel || "Type"
      : labels.length === 1
        ? labels[0]
        : `${labels[0]} +${labels.length - 1}`;
}

function initFilterDropdown(name, onChange, defaultLabel) {
  const dropdown = byId(`${name}Dropdown`);
  const trigger = byId(`${name}Trigger`);
  const panel = byId(`${name}Panel`);
  if (!dropdown || !trigger || !panel) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    document
      .querySelectorAll(".filter-dropdown.open")
      .forEach((d) => d !== dropdown && d.classList.remove("open"));
    dropdown.classList.toggle("open");
  });
  panel.querySelectorAll("input").forEach((cb) => {
    cb.addEventListener("change", () => {
      updateFilterDropdownLabel(name, defaultLabel);
      onChange(getFilterDropdownValues(name));
    });
  });
  panel.addEventListener("click", (e) => e.stopPropagation());
}

function initFilterDropdowns(configs) {
  configs.forEach(({ name, onChange, defaultLabel }) =>
    initFilterDropdown(name, onChange, defaultLabel),
  );
}

document.addEventListener("click", () => {
  document
    .querySelectorAll(".filter-dropdown.open")
    .forEach((d) => d.classList.remove("open"));
});

function updateLogsFilterActiveState() {
  const typeEl = byId("logsFilterTypeDropdown");
  const timeEl = byId("logsFilterTime");
  const timeWrap = byId("logsFilterTimeWrap");
  const statusEl = byId("logsFilterStatusDropdown");
  const durationEl = byId("logsFilterDurationDropdown");
  typeEl?.classList.toggle(
    "active",
    getFilterDropdownValues("logsFilterType").length > 0,
  );
  timeWrap?.classList.toggle("active", timeEl?.value !== "any");
  statusEl?.classList.toggle(
    "active",
    getFilterDropdownValues("logsFilterStatus").length > 0,
  );
  durationEl?.classList.toggle(
    "active",
    getFilterDropdownValues("logsFilterDuration").length > 0,
  );
}

function getData() {
  return window.__DASHBOARD_DATA__ || { sites: [], user: null };
}

function initSites() {
  const data = getData();
  sitesData = (data.sites || []).map((s) => ({
    val: String(s.id),
    label: `${s.name}.wio.onl`,
    name: s.name,
    id: s.id,
    url: `https://${s.name}.wio.onl`,
    created_at: s.created_at,
  }));
  selectedSite = sitesData[0] || null;
  currentSiteId = selectedSite?.val ?? "";
}

function renderComboOpts(query) {
  const q = (query || "").toLowerCase();
  const filtered = q
    ? sitesData.filter((s) => s.label.toLowerCase().includes(q))
    : sitesData;
  const optsEl = byId("comboOpts");
  if (!optsEl) return;
  optsEl.innerHTML = filtered
    .map((s) => {
      const sel = s.val === selectedSite?.val ? " sel" : "";
      return (
        `<div class="dropdown-item combo-opt${sel}" data-val="${escapeHTML(s.val)}">` +
        `<span>${escapeHTML(s.label)}</span></div>`
      );
    })
    .join("");
  optsEl.querySelectorAll(".combo-opt").forEach((el) => {
    el.addEventListener("click", () => selectSite(el.dataset.val));
  });
}

function toggleCombo() {
  const dd = byId("comboDropdown");
  const caret = byId("comboCaret");
  const isOpen = dd.classList.toggle("open");
  caret?.classList.toggle("open", isOpen);
  if (isOpen) {
    renderComboOpts("");
    setTimeout(() => byId("comboSearchVis")?.focus(), 40);
  }
}

function closeCombo() {
  byId("comboDropdown")?.classList.remove("open");
  byId("comboCaret")?.classList.remove("open");
  const s = byId("comboSearchVis");
  if (s) s.value = "";
}

function selectSite(val) {
  const s = sitesData.find((x) => x.val === val) || sitesData[0];
  selectedSite = s;
  currentSiteId = s.val;
  byId("comboLabel").textContent = s.label;
  closeCombo();
  eventsCurrentPage = 1;
  fetchViewData();
}

document.addEventListener("click", (e) => {
  const wrap = byId("comboWrap");
  const accountWrap = byId("accountWrap");
  if (wrap && !wrap.contains(e.target)) closeCombo();
  if (accountWrap && !accountWrap.contains(e.target))
    toggleAccountDropdown(false);
});

function formatRelativeTime(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  const sec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 2592000) return `${Math.floor(sec / 86400)}d ago`;
  if (sec < 31536000) return `${Math.floor(sec / 2592000)}mo ago`;
  return `${Math.floor(sec / 31536000)}y ago`;
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function go(el) {
  const page = el?.dataset?.page || el;
  if (currentPage === page) return;
  currentPage = page;
  document
    .querySelector(".shell")
    ?.classList.toggle("projects-only", page === "projects");
  document
    .querySelectorAll(".nav-item")
    .forEach((n) => n.classList.remove("on"));
  document.querySelector(`[data-page="${page}"]`)?.classList.add("on");
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("on"));
  const logsPage = byId("p-logs");
  if (page === "logs") {
    logsPage?.classList.add("on");
    fetchEventsData();
    renderLogs();
    updateLogsFilterActiveState();
  } else {
    logsPage?.classList.remove("on");
    const pEl = byId(`p-${page}`);
    if (pEl) pEl.classList.add("on");
    byId("content").scrollTop = 0;
    if (page === "overview") fetchOverviewData();
    if (page === "traffic") fetchTrafficData();
    if (page === "projects") {
      fetchProjectStatuses();
      renderProjects();
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initSites();
  renderComboOpts("");
  byId("comboLabel").textContent = selectedSite?.label || "—";
  on("breadcrumbProjects", "click", (e) => {
    e.preventDefault();
    go("projects");
  });
  on("comboTrigger", "click", toggleCombo);
  on("comboSearchVis", "input", (e) => renderComboOpts(e.target.value));
  on("comboSearchVis", "keydown", (e) => {
    if (e.key === "Escape") closeCombo();
  });
  on("accountTrigger", "click", (e) => {
    e.stopPropagation();
    toggleAccountDropdown();
  });
  on("accountTrigger", "keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleAccountDropdown();
    }
  });
  document.addEventListener("keydown", (e) => {
    const accountDropdown = byId("accountDropdown");
    if (e.key === "Escape" && accountDropdown?.classList.contains("open")) {
      toggleAccountDropdown(false);
    }
  });
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.addEventListener("click", (e) => go(e.currentTarget));
  });
  document.querySelectorAll(".overview-chart-link").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const page = link.dataset.page;
      const filterStatus = link.dataset.filterStatus;
      const filterType = link.dataset.filterType;
      if (page === "logs") {
        if (filterStatus) {
          const statusValues = filterStatus
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          setFilterDropdownValues("logsFilterStatus", statusValues);
        }
        if (filterType) {
          filterState.api = filterType === "api";
          filterState.ws = filterType === "ws";
          filterState.ai = filterType === "ai";
          filterState.err = filterType === "err";
          setFilterDropdownValues("logsFilterType", [filterType]);
        }
        eventsCurrentPage = 1;
        if (filterStatus || filterType) fetchEventsData();
      }
      go(page);
    });
  });
  function initSortable(selector, sortState, onSort) {
    document.querySelectorAll(selector).forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.sort;
        const isActive = sortState.col === col;
        sortState.order =
          isActive && sortState.order === "asc" ? "desc" : "asc";
        sortState.col = col;
        onSort();
      });
    });
  }
  initSortable(".tbl-all-paths th.sortable", allPathsSort, renderAllPaths);
  initSortable(".log-tbl th.sortable", logsSort, renderLogs);
  try {
    initCharts();
  } catch (err) {
    console.error("Failed to initialize charts", err);
  }
  renderProjects();
  on("copyTokenBtn", "click", async (e) => {
    e.preventDefault();
    const token = window.__DASHBOARD_DATA__?.user?.tag;
    if (!token) return;
    const btn = e.currentTarget,
      origHTML = btn.innerHTML;
    const copiedHTML =
      '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M13 4L6 11 3 8"/></svg> Copied';
    const done = () => {
      btn.classList.remove("copied");
      btn.innerHTML = origHTML;
    };
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = token;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    btn.classList.add("copied");
    btn.innerHTML = copiedHTML;
    setTimeout(done, 1500);
  });
  on("logoutBtn", "click", (e) => {
    e.preventDefault();
    document.cookie =
      "wio-session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    window.location.href = "/login";
  });
  on("logsSearch", "input", () => renderLogs());
  const onTypeChange = (vals) => {
    LOG_TYPES.forEach((k) => {
      filterState[k] = vals.length === 0 || vals.includes(k);
    });
    eventsCurrentPage = 1;
    fetchEventsData();
    renderLogs();
    updateLogsFilterActiveState();
  };
  const onStatusChange = () => {
    eventsCurrentPage = 1;
    fetchEventsData();
    renderLogs();
    updateLogsFilterActiveState();
  };
  const onDurationChange = () => {
    renderLogs();
    updateLogsFilterActiveState();
  };
  initFilterDropdowns([
    { name: "logsFilterType", onChange: onTypeChange, defaultLabel: "Type" },
    {
      name: "logsFilterStatus",
      onChange: onStatusChange,
      defaultLabel: "Status",
    },
    {
      name: "logsFilterDuration",
      onChange: onDurationChange,
      defaultLabel: "Duration",
    },
  ]);
  on(
    "trafficTimeRange",
    "change",
    () => currentPage === "traffic" && fetchTrafficData(),
  );
  on("logsFilterTime", "change", onStatusChange);
  on("detailClose", "click", closeDetail);
  on("detailPrev", "click", () => navDetail(-1));
  on("detailNext", "click", () => navDetail(1));
  on("projSearch", "input", () => renderProjects());
  on("projSort", "change", () => renderProjects());
  on("loadMoreLogsBtn", "click", () => {
    eventsCurrentPage++;
    fetchEventsData(true);
  });
});

function fetchViewData() {
  if (currentPage === "overview") fetchOverviewData();
  else if (currentPage === "traffic") fetchTrafficData();
  else if (currentPage === "logs") fetchEventsData();
}

async function fetchOverviewData() {
  try {
    const url = currentSiteId
      ? `/api/metrics/${currentSiteId}`
      : "/api/metrics/overview";
    const res = await fetch(url);
    const data = await res.json();
    updateOverview(data);
  } catch (e) {
    console.error("Failed to fetch overview data", e);
  }
}

async function fetchProjectStatuses() {
  try {
    const res = await fetch("/api/metrics/summary");
    const data = await res.json();
    projectStatuses = data.perSite || {};
    renderProjects();
  } catch (e) {
    console.error("Failed to fetch project statuses", e);
  }
}

async function fetchTrafficData() {
  try {
    const siteId =
      currentSiteId === "overview" || !currentSiteId
        ? selectedSite?.val || sitesData[0]?.val
        : currentSiteId;
    if (!siteId) {
      updateTraffic({ trafficVolume: [], allPaths: [] });
      return;
    }
    const since = byId("trafficTimeRange")?.value || "24h";
    const res = await fetch(`/api/metrics/traffic/${siteId}?since=${since}`);
    const data = await res.json();
    updateTraffic(data, since);
  } catch (e) {
    console.error("Failed to fetch traffic data", e);
  }
}

async function fetchEventsData(append = false) {
  try {
    const statusFilters = getFilterDropdownValues("logsFilterStatus");
    const needsErr = statusFilters.some((s) => ["4xx", "5xx"].includes(s));
    let types = LOG_TYPES.filter((t) => filterState[t]);
    if (needsErr && !types.includes("err")) types = [...types, "err"];
    const typeParam =
      types.length === LOG_TYPES.length ? "all" : types.join(",");
    const since = byId("logsFilterTime")?.value || "any";
    const res = await fetch(
      `/api/metrics/events/${currentSiteId}?page=${eventsCurrentPage}&type=${typeParam}&since=${since}`,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const events = data.events || [];
    if (append) logEvents = logEvents.concat(events);
    else logEvents = events;
    updateEventsTable(events, append);
    const loadWrap = byId("loadMoreLogsWrap");
    if (loadWrap)
      loadWrap.style.display = events.length >= 50 ? "block" : "none";
  } catch (e) {
    console.error("Failed to fetch events", e);
    const tbody = byId("logsBody");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="5" class="log-empty">Error loading events. ${escapeHTML(e.message)}</td></tr>`;
    }
  }
}

function buildTimeSlots(since) {
  const now = new Date();
  const is24h = since === "24h";
  const n = is24h ? 24 : since === "7d" ? 7 : since === "30d" ? 30 : 90;
  const slots = [];
  for (let i = is24h ? 23 : n - 1; i >= 0; i--) {
    const t = new Date(now);
    if (is24h) {
      t.setHours(t.getHours() - i);
      t.setMinutes(0, 0, 0);
      t.setSeconds(0, 0);
    } else {
      t.setDate(t.getDate() - i);
      t.setHours(0, 0, 0, 0);
    }
    slots.push(t);
  }
  const labels = is24h
    ? slots.map((h) => h.toLocaleTimeString([], { hour: "2-digit" }))
    : slots.map((d) =>
        d.toLocaleDateString([], { month: "short", day: "numeric" }),
      );
  const toKey = (d) => {
    const x = new Date(d);
    if (is24h) {
      x.setMinutes(0, 0, 0);
      x.setSeconds(0, 0);
    } else {
      x.setHours(0, 0, 0, 0);
    }
    return x.getTime();
  };
  return { slots, labels, toKey };
}

function formatNumber(num) {
  if (num === undefined || num === null) return "0";
  if (num >= 1000000) return (num / 1000000).toFixed(2) + "M";
  if (num >= 1000) return (num / 1000).toFixed(1) + "k";
  return String(num);
}

function updateDeployCard() {
  const card = byId("deployCard");
  const titleEl = byId("deployCardTitle");
  const visitBtn = byId("deployVisitBtn");
  const urlEl = byId("deployUrl");
  const statusEl = byId("deployStatus");
  if (!card || !visitBtn || !urlEl) return;

  const site = selectedSite;
  if (!site?.url || !site?.id) {
    card.style.display = "none";
    return;
  }
  card.style.display = "block";
  if (titleEl) titleEl.textContent = site.name || site.label || "?";
  visitBtn.href = site.url;
  urlEl.href = site.url;
  urlEl.textContent = site.url;
  if (statusEl)
    statusEl.textContent = "Created " + formatRelativeTime(site.created_at);
}

function updateDeploySystemStatus(data) {
  const el = byId("deploySystemStatus");
  if (!el) return;

  const totalRequests = Number(data.totalRequests) || 0;
  const errorCount = Number(data.errorCount) || 0;
  const avgResponse = Number(data.avgResponseTime) || 0;
  const errorRate = totalRequests > 0 ? errorCount / totalRequests : 0;

  let status = "unknown";
  let label = "Unknown";
  if (totalRequests === 0) {
    status = "healthy";
    label = "Healthy";
  } else if (errorRate > 0.1 || avgResponse > 1000) {
    status = "down";
    label = "Down";
  } else if (errorRate > 0.05 || avgResponse > 500) {
    status = "degraded";
    label = "Degraded";
  } else {
    status = "healthy";
    label = "Healthy";
  }
  el.className = "pill pill--" + (PILL_MAP[status] || "neu");
  el.textContent = label;
  el.setAttribute("aria-label", `System status: ${label}`);
}

function updateOverview(data) {
  updateDeployCard();
  updateDeploySystemStatus(data);
  const trafficEl = byId("stat-traffic");
  const trafficTrendEl = byId("stat-traffic-trend");
  const errorsEl = byId("stat-errors");
  const errorsTrendEl = byId("stat-errors-trend");
  const respEl = byId("stat-response");
  const respTrendEl = byId("stat-response-trend");
  if (trafficEl) trafficEl.textContent = formatNumber(data.totalRequests);
  if (errorsEl) errorsEl.textContent = formatNumber(data.errorCount);
  if (respEl) respEl.textContent = (data.avgResponseTime || 0) + "ms";
  const respIndicator = byId("stat-response-indicator");
  if (respIndicator) {
    const ms = Number(data.avgResponseTime) || 0;
    respIndicator.className = "stat-indicator";
    if (ms === 0) {
      respIndicator.textContent = "";
      respIndicator.setAttribute("aria-hidden", "true");
    } else {
      const status = ms < 200 ? "good" : ms < 500 ? "fair" : "bad";
      const label = ms < 200 ? "Fast" : ms < 500 ? "Fair" : "Slow";
      respIndicator.classList.add(status);
      respIndicator.textContent = label;
      respIndicator.setAttribute("aria-hidden", "false");
    }
  }
  const setTrend = (el, t, invert) => {
    if (!el) return;
    const hasTrend = t && t !== "0%" && t !== "0.0%";
    if (!hasTrend) {
      el.textContent = "";
      el.className = "stat-trend";
      el.style.display = "none";
      return;
    }
    el.textContent = t;
    const dir = invert
      ? t?.startsWith("-")
        ? "up"
        : t?.startsWith("+")
          ? "dn"
          : "neu"
      : t?.startsWith("+")
        ? "up"
        : t?.startsWith("-")
          ? "dn"
          : "neu";
    el.className = "stat-trend " + dir;
    el.style.display = "";
  };
  setTrend(trafficTrendEl, data.totalRequestsTrend, false);
  setTrend(errorsTrendEl, data.errorCountTrend, true);
  setTrend(respTrendEl, data.avgResponseTimeTrend, true);
  const { slots, labels, toKey } = buildTimeSlots("24h");
  if (overviewActivityChart) {
    const pvMap = new Map(
      (data.pageViews || []).map((r) => [toKey(r.hour), Number(r.count) || 0]),
    );
    overviewActivityChart.data.labels = labels;
    overviewActivityChart.data.datasets[0].data = slots.map(
      (h) => pvMap.get(toKey(h)) ?? 0,
    );
    overviewActivityChart.update();
  }
  if (overviewProblemsChart) {
    const errMap = new Map(
      (data.errorsOverTime || []).map((r) => [
        toKey(r.hour),
        Number(r.count) || 0,
      ]),
    );
    overviewProblemsChart.data.labels = labels;
    overviewProblemsChart.data.datasets[0].data = slots.map(
      (h) => errMap.get(toKey(h)) ?? 0,
    );
    overviewProblemsChart.update();
  }
  if (overviewRoutesChart) {
    const paths = (data.topPaths || []).slice(0, 10);
    const hasData = paths.length > 0;
    toggleDisplay("overviewRoutesChartWrap", hasData, "");
    toggleDisplay("overviewRoutesEmpty", !hasData, "flex");
    overviewRoutesChart.data.labels = paths.map((p) => {
      const path = p.path || "/";
      return path.slice(0, 35) + (path.length > 35 ? "…" : "");
    });
    overviewRoutesChart.data.datasets[0].data = paths.map(
      (p) => Number(p.total_hits) || 0,
    );
    overviewRoutesChart.update();
  }
}

function getEventType(row) {
  const content = parseContent(row);
  if (row.msg === "incoming request" || row.msg === "request completed")
    return "http";
  if (content?.event === "ai_prompt") return "ai";
  if (content?.event?.startsWith("ws_")) return "ws";
  if (
    content?.error ||
    (content?.res?.statusCode && Number(content.res.statusCode) >= 400)
  ) {
    return "err";
  }
  return "http";
}

function typeBadgeClass(t) {
  const map = {
    http: "badge-neutral",
    ws: "badge-neutral",
    ai: "badge-accent",
    err: "badge-bad",
  };
  return map[t] || "badge-neutral";
}

function typeLabel(t) {
  return LOG_FILTER_LABELS[t] || "HTTP";
}

function statusCodeColor(code) {
  const c = Number(code);
  if (c >= 200 && c < 300) return STATUS_COLOR.ok;
  if (c >= 300 && c < 400) return STATUS_COLOR.redirect;
  if (c >= 400 && c < 500) return STATUS_COLOR.warn;
  return STATUS_COLOR.bad;
}

function updateTraffic(data, since = "24h") {
  allPathsData = data.allPaths || [];
  renderAllPaths();
  if (trafficStatusCodesChart) {
    const sc = data.statusCodes || [];
    const total = sc.reduce((s, r) => s + Number(r.count || 0), 0);
    const hasData = total > 0;
    toggleDisplay("trafficStatusCodesChartWrap", hasData, "");
    toggleDisplay("trafficStatusCodesEmpty", !hasData, "flex");
    if (hasData) {
      trafficStatusCodesChart.data.labels = sc.map((r) =>
        String(r.status_code || "?"),
      );
      trafficStatusCodesChart.data.datasets[0].data = sc.map(
        (r) => Number(r.count) || 0,
      );
      trafficStatusCodesChart.data.datasets[0].backgroundColor = sc.map((r) =>
        statusCodeColor(r.status_code),
      );
    } else {
      trafficStatusCodesChart.data.labels = [];
      trafficStatusCodesChart.data.datasets[0].data = [];
    }
    trafficStatusCodesChart.update();
  }
  if (trafficVolumeChart) {
    const { slots, labels, toKey } = buildTimeSlots(since);
    const tvMap = new Map(
      (data.trafficVolume || []).map((r) => [
        toKey(r.hour),
        Number(r.count) || 0,
      ]),
    );
    trafficVolumeChart.data.labels = labels;
    trafficVolumeChart.data.datasets[0].data = slots.map(
      (s) => tvMap.get(toKey(s)) ?? 0,
    );
    trafficVolumeChart.update();
  }
}

function renderAllPaths() {
  const tbody = byId("allPathsBody");
  if (!tbody) return;
  const sorted = [...allPathsData].sort((a, b) => {
    const { col, order } = allPathsSort;
    const asc = order === "asc" ? 1 : -1;
    if (col === "path") {
      const ap = (a.path || "").toLowerCase();
      const bp = (b.path || "").toLowerCase();
      return asc * (ap < bp ? -1 : ap > bp ? 1 : 0);
    }
    if (col === "hits")
      return asc * ((Number(a.total_hits) || 0) - (Number(b.total_hits) || 0));
    if (col === "avg")
      return (
        asc * ((Number(a.avg_response) || 0) - (Number(b.avg_response) || 0))
      );
    if (col === "max")
      return (
        asc * ((Number(a.max_response) || 0) - (Number(b.max_response) || 0))
      );
    return 0;
  });
  const hasData = sorted.length > 0;
  toggleDisplay("allPathsTableWrap", hasData, "");
  toggleDisplay("allPathsEmpty", !hasData, "flex");

  tbody.innerHTML = hasData
    ? sorted
        .map((p) => {
          const path = escapeHTML(p.path || "/");
          const hits = formatNumber(p.total_hits);
          const avg = Math.round(Number(p.avg_response) || 0);
          const max = Math.round(Number(p.max_response) || 0);
          return (
            `<tr><td class="path-cell">${path}</td>` +
            `<td class="r">${hits}</td>` +
            `<td class="r">${avg}</td>` +
            `<td class="r">${max}</td></tr>`
          );
        })
        .join("")
    : "";

  updateSortHeaders(".tbl-all-paths", allPathsSort);
}

function getStatusFromContent(content, type) {
  if (content.res?.statusCode) {
    const c = Number(content.res.statusCode);
    const status = c === 101 ? "ok" : String(c);
    const statusClass =
      c < 400 ? "badge-ok" : c < 500 ? "badge-warn" : "badge-bad";
    return { status, statusClass };
  }
  if (content.error) return { status: "ERR", statusClass: "badge-bad" };
  if (type === "ai") {
    return {
      status: content.success ? "200" : "ERR",
      statusClass: content.success ? "badge-ok" : "badge-bad",
    };
  }
  if (type === "ws") return { status: "ok", statusClass: "badge-ok" };
  return { status: "-", statusClass: "badge-neutral" };
}

function buildLogRow(row, index) {
  const content = parseContent(row);
  const type = getEventType(row);
  const d = new Date(row.time);
  const dateStr = d
    .toLocaleDateString("en-US", { month: "short", day: "numeric" })
    .toUpperCase();
  const timeStr = d.toTimeString().slice(0, 12);
  let path = content.req?.url || content.wsEvent || content.error || "/";
  if (content.promptLength) path = `prompt: ${content.promptLength} chars`;
  const { status, statusClass } = getStatusFromContent(content, type);
  const dur = content.responseTime
    ? `${Math.round(content.responseTime)}ms`
    : "—";
  const pathStr = String(path);
  const pathDisplay =
    pathStr.length > 50 ? pathStr.slice(0, 47) + "…" : pathStr;
  const selClass = selectedLogIndex === index ? "selected" : "";
  const badgeClass = typeBadgeClass(type);
  const badgeLabel = typeLabel(type);
  return (
    `<tr data-index="${index}" class="${selClass}">` +
    `<td class="log-time"><span class="log-time-date">${escapeHTML(dateStr)}</span>` +
    `<strong>${escapeHTML(timeStr)}</strong></td>` +
    `<td><span class="log-type-badge ${badgeClass}">${badgeLabel}</span></td>` +
    `<td class="path-cell"><span class="log-path" title="${escapeHTML(pathStr)}">${escapeHTML(pathDisplay)}</span></td>` +
    `<td class="log-status ${statusClass}">${escapeHTML(status)}</td>` +
    `<td class="log-dur">${escapeHTML(dur)}</td></tr>`
  );
}

function updateLogsSortUI() {
  updateSortHeaders(".log-tbl", logsSort);
}

function matchesLogFilter(r, opts = {}) {
  const content = parseContent(r);
  const type = getEventType(r);
  if (!filterState.api && type === "http") return false;
  if (!filterState.ws && type === "ws") return false;
  if (!filterState.ai && type === "ai") return false;
  if (!filterState.err && type === "err") return false;
  if (opts.typeOnly) return true;
  const statusFilters = getFilterDropdownValues("logsFilterStatus");
  if (statusFilters.length > 0) {
    const statusCode =
      content.res?.statusCode != null ? Number(content.res.statusCode) : null;
    const matches = statusFilters.some(
      (sf) => statusCode != null && STATUS_FILTERS[sf]?.(statusCode),
    );
    if (!matches) return false;
  }
  const durationFilters = getFilterDropdownValues("logsFilterDuration");
  if (durationFilters.length > 0) {
    const dur =
      content.responseTime != null ? Number(content.responseTime) : null;
    if (dur == null) return false;
    const matches = durationFilters.some((df) => DURATION_FILTERS[df]?.(dur));
    if (!matches) return false;
  }
  const q = (byId("logsSearch")?.value || "").toLowerCase();
  if (q) {
    const path = content.req?.url || content.wsEvent || content.error || "";
    const siteId = content.siteId != null ? Number(content.siteId) : null;
    const site =
      siteId != null ? sitesData.find((x) => x.id === siteId)?.name || "" : "";
    const searchable =
      `${path} ${site} ${content.res?.statusCode || ""}`.toLowerCase();
    if (!searchable.includes(q)) return false;
  }
  return true;
}

function renderLogs() {
  const filtered = logEvents.filter((r) => matchesLogFilter(r));
  const tbody = byId("logsBody");
  if (!tbody) return;
  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="log-empty">No logs match your filter</td></tr>';
    const loadWrap = byId("loadMoreLogsWrap");
    if (loadWrap) loadWrap.style.display = "none";
    updateLogsSortUI();
    return;
  }
  const { col, order } = logsSort;
  const asc = order === "asc" ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => {
    const contentA = parseContent(a);
    const contentB = parseContent(b);
    if (col === "time")
      return asc * (new Date(a.time).getTime() - new Date(b.time).getTime());
    if (col === "type") {
      const typeA = getEventType(a);
      const typeB = getEventType(b);
      return asc * (typeA < typeB ? -1 : typeA > typeB ? 1 : 0);
    }
    if (col === "path") {
      const pathA = (
        contentA.req?.url ||
        contentA.wsEvent ||
        contentA.error ||
        ""
      ).toLowerCase();
      const pathB = (
        contentB.req?.url ||
        contentB.wsEvent ||
        contentB.error ||
        ""
      ).toLowerCase();
      return asc * (pathA < pathB ? -1 : 1);
    }
    if (col === "status") {
      const sa =
        contentA.res?.statusCode != null
          ? Number(contentA.res.statusCode)
          : contentA.error
            ? 999
            : getEventType(a) === "ws"
              ? 101
              : 200;
      const sb =
        contentB.res?.statusCode != null
          ? Number(contentB.res.statusCode)
          : contentB.error
            ? 999
            : getEventType(b) === "ws"
              ? 101
              : 200;
      return asc * (sa - sb);
    }
    if (col === "dur") {
      const durA =
        contentA.responseTime != null ? Number(contentA.responseTime) : -1;
      const durB =
        contentB.responseTime != null ? Number(contentB.responseTime) : -1;
      return asc * (durA - durB);
    }
    return 0;
  });
  tbody.innerHTML = sorted
    .map((r) => buildLogRow(r, logEvents.indexOf(r)))
    .join("");
  const loadWrap = byId("loadMoreLogsWrap");
  if (loadWrap)
    loadWrap.style.display = logEvents.length >= 50 ? "block" : "none";
  updateLogsSortUI();
  tbody.querySelectorAll("tr[data-index]").forEach((tr) => {
    tr.addEventListener("click", () =>
      openDetail(parseInt(tr.dataset.index, 10)),
    );
  });
}

function updateEventsTable(events, append) {
  if (!append) {
    logEvents = events;
    selectedLogIndex = -1;
    closeDetail();
  }
  renderLogs();
}

function openDetail(index) {
  const row = logEvents[index];
  if (!row) return;
  selectedLogIndex = index;
  renderLogs();

  const content = parseContent(row);
  const type = getEventType(row);
  const method =
    type === "http" ? content.req?.method || "GET" : typeLabel(type);
  const path = content.req?.url || content.wsEvent || content.error || "/";
  const { status, statusClass } = getStatusFromContent(content, type);
  byId("d-method").textContent = method;
  byId("d-path").textContent = path;
  const statusEl = byId("d-status");
  statusEl.textContent = status;
  statusEl.className = "detail-status-hdr " + statusClass;
  const siteId = content.siteId != null ? Number(content.siteId) : null;
  const siteName =
    siteId != null ? sitesData.find((x) => x.id === siteId)?.label || "—" : "—";
  const d = new Date(row.time);
  const bodyHtml =
    `<div class="tl-entry"><div class="tl-label"><div class="tl-circle"></div> Request started ` +
    `<span class="tl-ts">${d.toISOString()}</span></div>` +
    `<div class="tl-kv-block"><div class="tl-kv"><span class="tl-k">Path</span>` +
    `<span class="tl-v">${escapeHTML(path)}</span></div>` +
    `<div class="tl-kv"><span class="tl-k">Host</span><span class="tl-v">${escapeHTML(siteName)}</span></div>` +
    `<div class="tl-kv"><span class="tl-k">Method</span><span class="tl-v">${escapeHTML(method)}</span></div></div></div>`;
  byId("detailBody").innerHTML = bodyHtml;
  byId("detailPanel").classList.add("open");
  document
    .querySelector(`.log-tbl tbody tr[data-index="${index}"]`)
    ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function closeDetail() {
  selectedLogIndex = -1;
  byId("detailPanel")?.classList.remove("open");
  renderLogs();
}

function navDetail(dir) {
  const filtered = logEvents.filter((r) => matchesLogFilter(r));
  const idx = filtered.findIndex(
    (r) => logEvents.indexOf(r) === selectedLogIndex,
  );
  const next = filtered[idx + dir];
  if (next) openDetail(logEvents.indexOf(next));
}

function renderProjects() {
  const q = (byId("projSearch")?.value || "").toLowerCase();
  const sort = byId("projSort")?.value || "activity";
  let list = sitesData
    .filter((s) => s.id)
    .filter(
      (p) =>
        !q ||
        p.label.toLowerCase().includes(q) ||
        p.name?.toLowerCase().includes(q),
    );
  if (sort === "name")
    list = [...list].sort((a, b) =>
      (a.label || "").localeCompare(b.label || ""),
    );
  else
    list = [...list].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  const grid = byId("projGrid");
  if (!grid) return;
  const statusLabel = (s) =>
    s === "down" ? "Down" : s === "degraded" ? "Degraded" : "Healthy";
  if (list.length === 0) {
    const hasSites = sitesData.filter((s) => s.id).length > 0;
    if (hasSites) {
      grid.innerHTML =
        '<div class="empty"><span class="empty-msg">No projects match your search</span>' +
        '<span class="empty-hint">Try a different search term</span></div>';
    } else {
      grid.innerHTML = NO_PROJECTS_HTML;
    }
    return;
  }
  grid.innerHTML = list
    .map((p) => {
      const status = projectStatuses[p.id] || "healthy";
      const label = statusLabel(status);
      return (
        `<div class="proj-card" data-site-id="${p.id}" data-site-val="${escapeHTML(p.val || "")}">` +
        `<span class="proj-status pill pill--${PILL_MAP[status] || "neu"}" aria-label="System status: ${label}">${label}</span>` +
        `<div class="proj-favicon-wrap">` +
        `<img class="proj-favicon" src="${escapeHTML(p.url || "")}/favicon.ico" alt="" ` +
        `onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />` +
        `<div class="proj-favicon-fallback" style="display:none">${escapeHTML((p.name || "?")[0].toUpperCase())}</div></div>` +
        `<div class="proj-name">${escapeHTML(p.name || p.label)}</div>` +
        `<a class="proj-url" href="${escapeHTML(p.url || "#")}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${escapeHTML(p.url || "")}</a>` +
        `<span class="proj-time">${formatRelativeTime(p.created_at)}</span></div>`
      );
    })
    .join("");
  grid.querySelectorAll(".proj-card").forEach((card) => {
    card.addEventListener("click", () => {
      const val = card.dataset.siteVal;
      if (val) {
        selectSite(val);
        go("overview");
      }
    });
  });
}

const chartCommon = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: {
      grid: { color: "rgba(255,255,255,0.04)" },
      ticks: { color: "#505868", font: { family: "IBM Plex Mono", size: 10 } },
    },
    y: {
      grid: { color: "rgba(255,255,255,0.04)" },
      ticks: { color: "#505868", font: { family: "IBM Plex Mono", size: 10 } },
    },
  },
};

const lineGrad = (ctx, chart, c) => {
  if (!chart?.chartArea) return c;
  const g = ctx.createLinearGradient(
    0,
    chart.chartArea.top,
    0,
    chart.chartArea.bottom,
  );
  g.addColorStop(0, c);
  g.addColorStop(1, c.replace("0.3", "0"));
  return g;
};

function createLineChart(
  ctx,
  { label, borderColor, bgColor, tooltipUnit, stepSize },
) {
  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label,
          data: [],
          borderColor,
          backgroundColor:
            typeof bgColor === "function"
              ? bgColor
              : (c) => lineGrad(c.chart.ctx, c.chart, bgColor),
          borderWidth: 2,
          fill: true,
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      ...chartCommon,
      interaction: { mode: "index", intersect: false },
      scales: {
        ...chartCommon.scales,
        y: {
          ...chartCommon.scales.y,
          min: 0,
          suggestedMax: 10,
          ...(stepSize && {
            ticks: { ...chartCommon.scales.y.ticks, stepSize },
          }),
        },
      },
      plugins: {
        ...chartCommon.plugins,
        tooltip: {
          callbacks: { label: (ctx) => `${ctx.parsed.y} ${tooltipUnit}` },
        },
      },
    },
  });
}

function initCharts() {
  const ctxActivity = document
    .getElementById("overviewActivityChart")
    ?.getContext("2d");
  if (ctxActivity) {
    overviewActivityChart = createLineChart(ctxActivity, {
      label: "Requests",
      borderColor: "#4f8fcf",
      bgColor: "rgba(79, 143, 207, 0.3)",
      tooltipUnit: "requests",
    });
  }

  const ctxProblems = document
    .getElementById("overviewProblemsChart")
    ?.getContext("2d");
  if (ctxProblems) {
    const problemsBg = (c) => {
      const g = c.chart.ctx.createLinearGradient(
        0,
        c.chart.chartArea?.bottom || 0,
        0,
        c.chart.chartArea?.top || 0,
      );
      g.addColorStop(0, "rgba(91, 155, 216, 0.4)");
      g.addColorStop(1, "rgba(248, 113, 113, 0.4)");
      return g;
    };
    overviewProblemsChart = createLineChart(ctxProblems, {
      label: "Errors",
      borderColor: "#f87171",
      bgColor: problemsBg,
      tooltipUnit: "errors",
      stepSize: 1,
    });
    overviewProblemsChart.data.datasets[0].spanGaps = true;
  }

  const ctxRoutes = document
    .getElementById("overviewRoutesChart")
    ?.getContext("2d");
  if (ctxRoutes) {
    const routesScaleY = {
      grid: { display: false },
      ticks: {
        color: "#505868",
        font: { family: "IBM Plex Mono", size: 11 },
        maxRotation: 0,
        maxWidth: 250,
        autoSkip: false,
        align: "start",
      },
      afterFit: (s) => {
        const m = s.chart.width / 3;
        if (s.width > m) s.width = m;
      },
    };
    overviewRoutesChart = new Chart(ctxRoutes, {
      type: "bar",
      data: {
        labels: [],
        datasets: [
          {
            label: "Requests",
            data: [],
            backgroundColor: "rgba(79, 143, 207, 0.5)",
            borderColor: "#4f8fcf",
            borderWidth: 1,
            borderRadius: 4,
            barThickness: "flex",
            maxBarThickness: 24,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (ctx) => `${ctx.parsed.x} requests` },
          },
        },
        scales: {
          x: {
            min: 0,
            suggestedMax: 10,
            grid: { color: "rgba(255,255,255,0.04)" },
            ticks: {
              color: "#505868",
              font: { family: "IBM Plex Mono", size: 10 },
              align: "start",
            },
          },
          y: routesScaleY,
        },
      },
    });
  }

  const ctxStatusCodes = document
    .getElementById("trafficStatusCodesChart")
    ?.getContext("2d");
  if (ctxStatusCodes) {
    trafficStatusCodesChart = new Chart(ctxStatusCodes, {
      type: "pie",
      data: {
        labels: [],
        datasets: [
          {
            data: [],
            backgroundColor: [],
            borderColor: "var(--surface)",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            labels: {
              color: "#505868",
              font: { family: "IBM Plex Mono", size: 11 },
              padding: 8,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct =
                  total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : 0;
                return `${ctx.label}: ${ctx.raw} (${pct}%)`;
              },
            },
          },
        },
      },
    });
  }

  const ctxTraffic = document
    .getElementById("trafficVolumeChart")
    ?.getContext("2d");
  if (ctxTraffic) {
    trafficVolumeChart = createLineChart(ctxTraffic, {
      label: "Requests",
      borderColor: "#4f8fcf",
      bgColor: "rgba(79, 143, 207, 0.3)",
      tooltipUnit: "requests",
    });
  }
}
