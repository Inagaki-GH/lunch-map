const storageKey = "hirudoko.map-colors.v2";
const legacyStorageKey = "hirudoko.map-colors.v1";
const legacyRoadDefaults = { main: "#f2dca5", local: "#fff9e9" };

function loadColors(defaults) {
  try {
    const storedOverrides = localStorage.getItem(storageKey);
    const isLegacy = storedOverrides === null;
    const saved = JSON.parse(isLegacy ? localStorage.getItem(legacyStorageKey) : storedOverrides);
    return Object.fromEntries(Object.entries(defaults).map(([layer, fallback]) => {
      const value = saved?.[layer];
      if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return [layer, fallback];
      const color = value.toLowerCase();
      // The old format stored every layer, including the previous road defaults.
      return [layer, isLegacy && color === legacyRoadDefaults[layer] ? fallback : color];
    }));
  } catch {
    return { ...defaults };
  }
}

export function initMapColors(frame, onChange) {
  const panel = frame.closest(".map-panel");
  const toggle = panel.querySelector("#toggle-map-colors");
  const settings = panel.querySelector("#map-color-settings");
  const reset = panel.querySelector("#reset-map-colors");
  const status = panel.querySelector("#map-color-status");
  const inputs = [...settings.querySelectorAll("[data-map-color]")];
  const defaults = Object.fromEntries(inputs.map((input) => [input.dataset.mapColor, input.defaultValue]));
  let colors = loadColors(defaults);

  function apply() {
    for (const input of inputs) input.value = colors[input.dataset.mapColor];
    frame.style.setProperty("--map-paper", colors.background);
    frame.style.setProperty("--map-range", colors.radius);
    reset.disabled = Object.keys(defaults).every((layer) => colors[layer] === defaults[layer]);
    onChange();
  }

  function save() {
    try {
      const overrides = Object.fromEntries(Object.entries(colors).filter(([layer, color]) => color !== defaults[layer]));
      localStorage.setItem(storageKey, JSON.stringify(overrides));
      status.textContent = "";
    } catch {
      status.textContent = "このブラウザでは配色を保存できませんでした。";
    }
  }

  toggle.addEventListener("click", () => {
    settings.hidden = !settings.hidden;
    toggle.setAttribute("aria-expanded", String(!settings.hidden));
  });

  for (const input of inputs) {
    const layer = input.dataset.mapColor;
    input.addEventListener("input", () => {
      colors[layer] = input.value;
      apply();
    });
    input.addEventListener("change", () => {
      colors[layer] = input.value;
      apply();
      save();
    });
  }

  reset.addEventListener("click", () => {
    colors = { ...defaults };
    apply();
    save();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === legacyStorageKey || event.key === null) {
      colors = loadColors(defaults);
      apply();
    }
  });

  apply();
  return () => colors;
}
