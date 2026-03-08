const GITHUB_URL =
  "https://github.com/csc301-2026-s/project-21-make-no-mistake";

(function () {
  document.querySelectorAll("[data-github-link]").forEach((a) => {
    a.href = GITHUB_URL;
  });
})();

(function () {
  const STORAGE_KEY = "wio-theme";
  const html = document.documentElement;

  function getStoredPreference() {
    const stored = localStorage.getItem(STORAGE_KEY);
    return ["dark", "light", "adaptive"].includes(stored) ? stored : "adaptive";
  }

  function applyTheme(resolved) {
    if (resolved === "dark") html.setAttribute("data-theme", "dark");
    else html.removeAttribute("data-theme");
  }

  function setPreference(pref) {
    localStorage.setItem(STORAGE_KEY, pref);
    const resolved =
      pref === "adaptive"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : pref;
    applyTheme(resolved);
    updateThemeButtons();
  }

  function updateThemeButtons() {
    const pref = getStoredPreference();
    document.querySelectorAll(".theme-btn-adaptive").forEach((btn) => {
      btn.classList.toggle("active", pref === "adaptive");
      btn.setAttribute("aria-pressed", pref === "adaptive");
    });
    document.querySelectorAll(".theme-btn-light").forEach((btn) => {
      btn.classList.toggle("active", pref === "light");
      btn.setAttribute("aria-pressed", pref === "light");
    });
    document.querySelectorAll(".theme-btn-dark").forEach((btn) => {
      btn.classList.toggle("active", pref === "dark");
      btn.setAttribute("aria-pressed", pref === "dark");
    });
  }

  updateThemeButtons();
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", (e) => {
      if (getStoredPreference() === "adaptive")
        applyTheme(e.matches ? "dark" : "light");
    });
  document
    .querySelector(".theme-btn-adaptive")
    ?.addEventListener("click", () => setPreference("adaptive"));
  document
    .querySelector(".theme-btn-light")
    ?.addEventListener("click", () => setPreference("light"));
  document
    .querySelector(".theme-btn-dark")
    ?.addEventListener("click", () => setPreference("dark"));
})();

(async function loadMarketplace() {
  const STAR_KEY = "wio-starred";

  function getStarred() {
    try {
      return JSON.parse(localStorage.getItem(STAR_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function setStarred(map) {
    localStorage.setItem(STAR_KEY, JSON.stringify(map));
  }

  const grid = document.getElementById("marketplace-grid");
  if (!grid) return;
  try {
    const res = await fetch("/marketplace/api");
    const { sites } = await res.json();
    if (!sites.length) {
      grid.innerHTML =
        '<p class="marketplace-empty">No sites deployed yet.</p>';
      return;
    }
    const starred = getStarred();
    grid.innerHTML = sites
      .map(
        (site) => `
      <a href="${site.url}" class="marketplace-card" target="_blank" rel="noopener noreferrer">
        <div class="marketplace-card-top">
          <span class="marketplace-card-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
          </span>
          <span class="marketplace-card-name">${site.name}</span>
        </div>
        <p class="marketplace-card-url">${site.url}</p>
        <div class="marketplace-card-footer">
          <span class="marketplace-card-date">Deployed ${new Date(site.deployed_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</span>
          <button class="marketplace-card-star${starred[site.name] ? " starred" : ""}" data-site="${site.name}" aria-label="Star ${site.name}">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            <span class="marketplace-card-star-count">${site.stars}</span>
          </button>
        </div>
      </a>`,
      )
      .join("");

    grid.querySelectorAll(".marketplace-card-star").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const name = btn.dataset.site;
        const map = getStarred();
        const isStarred = !!map[name];
        const countEl = btn.querySelector(".marketplace-card-star-count");
        const current = parseInt(countEl.textContent, 10);

        countEl.textContent = isStarred ? current - 1 : current + 1;
        btn.classList.toggle("starred", !isStarred);
        if (isStarred) delete map[name];
        else map[name] = true;
        setStarred(map);

        try {
          await fetch(`/marketplace/api/sites/${name}/star`, {
            method: isStarred ? "DELETE" : "POST",
          });
        } catch {
          countEl.textContent = current;
          btn.classList.toggle("starred", isStarred);
          if (isStarred) map[name] = true;
          else delete map[name];
          setStarred(map);
        }
      });
    });
  } catch {
    // network or parse errors are silently ignored on the client
  }
})();
