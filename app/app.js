import { renderOfficeMap } from "./office-map.js";
import { initLandmarks } from "./landmarks.js";
import { getGoogleMapsUrl } from "./google-maps.js";
import { createMapPositionPicker } from "./map-position.js";
import { initStoreRegistration, readRegisteredStores } from "./store-registration.js";
import { layoutStorePins, pinSize } from "./pin-layout.js";

const mapFrame = document.querySelector(".map-frame");
const mapPicker = createMapPositionPicker(mapFrame);
let bundledStores = [];
let pinButtons = new Map();

const state = {
  stores: [],
  filters: {
    budget: new Set(),
    genre: new Set(),
    walk: new Set(),
  },
  selectedId: null,
  lastFocusedElement: null,
};

const elements = {
  resultCount: document.querySelector("#result-count"),
  listCount: document.querySelector("#list-count"),
  storeList: document.querySelector("#store-list"),
  markerLayer: document.querySelector("#marker-layer"),
  leaderLayer: document.querySelector("#marker-leaders"),
  clearFilters: document.querySelector("#clear-filters"),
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

function matchesBucket(value, buckets, type) {
  if (buckets.size === 0) return true;

  if (type === "budget") {
    return (
      (buckets.has("under1000") && value <= 1000) ||
      (buckets.has("1001to1500") && value >= 1001 && value <= 1500) ||
      (buckets.has("over1500") && value >= 1501)
    );
  }

  return (
    (buckets.has("under5") && value <= 5) ||
    (buckets.has("6to10") && value >= 6 && value <= 10) ||
    (buckets.has("over10") && value >= 11)
  );
}

function getFilteredStores() {
  return state.stores.filter((store) => {
    const matchesBudget = matchesBucket(store.price, state.filters.budget, "budget");
    const matchesGenre = state.filters.genre.size === 0 || state.filters.genre.has(store.genre);
    const matchesWalk = matchesBucket(store.walkMinutes, state.filters.walk, "walk");
    return matchesBudget && matchesGenre && matchesWalk;
  });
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
  for (const button of new Set(pinButtons.values())) {
    if (button === currentPin) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
}

function openDetail(store) {
  const mapsUrl = getGoogleMapsUrl(store.googleMapsUrl);
  const detail = document.querySelector("#store-detail-template").content.cloneNode(true);
  detail.querySelector(".detail-genre").textContent = store.genre;
  detail.querySelector("#detail-name").textContent = store.name;
  detail.querySelector(".detail-lead").textContent = store.reason;
  detail.querySelector(".detail-lead").hidden = !store.reason;
  detail.querySelector("[data-detail-price]").textContent = `${currency.format(store.price)} 前後`;
  detail.querySelector("[data-detail-walk]").textContent = `徒歩 ${store.walkMinutes} 分`;
  detail.querySelector("[data-detail-tag-section]").hidden = !store.tags.length;
  detail.querySelector(".detail-tags").append(createTags(store.tags));
  detail.querySelector("[data-detail-note-section]").hidden = !store.note;
  detail.querySelector("[data-detail-note]").textContent = store.note;
  detail.querySelector(".prototype-notice").hidden = store.isDemo === false;
  elements.detailContent.replaceChildren(detail);

  if (mapsUrl) {
    const link = document.createElement("a");
    link.className = "outline-button map-external-link";
    link.href = mapsUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Google マップで店舗を見る";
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

function openStoreGroup(stores, trigger) {
  state.lastFocusedElement = trigger;
  const heading = document.createElement("h2");
  heading.id = "detail-name";
  heading.textContent = `近くの店舗 ${stores.length}件`;
  const list = document.createElement("ul");
  list.className = "map-group-list";
  for (const store of stores) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("strong");
    name.textContent = `${store.displayNumber}. ${store.name}`;
    const facts = document.createElement("span");
    facts.textContent = `${store.genre} · ${currency.format(store.price)} 前後 · 徒歩 ${store.walkMinutes} 分`;
    button.append(name, facts);
    button.addEventListener("click", () => selectStore(store.id, pinButtons.get(store.id) ?? trigger));
    item.append(button);
    list.append(item);
  }
  elements.detailContent.replaceChildren(heading, list);
  showDetailPanel("近くの店舗一覧を閉じる");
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
    const { displayNumber } = store;
    const card = elements.storeCardTemplate.content.firstElementChild.cloneNode(true);
    const cardButton = card.querySelector(".store-card-button");
    card.dataset.storeCard = store.id;
    cardButton.dataset.storeId = store.id;
    cardButton.setAttribute("aria-label", `${store.name}、${currency.format(store.price)}前後、徒歩${store.walkMinutes}分。詳細を見る`);
    card.querySelector(".store-index").textContent = displayNumber;
    card.querySelector(".store-genre").textContent = store.genre;
    card.querySelector(".store-sample").hidden = store.isDemo === false;
    card.querySelector(".store-name").textContent = store.name;
    card.querySelector(".store-reason").textContent = store.reason;
    card.querySelector(".store-reason").hidden = !store.reason;
    card.querySelector(".store-price").textContent = `${currency.format(store.price)} 前後`;
    card.querySelector(".store-walk").textContent = `徒歩 ${store.walkMinutes} 分`;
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
  const obstacles = [...mapFrame.querySelectorAll(".landmark-art, .landmark-label, .map-north")].map((element) => {
    const box = element.getBoundingClientRect();
    const isSprite = element.matches('.landmark-art:not([data-kind="other"])');
    const insetX = isSprite ? box.width * 0.18 : 0;
    const insetY = isSprite ? box.height * 0.08 : 0;
    return {
      left: box.left - frame.left + insetX, right: box.right - frame.left - insetX,
      top: box.top - frame.top + insetY, bottom: box.bottom - frame.top - insetY,
    };
  });
  const layout = layoutStorePins(stores, frame.width, frame.height, obstacles);
  const buttons = document.createDocumentFragment();
  const leaders = document.createDocumentFragment();
  const previousButtons = pinButtons;
  const focused = document.activeElement;
  pinButtons = new Map();

  for (const { stores: members, anchor, center, displaced } of layout) {
    const [store] = members;
    const grouped = members.length > 1;
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = grouped ? "map-marker map-marker-group" : "map-marker";
    if (!grouped) marker.dataset.storeId = store.id;
    marker.style.left = `${center.x}px`;
    marker.style.top = `${center.y}px`;
    marker.setAttribute("aria-haspopup", "dialog");
    marker.setAttribute("aria-label", grouped ? `近くの店舗 ${members.length}件を表示` : `${store.displayNumber}. ${store.name}、${store.genre}、徒歩${store.walkMinutes}分`);
    const label = document.createElement("span");
    label.className = "map-marker-label";
    label.textContent = grouped ? `${members.length}件` : store.displayNumber;
    marker.append(label);
    marker.addEventListener("click", () => grouped ? openStoreGroup(members, marker) : selectStore(store.id, marker));
    for (const member of members) pinButtons.set(member.id, marker);
    buttons.append(marker);

    if (displaced) {
      const line = document.createElement("span");
      const dx = center.x - anchor.x;
      const dy = center.y - anchor.y;
      line.className = "map-marker-leader";
      line.style.left = `${anchor.x}px`;
      line.style.top = `${anchor.y}px`;
      line.style.width = `${Math.hypot(dx, dy)}px`;
      line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      leaders.append(line);
    }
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
  elements.leaderLayer.replaceChildren(leaders);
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
  const hasFilters = activeLabels.length > 0;

  if (state.selectedId && !stores.some((store) => store.id === state.selectedId)) {
    closeDetail({ restoreFocus: false, clearSelection: true });
  }

  elements.resultCount.textContent = stores.length;
  elements.listCount.textContent = `${stores.length}件`;
  elements.clearFilters.disabled = !hasFilters;
  elements.activeFilterSummary.textContent = hasFilters
    ? `選択中：${activeLabels.join("、")}（項目間は AND、同じ項目内は OR）`
    : "条件未選択：すべての候補を表示中";
  elements.mapEmpty.hidden = stores.length > 0;
  elements.listEmpty.hidden = stores.length > 0;
  elements.storeList.hidden = stores.length === 0;
  renderStores(stores);
}

function clearFilters() {
  Object.values(state.filters).forEach((filterSet) => filterSet.clear());
  document.querySelectorAll(".filter-chip input").forEach((input) => {
    input.checked = false;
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
  const seenMapsLinks = new Set();
  state.stores = [...bundledStores, ...readRegisteredStores()].filter((store) => {
    const mapsUrl = getGoogleMapsUrl(store.googleMapsUrl);
    if (mapsUrl && seenMapsLinks.has(mapsUrl)) return false;
    if (mapsUrl) seenMapsLinks.add(mapsUrl);
    return true;
  }).map((store, index) => ({
    ...store,
    displayNumber: index + 1,
  }));
  document.querySelector("#sample-badge").hidden = !state.stores.some((store) => store.isDemo !== false);
  render();
}

function bindEvents() {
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
mapFrame.style.setProperty("--map-pin-size", `${pinSize}px`);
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
initStoreRegistration(mapPicker, setMobileView, (store) => {
  refreshStores();
  const visible = getFilteredStores().some((item) => item.id === store.id);
  document.querySelector("#store-add-status").textContent = visible
    ? `「${store.name}」を追加しました。`
    : `「${store.name}」を追加しました。現在の絞り込み条件には一致しません。`;
}, refreshStores);
init();
