import { getGoogleMapsUrl } from "./google-maps.js";

const storageKey = "hirudoko.landmarks.v1";
const kinds = { building: "建物", station: "駅", park: "公園", bridge: "橋", other: "その他" };
const initialLandmarks = [
  { id: "ebisu-station", name: "恵比寿駅", kind: "station", x: 0.284, y: 0.492,
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=恵比寿駅+東京都渋谷区" },
  { id: "ebisu-east-park", name: "恵比寿東公園", kind: "park", x: 0.421, y: 0.246,
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=恵比寿東公園+東京都渋谷区" },
];

const isUnitValue = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const pickerOwner = "landmark";

function readLandmarks() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) {
      return saved.filter((item) => item && typeof item.id === "string" &&
        typeof item.name === "string" && item.name.trim() && Object.hasOwn(kinds, item.kind) &&
        isUnitValue(item.x) && isUnitValue(item.y)).map((item) => {
          if (Object.hasOwn(item, "googleMapsUrl")) return item;
          const initial = initialLandmarks.find((landmark) => landmark.id === item.id && landmark.name === item.name &&
            landmark.x === item.x && landmark.y === item.y);
          return initial ? { ...item, googleMapsUrl: initial.googleMapsUrl } : item;
        });
    }
  } catch {
    // Initial examples are available even when browser storage cannot be read.
  }
  return initialLandmarks;
}

function place(element, { x, y }) {
  element.style.left = `${x * 100}%`;
  element.style.top = `${y * 100}%`;
}

export function initLandmarks(picker) {
  const ui = Object.fromEntries([
    "toggle-landmarks", "landmark-editor", "landmark-list", "landmark-layer", "landmark-form",
    "landmark-form-title", "landmark-name", "landmark-kind", "landmark-maps-url", "landmark-message", "new-landmark",
    "pick-landmark", "cancel-landmark", "delete-landmark", "landmark-position-status",
    "landmark-pick-help",
  ].map((id) => [id, document.getElementById(id)]));
  const editor = ui["landmark-editor"];
  const form = ui["landmark-form"];
  const input = ui["landmark-name"];
  const kind = ui["landmark-kind"];
  const mapsUrlInput = ui["landmark-maps-url"];
  const pickButton = ui["pick-landmark"];
  const message = ui["landmark-message"];
  let editingId = null;
  let position = null;
  let selecting = false;

  function render() {
    const markers = document.createDocumentFragment();
    const rows = document.createDocumentFragment();

    for (const landmark of readLandmarks()) {
      const marker = document.createElement("div");
      marker.className = "map-landmark";
      marker.title = `${landmark.name}（${kinds[landmark.kind]}）`;
      const showMapLabel = landmark.id !== "ebisu-east-park";
      if (!showMapLabel) marker.removeAttribute("title");
      marker.dataset.edge = landmark.x < 0.1 ? "left" : landmark.x > 0.9 ? "right" : "";
      marker.classList.toggle("is-top", landmark.y < 0.17);
      marker.classList.toggle("is-bottom", landmark.y > 0.91);
      place(marker, landmark);

      if (landmark.id !== "ebisu-station") {
        const art = document.createElement("span");
        art.className = "landmark-art";
        art.dataset.kind = landmark.kind;
        art.setAttribute("aria-hidden", "true");
        marker.append(art);
      }
      const mapsUrl = getGoogleMapsUrl(landmark.googleMapsUrl);
      const label = document.createElement(mapsUrl ? "a" : "span");
      label.className = "landmark-label";
      label.textContent = landmark.name;
      if (mapsUrl) {
        label.href = mapsUrl;
        label.target = "_blank";
        label.rel = "noopener noreferrer";
        label.setAttribute("aria-label", `${landmark.name}を Google マップで見る`);
      }
      if (showMapLabel) marker.append(label);
      markers.append(marker);

      const row = document.createElement("li");
      const rowTitle = document.createElement("span");
      rowTitle.textContent = `${landmark.name}（${kinds[landmark.kind]}）`;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "text-button";
      edit.textContent = "編集";
      edit.setAttribute("aria-label", `${landmark.name}を編集`);
      edit.addEventListener("click", () => openForm(landmark));
      row.append(rowTitle, edit);
      rows.append(row);
    }

    if (!rows.childElementCount) {
      const empty = document.createElement("li");
      empty.textContent = "設定済みの目印はありません。";
      rows.append(empty);
    }
    ui["landmark-layer"].replaceChildren(markers);
    ui["landmark-list"].replaceChildren(rows);
  }

  function updatePositionUI() {
    if (!selecting) picker.preview(pickerOwner, editor.hidden || form.hidden ? null : position);
    ui["landmark-pick-help"].hidden = !selecting;
    ui["landmark-position-status"].textContent = selecting ? "地図上で選択中" : position ? "位置を指定済み" : "位置未設定";
    pickButton.textContent = position ? "地図で位置を変更" : "地図で位置を選ぶ";
  }

  function stopPicking() {
    picker.stop(pickerOwner);
    selecting = false;
    updatePositionUI();
  }

  function openForm(landmark) {
    editingId = landmark?.id ?? null;
    position = landmark ? { x: landmark.x, y: landmark.y } : null;
    input.value = landmark?.name ?? "";
    input.setCustomValidity("");
    kind.value = landmark?.kind ?? "building";
    mapsUrlInput.value = getGoogleMapsUrl(landmark?.googleMapsUrl) ?? "";
    mapsUrlInput.setCustomValidity("");
    ui["landmark-form-title"].textContent = landmark ? "目印を編集" : "目印を追加";
    ui["delete-landmark"].hidden = !landmark;
    message.textContent = "";
    form.hidden = false;
    stopPicking();
    input.focus();
  }

  function closeForm() {
    form.hidden = true;
    stopPicking();
    ui["new-landmark"].focus();
  }

  function saveLandmarks(next, successMessage) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      message.textContent = "ブラウザに保存できませんでした。ブラウザの保存設定を確認してください。";
      return;
    }
    render();
    closeForm();
    message.textContent = successMessage;
  }

  ui["toggle-landmarks"].addEventListener("click", (event) => {
    editor.hidden = !editor.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!editor.hidden));
    stopPicking();
    if (!editor.hidden) ui["new-landmark"].focus();
  });

  ui["new-landmark"].addEventListener("click", () => openForm());
  ui["cancel-landmark"].addEventListener("click", () => {
    message.textContent = "";
    closeForm();
  });
  input.addEventListener("input", () => input.setCustomValidity(""));
  mapsUrlInput.addEventListener("input", () => mapsUrlInput.setCustomValidity(""));

  pickButton.addEventListener("click", () => {
    selecting = true;
    updatePositionUI();
    picker.start(pickerOwner, {
      position,
      helpId: "landmark-pick-help",
      onEnd(point, restoreFocus) {
        if (point) {
          position = point;
          message.textContent = "位置を指定しました。保存すると地図に反映されます。";
        }
        selecting = false;
        updatePositionUI();
        if (restoreFocus) pickButton.focus();
      },
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
      input.setCustomValidity("目印の名前を入力してください。");
      input.reportValidity();
      return;
    }
    if (!position) {
      message.textContent = "地図上で目印の位置を指定してください。";
      pickButton.focus();
      return;
    }
    const googleMapsUrl = getGoogleMapsUrl(mapsUrlInput.value);
    if (mapsUrlInput.value.trim() && !googleMapsUrl) {
      mapsUrlInput.setCustomValidity("Google マップの共有リンクを入力してください。");
      mapsUrlInput.reportValidity();
      return;
    }
    const record = { id: editingId ?? crypto.randomUUID(), name, kind: kind.value, ...position, googleMapsUrl };
    const saved = readLandmarks();
    const index = saved.findIndex((landmark) => landmark.id === record.id);
    const next = index === -1 ? [...saved, record] : saved.map((landmark, i) => i === index ? record : landmark);
    saveLandmarks(next, `${name}を保存しました。`);
  });

  ui["delete-landmark"].addEventListener("click", () => {
    const saved = readLandmarks();
    const item = saved.find((landmark) => landmark.id === editingId);
    if (item && confirm(`目印「${item.name}」を地図から削除しますか？`)) {
      saveLandmarks(saved.filter((landmark) => landmark.id !== editingId), `${item.name}を削除しました。`);
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null) render();
  });
  render();
}
