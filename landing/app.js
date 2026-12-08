// Vorschau (Tabs, Desktop/Mobil) und Kopierknöpfe; ohne JS bleibt der erste Screenshot stehen.
const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
const views = [...document.querySelectorAll(".view button")];
const shots = [...document.querySelectorAll(".shot")];
const panel = document.getElementById("shots");
// view ist der Wunsch der Person (Umschalter); auf dem Handy beginnt er bei "mobile".
// Welche Ansicht ein Tab wirklich zeigt, leitet render() daraus ab und überschreibt den Wunsch nicht.
const state = { tab: "start", view: matchMedia("(max-width: 640px)").matches ? "mobile" : "desktop" };

const has = (tab, view) => shots.some((s) => s.dataset.tab === tab && s.dataset.view === view);

function render() {
  // Fehlt einem Tab eine Ansicht, gilt die vorhandene (heute gibt es jede Seite in beiden).
  const view = has(state.tab, state.view) ? state.view : state.view === "mobile" ? "desktop" : "mobile";
  for (const t of tabs) {
    const on = t.dataset.tab === state.tab;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
  }
  for (const v of views) {
    v.setAttribute("aria-pressed", v.dataset.view === view);
    v.disabled = !has(state.tab, v.dataset.view);
  }
  for (const s of shots) s.classList.toggle("is-on", s.dataset.tab === state.tab && s.dataset.view === view);
  panel.setAttribute("aria-labelledby", "tab-" + state.tab);
}

for (const t of tabs) {
  t.addEventListener("click", () => {
    state.tab = t.dataset.tab;
    render();
  });
  t.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(t);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    state.tab = target.dataset.tab;
    render();
    target.focus();
  });
}

for (const v of views) {
  v.addEventListener("click", () => {
    state.view = v.dataset.view;
    render();
  });
}

for (const btn of document.querySelectorAll(".copy")) {
  const label = btn.querySelector("span");
  const icon = btn.querySelector("use");
  label.setAttribute("aria-live", "polite");
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.parentElement.querySelector("code").textContent);
      label.textContent = "Copied";
      icon.setAttribute("href", "#i-check");
    } catch {
      // Zwischenablage gesperrt: Text markieren, damit Strg C reicht
      getSelection().selectAllChildren(btn.parentElement.querySelector("code"));
      label.textContent = "Press Ctrl C";
    }
    btn.classList.add("done");
    setTimeout(() => {
      label.textContent = "Copy";
      icon.setAttribute("href", "#i-copy");
      btn.classList.remove("done");
    }, 2000);
  });
}

render();
