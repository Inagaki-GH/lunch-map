import { getStoreBudget, getRecommendedMenus, areRecommendedMenus,
  readStoreFields, initRecommendedMenuEditor } from "./store-fields.js";

const picker = document.querySelector("#stores");
const file = document.querySelector("#request");
const add = document.querySelector("#add");
const editor = document.querySelector("#editor");
const form = document.querySelector("#store-form");
const setMenus = initRecommendedMenuEditor(form);
const status = document.querySelector("#status");
const diff = document.querySelector("#diff");
const title = document.querySelector("#edit-title");
const save = form.querySelector("button[type=submit]");
const field = (name) => form.elements.namedItem(name);
const labels = {
  id: "店舗ID", name: "店舗名", genre: "ジャンル", budget: "予算", walkMinutes: "徒歩分数",
  recommendation: "おすすめ度", googleMapsUrl: "Google マップ", reason: "紹介文",
  note: "補足メモ", tags: "タグ", mapPosition: "地図位置", recommendedMenus: "おすすめメニュー",
  lunchHours: "ランチ営業", googleMapsPlaceId: "店舗のGoogleマップ Place ID",
};
let data;
let baseline = null;

function draft() {
  const values = new FormData(form);
  const value = (name) => values.get(name).trim();
  const number = (name) => value(name) === "" ? null : Number(value(name));
  const schedule = value("lunchSchedule");
  const sourceUrl = value("lunchSourceUrl");
  const checkedOn = value("lunchCheckedOn");
  return {
    id: value("id"), name: value("name"), genre: value("genre"),
    ...readStoreFields(values),
    walkMinutes: number("walkMinutes"), recommendation: number("recommendation"),
    googleMapsUrl: value("googleMapsUrl") || null, reason: value("reason"), note: value("note"),
    tags: value("tags").split("\n").map((tag) => tag.trim()).filter(Boolean),
    mapPosition: { x: number("x"), y: number("y") },
    lunchHours: schedule || sourceUrl || checkedOn ? { schedule, sourceUrl, checkedOn } : null,
    googleMapsPlaceId: value("googleMapsPlaceId") || null,
  };
}

function showDiff() {
  const store = draft();
  const display = (value) => value == null || value === "" ? "（空欄）" : typeof value === "string" ? value : JSON.stringify(value);
  const lines = Object.entries(labels).flatMap(([key, label]) => {
    const previous = baseline?.[key] ?? null;
    const next = store[key];
    if (JSON.stringify(previous) === JSON.stringify(next)) return [];
    return [baseline ? `${label}  ${display(previous)} → ${display(next)}` : `${label}  ${display(next)}`];
  });
  diff.textContent = lines.join("\n") || "変更はありません。";
  save.disabled = !lines.length;
}

function openStore(store, previous = null) {
  baseline = previous ? { ...previous, budget: getStoreBudget(previous), recommendedMenus: getRecommendedMenus(previous) } : null;
  picker.value = previous?.id ?? "";
  title.textContent = previous ? `${previous.name}を編集` : "店舗を追加";
  form.reset();
  for (const key of Object.keys(labels)) {
    if (["mapPosition", "tags", "budget", "recommendedMenus", "lunchHours"].includes(key)) continue;
    field(key).value = store[key] ?? "";
  }
  field("id").readOnly = Boolean(previous);
  const budget = getStoreBudget(store);
  field("budgetMin").value = budget.min ?? "";
  field("budgetMax").value = budget.max ?? "";
  setMenus(getRecommendedMenus(store));
  field("x").value = store.mapPosition?.x ?? "";
  field("y").value = store.mapPosition?.y ?? "";
  field("tags").value = (store.tags ?? []).join("\n");
  field("lunchSchedule").value = store.lunchHours?.schedule ?? "";
  field("lunchSourceUrl").value = store.lunchHours?.sourceUrl ?? "";
  field("lunchCheckedOn").value = store.lunchHours?.checkedOn ?? "";
  editor.hidden = false;
  showDiff();
}

function setData(next) {
  data = next;
  picker.replaceChildren(new Option("店舗を選択", ""), ...data.stores.map(({ name, id }) => new Option(name, id)));
  field("genre").replaceChildren(new Option("選択してください", ""), ...data.genres.map((genre) => new Option(genre, genre)));
}

function readStoreRequest(request) {
  const { formatVersion, operation, store } = request ?? {};
  if (formatVersion !== 2 || !store || typeof store.id !== "string") {
    throw new Error("店舗ごとの追加・更新リクエストを選んでください。");
  }
  const previous = data.stores.find(({ id }) => id === store.id);
  if (operation === "add") {
    if (previous) throw new Error("この店舗は登録済みです。一覧から選んでください。");
    const { id, name, genre, walkMinutes, reason, googleMapsUrl, recommendation, mapPosition } = store;
    const recommendedMenus = getRecommendedMenus(store);
    if (!areRecommendedMenus(recommendedMenus)) throw new Error("おすすめメニューの内容を確認してください。");
    openStore({ id, name, genre, budget: getStoreBudget(store), walkMinutes, reason,
      googleMapsUrl, recommendation, mapPosition, recommendedMenus });
    return;
  }
  if (operation !== "update" || !previous) throw new Error("更新対象の店舗が見つかりません。");
  const { changes } = store;
  const keys = Object.keys(changes ?? {});
  if (!keys.length || keys.some((key) => key !== "recommendation" && key !== "mapPosition")) {
    throw new Error("店舗のおすすめ度または登録位置を含むリクエストを選んでください。");
  }
  openStore({ ...previous, ...changes }, previous);
}

picker.addEventListener("change", () => {
  const store = data.stores.find(({ id }) => id === picker.value);
  status.textContent = "";
  if (store) openStore(store, store);
  else editor.hidden = true;
});

add.addEventListener("click", () => {
  status.textContent = "";
  openStore({ recommendation: 4 });
  field("id").focus();
});

file.addEventListener("change", async () => {
  const requestFile = file.files[0];
  if (!requestFile) return;
  file.value = "";
  try {
    if (requestFile.size > 32 * 1024) throw new Error("リクエストファイルが大きすぎます。");
    readStoreRequest(JSON.parse(await requestFile.text()));
    status.textContent = "リクエストを読み込みました。反映する内容を確認してください。";
  } catch (error) {
    status.textContent = `読み込みできませんでした。 ${error.message}`;
  }
});

form.addEventListener("input", showDiff);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const store = draft();
  if (save.disabled) return;
  const controls = [...form.elements, picker, file, add];
  controls.forEach((control) => { control.disabled = true; });
  status.textContent = "保存中です。";
  try {
    const response = await fetch("/api/stores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: baseline ? "update" : "add", revision: data.revision, store }),
    });
    const next = await response.json();
    if (!response.ok) throw new Error(next.error);
    setData(next);
    const saved = data.stores.find(({ id }) => id === store.id);
    openStore(saved, saved);
    status.textContent = `「${saved.name}」を共有用店舗ファイルに保存しました。`;
  } catch (error) {
    status.textContent = `保存できませんでした。 ${error.message}`;
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    showDiff();
  }
});

try {
  const response = await fetch("/api/stores");
  if (!response.ok) throw new Error();
  setData(await response.json());
  picker.disabled = file.disabled = add.disabled = false;
  status.textContent = "";
} catch {
  status.textContent = "共有用店舗ファイルを読み込めませんでした。";
}
