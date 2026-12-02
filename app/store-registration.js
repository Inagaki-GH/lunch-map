import { getGoogleMapsUrl } from "./google-maps.js";
import { officeMap } from "./office-map.js";

const keyPrefix = "hirudoko.store.v1.";
const owner = "store";

function isInRange(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  return Math.hypot((point.x - 0.5) * officeMap.widthMeters, (point.y - 0.5) * officeMap.heightMeters) <= officeMap.radiusMeters;
}

export function readRegisteredStores() {
  const stores = [];
  try {
    for (const key of Object.keys(localStorage).filter((key) => key.startsWith(keyPrefix))) {
      try {
        const store = JSON.parse(localStorage.getItem(key));
        if (store?.id === key.slice(keyPrefix.length) && /^local-[\da-f-]+$/.test(store.id) &&
            typeof store.name === "string" && store.name && typeof store.genre === "string" &&
            Array.isArray(store.tags) &&
            isInRange(store.mapPosition) && Number.isSafeInteger(store.price) && store.price > 0 &&
            Number.isSafeInteger(store.walkMinutes) && store.walkMinutes > 0 && getGoogleMapsUrl(store.googleMapsUrl)) {
          stores.push(store);
        }
      } catch {
        // A malformed record does not prevent other registrations from loading.
      }
    }
  } catch {
    return [];
  }
  return stores.sort((a, b) => (a.createdAt - b.createdAt) || a.id.localeCompare(b.id));
}

export function initStoreRegistration(picker, setMobileView, onSave, onStorageChange) {
  const form = document.querySelector("#store-add-form");
  const open = document.querySelector("#add-store");
  const pick = document.querySelector("#pick-store-position");
  const status = document.querySelector("#store-position-status");
  const error = document.querySelector("#store-add-error");
  const help = document.querySelector("#store-pick-help");
  const nameField = form.elements.namedItem("name");
  const linkField = form.elements.namedItem("googleMapsUrl");
  const genreField = form.elements.namedItem("genre");
  let position = null;

  for (const genre of document.querySelectorAll('[data-filter-group="genre"] input')) {
    genreField.add(new Option(genre.value, genre.value));
  }

  function showPosition() {
    status.textContent = position ? "位置を指定済み" : "位置未設定";
    pick.textContent = position ? "ピン位置を変更" : "地図でピン位置を選ぶ";
    picker.preview(owner, position);
  }

  function close() {
    picker.stop(owner);
    position = null;
    help.hidden = true;
    error.textContent = "";
    form.reset();
    nameField.setCustomValidity("");
    linkField.setCustomValidity("");
    showPosition();
    form.hidden = true;
    open.setAttribute("aria-expanded", "false");
    setMobileView("list");
    open.focus();
  }

  open.addEventListener("click", () => {
    form.hidden = false;
    open.setAttribute("aria-expanded", "true");
    setMobileView("map");
    nameField.focus();
  });

  document.querySelector("#cancel-store-add").addEventListener("click", close);
  nameField.addEventListener("input", () => nameField.setCustomValidity(""));
  linkField.addEventListener("input", () => linkField.setCustomValidity(""));
  pick.addEventListener("click", () => {
    error.textContent = "";
    status.textContent = "地図上で選択中";
    help.hidden = false;
    picker.start(owner, {
      position,
      helpId: help.id,
      onEnd(point, restoreFocus) {
        if (isInRange(point)) position = point;
        else if (point) error.textContent = "会社から約300mの点線の内側を選んでください。";
        help.hidden = true;
        showPosition();
        if (restoreFocus) pick.focus();
      },
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const name = nameField.value.trim();
    const googleMapsUrl = getGoogleMapsUrl(linkField.value);
    if (!name || !googleMapsUrl) {
      const field = name ? linkField : nameField;
      field.setCustomValidity(name ? "Google マップの共有リンクを入力してください。" : "店舗名を入力してください。");
      field.reportValidity();
      return;
    }
    const price = Number(data.get("price"));
    const walkMinutes = Number(data.get("walkMinutes"));
    if (!Number.isSafeInteger(price) || !Number.isSafeInteger(walkMinutes) || price < 1 || walkMinutes < 1) {
      error.textContent = "予算と徒歩分数は正の整数で入力してください。";
      return;
    }
    if (!position) {
      error.textContent = "地図上でピン位置を選んでください。";
      pick.focus();
      return;
    }

    const store = {
      id: `local-${crypto.randomUUID()}`, name, genre: genreField.value, price, walkMinutes,
      reason: data.get("reason").trim(), note: "", tags: [], isDemo: false, googleMapsUrl,
      mapPosition: position, coordinates: null, createdAt: Date.now(),
    };
    try {
      localStorage.setItem(keyPrefix + store.id, JSON.stringify(store));
    } catch {
      error.textContent = "このブラウザに保存できませんでした。ブラウザの保存設定を確認してください。";
      return;
    }
    close();
    onSave(store);
  });

  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(keyPrefix)) onStorageChange();
  });
}
