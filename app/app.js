import { officeMap, renderOfficeMap } from "./office-map.js";
import { initLandmarks } from "./landmarks.js";
import { getGoogleMapsUrl, getWalkingDirectionsUrl } from "./google-maps.js";
import { createMapPositionPicker } from "./map-position.js";
import { createMapViewport } from "./map-viewport.js";
import { initStoreRegistration, readRegisteredStores } from "./store-registration.js";
import { layoutStorePins } from "./pin-layout.js";
import { getStoreBudget, getRecommendedMenus, isLunchHours } from "./store-fields.js";

const mapFrame = document.querySelector(".map-frame");
const mapWorld = mapFrame.querySelector(".map-world");
const mapViewport = createMapViewport(mapFrame, mapWorld, scheduleMapLayout);
const mapPicker = createMapPositionPicker(mapFrame, mapWorld, mapViewport.reveal);
const pinPositionOverridesKey = "hirudoko.map-position-overrides.v1";
const recommendationOverridesKey = "hirudoko.recommendation-overrides.v1";
let bundledStores = [];
let pinButtons = new Map();

const state = {
  stores: [],
  filters: {
    budget: new Set(),
    genre: new Set(),
    walk: new Set(),
    recommendation: new Set(["4", "5"]),
  },
  selectedId: null,
  lastFocusedElement: null,
};

const elements = {
  resultCount: document.querySelector("#result-count"),
  listCount: document.querySelector("#list-count"),
  storeList: document.querySelector("#store-list"),
  markerLayer: document.querySelector("#marker-layer"),
  selectedPosition: document.querySelector("#selected-store-position"),
  clearFilters: document.querySelector("#clear-filters"),
  tagSearch: document.querySelector("#tag-search"),
  tagSuggestions: document.querySelector("#tag-suggestions"),
  activeFilterSummary: document.querySelector("#active-filter-summary"),
  mapEmpty: document.querySelector("#map-empty"),
  listEmpty: document.querySelector("#list-empty"),
  detailPanel: document.querySelector("#detail-panel"),
  detailBackdrop: document.querySelector("#detail-backdrop"),
  detailContent: document.querySelector("#detail-content"),
  closeDetail: document.querySelector("#close-detail"),
  storeCardTemplate: document.querySelector("#store-card-template"),
  exploreGrid: document.querySelector(".explore-grid"),
};

const currency = new Intl.NumberFormat("ja-JP", {
  style: "currency",
  currency: "JPY",
  maximumFractionDigits: 0,
});

function formatBudget(store) {
  const { min, max } = getStoreBudget(store);
  return min === max ? currency.format(min) : `${currency.format(min)}〜${currency.format(max)}`;
}

function matchesWalkBucket(value, buckets) {
  return buckets.size === 0 || (
    (buckets.has("under5") && value <= 5) ||
    (buckets.has("6to10") && value >= 6 && value <= 10) ||
    (buckets.has("over10") && value >= 11)
  );
}

function normalizeTagSearch(value) {
  return typeof value === "string" ? value.normalize("NFKC").toLowerCase().trim() : "";
}

function getFilteredStores() {
  const tagQuery = normalizeTagSearch(elements.tagSearch.value);
  const selectedTag = normalizeTagSearch(elements.tagSuggestions.value);
  return state.stores.filter((store) => {
    const { min, max } = getStoreBudget(store);
    const budget = state.filters.budget;
    const matchesBudget = budget.size === 0 ||
      (budget.has("under1000") && min <= 1000) ||
      (budget.has("1001to1500") && min <= 1500 && max >= 1001) ||
      (budget.has("over1500") && max >= 1501);
    const matchesGenre = state.filters.genre.size === 0 || state.filters.genre.has(store.genre);
    const matchesWalk = matchesWalkBucket(store.walkMinutes, state.filters.walk);
    const matchesRecommendation = state.filters.recommendation.size === 0 ||
      state.filters.recommendation.has(String(store.recommendation));
    const matchesTag = !tagQuery || store.tags.some((tag) => {
      const normalized = normalizeTagSearch(tag);
      return selectedTag ? normalized === selectedTag : normalized.includes(tagQuery);
    });
    return matchesBudget && matchesGenre && matchesWalk && matchesRecommendation && matchesTag;
  });
}

function readRecommendationOverrides() {
  try {
    const saved = JSON.parse(localStorage.getItem(recommendationOverridesKey));
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, value]) =>
      Number.isInteger(value) && value >= 1 && value <= 5));
  } catch {
    return {};
  }
}

function exportStoreRequest(store, status) {
  const shared = bundledStores.find(({ id }) => id === store.id);
  const { id, name, genre, walkMinutes, reason, googleMapsUrl } = store;
  const recommendation = readRecommendationOverrides()[id] ?? store.recommendation ?? 4;
  const { x, y } = readPinPositionOverrides()[id] ?? store.mapPosition;
  const mapPosition = { x, y };
  const changes = {};
  if (shared) {
    if (recommendation !== (shared.recommendation ?? 4)) changes.recommendation = recommendation;
    if (x !== shared.mapPosition.x || y !== shared.mapPosition.y) changes.mapPosition = mapPosition;
    if (!Object.keys(changes).length) {
      status.textContent = "この店舗に共有する変更はありません。";
      return;
    }
  }
  const request = {
    formatVersion: 2,
    createdAt: new Date().toISOString(),
    operation: shared ? "update" : "add",
    store: shared
      ? { id, name, googleMapsUrl, changes }
      : { id, name, genre, budget: getStoreBudget(store), walkMinutes, reason, googleMapsUrl,
        recommendation, mapPosition, recommendedMenus: getRecommendedMenus(store) },
  };
  const blob = new Blob([`${JSON.stringify(request, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lunch-map-store-request-${request.createdAt.replace(/[:.]/g, "-")}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = `「${name}」のリクエストを書き出しました。共有への反映を依頼するには、ファイルを管理者に渡してください。`;
}

function createTags(tags) {
  const fragment = document.createDocumentFragment();
  tags.forEach((tag) => {
    const tagElement = document.createElement("span");
    tagElement.textContent = tag;
    fragment.append(tagElement);
  });
  return fragment;
}

function selectStore(storeId, trigger) {
  const store = state.stores.find((item) => item.id === storeId);
  if (!store) return;

  state.selectedId = storeId;
  state.lastFocusedElement = trigger ?? document.activeElement;
  if (!pinButtons.has(storeId)) mapViewport.reveal(store.mapPosition);
  renderSelection();
  openDetail(store);

  if (trigger?.classList.contains("map-marker")) {
    document.querySelector(`[data-store-card="${storeId}"]`)?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }
}

function renderSelection() {
  document.querySelectorAll("[data-store-id]").forEach((element) => {
    const selected = element.dataset.storeId === state.selectedId;
    if (selected) {
      element.setAttribute("aria-current", "true");
    } else {
      element.removeAttribute("aria-current");
    }
  });
  const currentPin = pinButtons.get(state.selectedId);
  const position = currentPin?.classList.contains("map-marker-nearby")
    ? state.stores.find(({ id }) => id === state.selectedId)?.mapPosition
    : null;
  elements.selectedPosition.hidden = !position;
  if (position) {
    elements.selectedPosition.style.left = `${position.x * 100}%`;
    elements.selectedPosition.style.top = `${position.y * 100}%`;
  }
  for (const button of new Set(pinButtons.values())) {
    if (button === currentPin) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
}

function openDetail(store) {
  const mapsUrl = getGoogleMapsUrl(store.googleMapsUrl);
  const walkingUrl = getWalkingDirectionsUrl(officeMap, store);
  const detail = document.querySelector("#store-detail-template").content.cloneNode(true);
  detail.querySelector(".detail-genre").textContent = store.genre;
  detail.querySelector("#detail-name").textContent = store.name;
  detail.querySelector(".detail-lead").textContent = store.reason;
  detail.querySelector(".detail-lead").hidden = !store.reason;
  detail.querySelector("[data-detail-price]").textContent = formatBudget(store);
  if (isLunchHours(store.lunchHours)) {
    const lunch = detail.querySelector("[data-detail-lunch]");
    lunch.hidden = false;
    lunch.querySelector("[data-lunch-schedule]").textContent = store.lunchHours.schedule;
    lunch.querySelector("a").href = store.lunchHours.sourceUrl;
    lunch.querySelector("span").textContent = `（${store.lunchHours.checkedOn} 確認）`;
  }
  const menus = getRecommendedMenus(store);
  const menuSection = detail.querySelector("[data-detail-menu]");
  menuSection.hidden = menus.length === 0;
  const menuList = menuSection.querySelector("ul");
  for (const menu of menus) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `${menu.name} · ${currency.format(menu.price)}`;
    const description = document.createElement("p");
    description.textContent = menu.description;
    item.append(title, description);
    menuList.append(item);
  }
  detail.querySelector("[data-detail-walk]").textContent = `徒歩 ${store.walkMinutes} 分`;
  const recommendation = detail.querySelector("[data-detail-recommendation]");
  for (let score = 5; score >= 1; score--) {
    recommendation.add(new Option(`${score} / 5`, String(score)));
  }
  recommendation.value = String(store.recommendation);
  recommendation.addEventListener("change", () => {
    const score = Number(recommendation.value);
    if (!Number.isInteger(score) || score < 1 || score > 5) return;
    const overrides = readRecommendationOverrides();
    overrides[store.id] = score;
    try {
      localStorage.setItem(recommendationOverridesKey, JSON.stringify(overrides));
    } catch {
      recommendation.value = String(store.recommendation);
      return;
    }
    store.recommendation = score;
    render();
  });
  detail.querySelector("[data-detail-tag-section]").hidden = !store.tags.length;
  detail.querySelector(".detail-tags").append(createTags(store.tags));
  detail.querySelector("[data-detail-note-section]").hidden = !store.note;
  detail.querySelector("[data-detail-note]").textContent = store.note;
  detail.querySelector(".prototype-notice").hidden = store.isDemo === false;
  detail.querySelector("[data-reposition-store]").addEventListener("click", () => startStorePositionPicker(store));
  const requestStatus = detail.querySelector("[data-store-request-status]");
  detail.querySelector("[data-export-store-request]").addEventListener("click", () => {
    exportStoreRequest(store, requestStatus);
  });
  elements.detailContent.replaceChildren(detail);

  for (const [url, label] of [[walkingUrl, "会社からの徒歩ルートを開く"], [mapsUrl, "Google マップで店舗を見る"]]) {
    if (!url) continue;
    const link = document.createElement("a");
    link.className = "outline-button map-external-link";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    elements.detailContent.append(link);
  }

  showDetailPanel("店舗詳細を閉じる");
}

function showDetailPanel(closeLabel) {
  elements.closeDetail.setAttribute("aria-label", closeLabel);
  elements.detailPanel.hidden = false;
  elements.detailBackdrop.hidden = false;
  document.body.style.overflow = "hidden";
  elements.closeDetail.focus();
}

function openStoreGroup(stores, trigger, sameBuilding) {
  state.lastFocusedElement = trigger;
  const heading = document.createElement("h2");
  heading.id = "detail-name";
  heading.textContent = `${sameBuilding ? "同じ建物の店舗" : "近くの店舗"} ${stores.length}件`;
  const list = document.createElement("ul");
  list.className = "map-group-list";
  for (const store of stores) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("strong");
    name.textContent = store.name;
    const facts = document.createElement("span");
    facts.textContent = `${store.genre} · ${formatBudget(store)} · 徒歩 ${store.walkMinutes} 分`;
    button.append(name, facts);
    button.addEventListener("click", () => selectStore(store.id, pinButtons.get(store.id) ?? trigger));
    item.append(button);
    list.append(item);
  }
  elements.detailContent.replaceChildren(heading, list);
  showDetailPanel("近くの店舗一覧を閉じる");
}

function readPinPositionOverrides() {
  try {
    const saved = JSON.parse(localStorage.getItem(pinPositionOverridesKey));
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, point]) =>
      Number.isFinite(point?.x) && point.x >= 0 && point.x <= 1 &&
      Number.isFinite(point?.y) && point.y >= 0 && point.y <= 1));
  } catch {
    return {};
  }
}

function isInsideMapRadius(point) {
  return Math.hypot((point.x - 0.5) * 1120, (point.y - 0.5) * 650) <= 300;
}

function savePinPositions(stores, point) {
  const overrides = readPinPositionOverrides();
  for (const store of stores) overrides[store.id] = point;
  localStorage.setItem(pinPositionOverridesKey, JSON.stringify(overrides));
}

function startStorePositionPicker(store) {
  const owner = `store-position:${store.id}`;
  const help = document.querySelector("#store-reposition-help");
  const status = document.querySelector("#map-position-status");
  closeDetail({ restoreFocus: false });
  setMobileView("map");
  help.hidden = false;
  mapPicker.start(owner, {
    position: store.mapPosition,
    helpId: help.id,
    message: `${store.name}の位置を地図上で指定してください。`,
    onEnd(point) {
      help.hidden = true;
      if (!point) {
        status.textContent = "位置の再指定を中止しました。";
        state.lastFocusedElement?.focus({ preventScroll: true });
        return;
      }
      if (!isInsideMapRadius(point)) {
        status.textContent = "点線の内側を指定してください。位置は変更されていません。";
        state.lastFocusedElement?.focus({ preventScroll: true });
        return;
      }
      try {
        savePinPositions([store], point);
        store.mapPosition = point;
        status.textContent = `${store.name}の位置を更新しました。`;
        refreshStores();
        state.lastFocusedElement = pinButtons.get(store.id) ?? state.lastFocusedElement;
        state.lastFocusedElement?.focus({ preventScroll: true });
      } catch {
        status.textContent = "位置を保存できませんでした。ブラウザの保存設定を確認してください。";
        state.lastFocusedElement?.focus({ preventScroll: true });
      }
    },
  });
}

function closeDetail({ restoreFocus = true, clearSelection = false } = {}) {
  const wasOpen = !elements.detailPanel.hidden;

  if (wasOpen) {
    elements.detailPanel.hidden = true;
    elements.detailBackdrop.hidden = true;
    document.body.style.overflow = "";
  }

  if (clearSelection) {
    state.selectedId = null;
    renderSelection();
  }

  if (wasOpen && restoreFocus && state.lastFocusedElement?.isConnected) {
    state.lastFocusedElement.focus();
  }
}

function renderStores(stores) {
  elements.storeList.replaceChildren();

  stores.forEach((store) => {
    const card = elements.storeCardTemplate.content.firstElementChild.cloneNode(true);
    const cardButton = card.querySelector(".store-card-button");
    card.dataset.storeCard = store.id;
    cardButton.dataset.storeId = store.id;
    const lunchSchedule = isLunchHours(store.lunchHours) ? store.lunchHours.schedule : "";
    const lunchLabel = lunchSchedule ? `、ランチ営業 ${lunchSchedule.replace(/\n/g, "、")}` : "";
    cardButton.setAttribute("aria-label", `${store.name}、予算${formatBudget(store)}、徒歩${store.walkMinutes}分${lunchLabel}。詳細を見る`);
    card.querySelector(".store-genre").textContent = store.genre;
    card.querySelector(".store-sample").hidden = store.isDemo === false;
    card.querySelector(".store-name").textContent = store.name;
    card.querySelector(".store-reason").textContent = store.reason;
    card.querySelector(".store-reason").hidden = !store.reason;
    card.querySelector(".store-price").textContent = formatBudget(store);
    card.querySelector(".store-walk").textContent = `徒歩 ${store.walkMinutes} 分`;
    card.querySelector(".store-recommendation").textContent = `★ ${store.recommendation}/5`;
    const lunchHours = card.querySelector(".store-lunch-hours");
    lunchHours.hidden = !lunchSchedule;
    if (lunchSchedule) lunchHours.textContent = `ランチ ${lunchSchedule}`;
    card.querySelector(".store-tags").append(createTags(store.tags.slice(0, 3)));
    card.querySelector(".store-tags").hidden = !store.tags.length;
    cardButton.addEventListener("click", () => selectStore(store.id, cardButton));
    elements.storeList.append(card);
  });

  renderMapPins(stores);
}

function renderMapPins(stores) {
  const frame = mapFrame.getBoundingClientRect();
  if (!frame.width || !frame.height) return;
  const world = mapWorld.getBoundingClientRect();
  const offsetX = world.left - frame.left;
  const offsetY = world.top - frame.top;
  const visibleStores = stores.filter(({ mapPosition }) => {
    const x = offsetX + mapPosition.x * world.width;
    const y = offsetY + mapPosition.y * world.height;
    return x >= 0 && x <= frame.width && y >= 0 && y <= frame.height;
  });
  const layout = layoutStorePins(visibleStores, world.width, world.height);
  for (const link of mapWorld.querySelectorAll("a.landmark-label")) {
    const box = link.getBoundingClientRect();
    link.tabIndex = box.right > frame.left && box.left < frame.right &&
      box.bottom > frame.top && box.top < frame.bottom ? 0 : -1;
  }
  const buttons = document.createDocumentFragment();
  const previousButtons = pinButtons;
  const focused = document.activeElement;
  pinButtons = new Map();

  for (const { stores: members, center, sameBuilding } of layout) {
    const [store] = members;
    const grouped = members.length > 1;
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = grouped ? "map-marker map-marker-group" : "map-marker";
    const canDrag = !grouped || sameBuilding;
    if (canDrag) marker.classList.add("map-marker-draggable");
    if (!grouped) marker.dataset.storeId = store.id;
    marker.style.left = `${center.x}px`;
    marker.style.top = `${center.y}px`;
    marker.setAttribute("aria-haspopup", "dialog");
    marker.setAttribute("aria-label", grouped
      ? `${sameBuilding ? "同じ建物の店舗" : "近くの店舗"} ${members.length}件を表示`
      : `${store.name}、${store.genre}、徒歩${store.walkMinutes}分`);
    if (grouped) {
      marker.classList.toggle("map-marker-nearby", !sameBuilding);
      const label = document.createElement("span");
      label.className = "map-marker-label";
      label.textContent = `${members.length}件`;
      marker.append(label);
    } else {
      const viewX = center.x + offsetX;
      marker.classList.toggle("map-marker-name-below", center.y + offsetY < 64);
      marker.classList.toggle("map-marker-name-align-left", viewX < 104);
      marker.classList.toggle("map-marker-name-align-right", frame.width - viewX < 104 && viewX >= 104);
      const name = document.createElement("span");
      name.className = "map-marker-name";
      name.setAttribute("aria-hidden", "true");
      name.textContent = store.name;
      marker.append(name);
    }
    marker.addEventListener("click", () => grouped
      ? openStoreGroup(members, marker, sameBuilding)
      : selectStore(store.id, marker));
    if (canDrag) {
      let drag = null;
      let suppressClick = false;
      marker.setAttribute("aria-description", "ドラッグして位置を調整できます。Shiftキーと矢印キーでも移動できます。");
      marker.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
        const rect = mapWorld.getBoundingClientRect();
        drag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          left: center.x,
          top: center.y,
          frame: rect,
          anchorOffsetX: center.x - (event.clientX - rect.left),
          anchorOffsetY: center.y - (event.clientY - rect.top),
          moved: false,
        };
        marker.setPointerCapture(event.pointerId);
        if (event.pointerType === "mouse") marker.classList.add("is-drag-held");
      });
      marker.addEventListener("pointermove", (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (event.pointerType === "mouse" && !(event.buttons & 1)) {
          finishDrag(event);
          return;
        }
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        marker.classList.add("is-dragging");
        const left = Math.max(0, Math.min(drag.frame.width, drag.left + dx));
        const top = Math.max(0, Math.min(drag.frame.height, drag.top + dy));
        marker.style.left = `${left}px`;
        marker.style.top = `${top}px`;
      });
      function finishDrag(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const currentDrag = drag;
        drag = null;
        marker.classList.remove("is-drag-held");
        if (!currentDrag.moved) return;
        suppressClick = true;
        marker.classList.remove("is-dragging");
        const rect = currentDrag.frame;
        const point = {
          x: Math.max(0, Math.min(1, (event.clientX - rect.left + currentDrag.anchorOffsetX) / rect.width)),
          y: Math.max(0, Math.min(1, (event.clientY - rect.top + currentDrag.anchorOffsetY) / rect.height)),
        };
        const status = document.querySelector("#map-position-status");
        if (!isInsideMapRadius(point)) {
          status.textContent = "点線の内側にドロップしてください。位置は変更されていません。";
          renderMapPins(stores);
          return;
        }
        try {
          savePinPositions(members, point);
          for (const member of members) member.mapPosition = point;
          status.textContent = `${grouped ? "同じ建物の店舗" : store.name}の位置を保存しました。`;
        } catch {
          status.textContent = "位置を保存できませんでした。ブラウザの保存設定を確認してください。";
        }
        renderMapPins(stores);
      }
      marker.addEventListener("pointerup", finishDrag);
      function cancelDrag(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const { moved } = drag;
        drag = null;
        marker.classList.remove("is-dragging", "is-drag-held");
        if (moved) renderMapPins(stores);
      }
      marker.addEventListener("pointercancel", cancelDrag);
      marker.addEventListener("lostpointercapture", cancelDrag);
      marker.addEventListener("click", (event) => {
        if (!suppressClick) return;
        suppressClick = false;
        event.stopImmediatePropagation();
      }, true);
      marker.addEventListener("keydown", (event) => {
        if (!event.shiftKey || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const step = event.altKey ? 0.001 : 0.005;
        const point = { ...store.mapPosition };
        if (event.key === "ArrowLeft") point.x -= step;
        if (event.key === "ArrowRight") point.x += step;
        if (event.key === "ArrowUp") point.y -= step;
        if (event.key === "ArrowDown") point.y += step;
        point.x = Math.max(0, Math.min(1, point.x));
        point.y = Math.max(0, Math.min(1, point.y));
        if (!isInsideMapRadius(point)) {
          document.querySelector("#map-position-status").textContent = "点線の内側に移動してください。位置は変更されていません。";
          return;
        }
        try {
          savePinPositions(members, point);
          for (const member of members) member.mapPosition = point;
          document.querySelector("#map-position-status").textContent = `${grouped ? "同じ建物の店舗" : store.name}の位置を保存しました。`;
          mapViewport.reveal(point);
          renderMapPins(stores);
        } catch {
          document.querySelector("#map-position-status").textContent = "位置を保存できませんでした。ブラウザの保存設定を確認してください。";
        }
      });
    }
    for (const member of members) pinButtons.set(member.id, marker);
    buttons.append(marker);

  }

  function replacement(button) {
    if (previousButtons.get(state.selectedId) === button && pinButtons.has(state.selectedId)) return pinButtons.get(state.selectedId);
    for (const [id, old] of previousButtons) {
      if (old === button && pinButtons.has(id)) return pinButtons.get(id);
    }
    return null;
  }

  const nextFocus = replacement(focused);
  state.lastFocusedElement = replacement(state.lastFocusedElement) ?? state.lastFocusedElement;
  elements.markerLayer.replaceChildren(buttons);
  nextFocus?.focus({ preventScroll: true });

  renderSelection();
}

function getActiveFilterLabels() {
  return [...document.querySelectorAll(".filter-chip input:checked")].map(
    (input) => input.nextElementSibling.textContent,
  );
}

function render() {
  const stores = getFilteredStores();
  const activeLabels = getActiveFilterLabels();
  const tagQuery = elements.tagSearch.value.trim();
  if (tagQuery) activeLabels.push(`タグ「${tagQuery}」`);
  const recommendationIsDefault = state.filters.recommendation.size === 2 &&
    state.filters.recommendation.has("4") && state.filters.recommendation.has("5");
  const hasFilters = state.filters.budget.size > 0 || state.filters.genre.size > 0 ||
    state.filters.walk.size > 0 || !recommendationIsDefault || Boolean(tagQuery);

  if (state.selectedId && !stores.some((store) => store.id === state.selectedId)) {
    closeDetail({ restoreFocus: false, clearSelection: true });
  }

  elements.resultCount.textContent = stores.length;
  elements.listCount.textContent = `${stores.length}件`;
  elements.clearFilters.disabled = !hasFilters;
  elements.activeFilterSummary.textContent = hasFilters
    ? activeLabels.length
      ? `選択中：${activeLabels.join("、")}（項目間は AND、同じ項目内は OR）`
      : "条件未選択：すべての候補を表示中"
    : "初期設定：おすすめ度4以上を表示中";
  elements.mapEmpty.hidden = stores.length > 0;
  elements.listEmpty.hidden = stores.length > 0;
  elements.storeList.hidden = stores.length === 0;
  renderStores(stores);
}

function clearFilters() {
  elements.tagSearch.value = "";
  elements.tagSuggestions.value = "";
  Object.values(state.filters).forEach((filterSet) => filterSet.clear());
  state.filters.recommendation.add("4");
  state.filters.recommendation.add("5");
  document.querySelectorAll(".filter-chip input").forEach((input) => {
    input.checked = input.closest('[data-filter-group="recommendation"]') !== null &&
      ["4", "5"].includes(input.value);
  });
  render();
}

function setMobileView(view) {
  if (view === "list") mapPicker.cancel();
  elements.exploreGrid.dataset.mobileView = view;
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
  if (view === "map") renderMapPins(getFilteredStores());
}

function refreshStores() {
  const positionOverrides = readPinPositionOverrides();
  const recommendationOverrides = readRecommendationOverrides();
  const seenMapsLinks = new Set();
  state.stores = [...bundledStores, ...readRegisteredStores()].filter((store) => {
    const mapsUrl = getGoogleMapsUrl(store.googleMapsUrl);
    if (mapsUrl && seenMapsLinks.has(mapsUrl)) return false;
    if (mapsUrl) seenMapsLinks.add(mapsUrl);
    return true;
  }).map((store) => ({
    ...store,
    mapPosition: positionOverrides[store.id] ?? store.mapPosition,
    recommendation: recommendationOverrides[store.id] ?? store.recommendation ?? 4,
  }));
  const tags = new Map();
  for (const store of state.stores) {
    for (const tag of store.tags) {
      const key = normalizeTagSearch(tag);
      if (key && !tags.has(key)) tags.set(key, tag.trim());
    }
  }
  const suggestions = [...tags.values()].sort((a, b) => a.localeCompare(b, "ja"));
  const chosenTag = elements.tagSuggestions.value;
  const prompt = suggestions.length ? "登録済みのタグから選ぶ" : "登録済みのタグがありません";
  elements.tagSuggestions.replaceChildren(new Option(prompt, ""), ...suggestions.map((tag) => new Option(tag, tag)));
  elements.tagSuggestions.value = suggestions.includes(chosenTag) ? chosenTag : "";
  elements.tagSuggestions.disabled = suggestions.length === 0;
  document.querySelector("#sample-badge").hidden = !state.stores.some((store) => store.isDemo !== false);
  render();
}

function bindEvents() {
  elements.tagSearch.addEventListener("input", () => {
    elements.tagSuggestions.value = "";
    render();
  });
  elements.tagSuggestions.addEventListener("change", () => {
    elements.tagSearch.value = elements.tagSuggestions.value;
    render();
  });
  document.querySelectorAll("[data-filter-group]").forEach((group) => {
    const filterName = group.dataset.filterGroup;
    group.addEventListener("change", (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.checked) {
        state.filters[filterName].add(input.value);
      } else {
        state.filters[filterName].delete(input.value);
      }
      render();
    });
  });

  elements.clearFilters.addEventListener("click", clearFilters);
  document.querySelectorAll("[data-clear-filters]").forEach((button) => {
    button.addEventListener("click", clearFilters);
  });

  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setMobileView(button.dataset.view));
  });

  elements.closeDetail.addEventListener("click", () => closeDetail());
  elements.detailBackdrop.addEventListener("click", () => closeDetail());

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.detailPanel.hidden) {
      closeDetail();
    }

    if (event.key === "Tab" && !elements.detailPanel.hidden) {
      const focusable = elements.detailPanel.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
}

async function init() {
  try {
    const response = await fetch("./data/stores.json");
    if (!response.ok) throw new Error(`店舗データを取得できませんでした (${response.status})`);
    bundledStores = await response.json();
  } catch (error) {
    document.querySelector("#store-add-status").textContent = "サンプル店舗を読み込めませんでした。";
    console.error(error);
  }
  refreshStores();
}

renderOfficeMap(mapFrame, document.querySelector("#map-status"));
initLandmarks(mapPicker);
let resizeFrame = 0;
function scheduleMapLayout() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    renderMapPins(getFilteredStores());
  });
}
new ResizeObserver(scheduleMapLayout).observe(mapFrame);
new MutationObserver(scheduleMapLayout).observe(document.querySelector("#landmark-layer"), { childList: true });
document.fonts.ready.then(scheduleMapLayout);
bindEvents();
initStoreRegistration(mapPicker, setMobileView, (store, requestExport) => {
  refreshStores();
  const status = document.querySelector("#store-add-status");
  if (requestExport) {
    exportStoreRequest(store, status);
    return;
  }
  const visible = getFilteredStores().some((item) => item.id === store.id);
  status.textContent = visible
    ? `「${store.name}」を追加しました。`
    : `「${store.name}」を追加しました。現在の絞り込み条件には一致しません。`;
}, refreshStores);
init();
