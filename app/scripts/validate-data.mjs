import { readFile } from "node:fs/promises";
import { officeMap } from "../office-map.js";
import { getGoogleMapsUrl } from "../google-maps.js";

const dataUrl = new URL("../data/stores.json", import.meta.url);
const stores = JSON.parse(await readFile(dataUrl, "utf8"));
const ids = new Set();
const allowedGenres = new Set(["和食", "麺", "洋食", "アジア"]);

if (!Array.isArray(stores) || stores.length < 5 || stores.length > 10) {
  throw new Error("店舗データは 5〜10 件の配列にしてください。");
}

for (const store of stores) {
  const requiredStrings = ["id", "name", "genre", "reason", "note"];
  requiredStrings.forEach((field) => {
    if (typeof store[field] !== "string" || !store[field].trim()) {
      throw new Error(`${store.id ?? "unknown"}: ${field} が不正です。`);
    }
  });

  if (ids.has(store.id)) throw new Error(`店舗 ID が重複しています: ${store.id}`);
  ids.add(store.id);
  if (!allowedGenres.has(store.genre)) throw new Error(`${store.id}: 未対応ジャンルです。`);
  if (!Number.isFinite(store.price) || store.price <= 0) throw new Error(`${store.id}: price が不正です。`);
  if (!Number.isInteger(store.walkMinutes) || store.walkMinutes <= 0) throw new Error(`${store.id}: walkMinutes が不正です。`);
  if (!Array.isArray(store.tags) || store.tags.length === 0) throw new Error(`${store.id}: tags が不正です。`);

  for (const axis of ["x", "y"]) {
    if (!Number.isFinite(store.mapPosition?.[axis]) || store.mapPosition[axis] < 0 || store.mapPosition[axis] > 1) {
      throw new Error(`${store.id}: mapPosition.${axis} は 0〜1 にしてください。`);
    }
  }

  const offsetX = (store.mapPosition.x - 0.5) * officeMap.widthMeters;
  const offsetY = (store.mapPosition.y - 0.5) * officeMap.heightMeters;
  if (Math.hypot(offsetX, offsetY) > officeMap.radiusMeters) {
    throw new Error(`${store.id}: モック用のピンを会社の半径300m以内に置いてください。`);
  }

  if (store.coordinates !== null) {
    throw new Error(`${store.id}: 初期モックの実座標は null にしてください。`);
  }
  if (store.googleMapsUrl != null && !getGoogleMapsUrl(store.googleMapsUrl)) {
    throw new Error(`${store.id}: Google マップの共有リンクを指定してください。`);
  }
}

console.log(`店舗データ検証 OK: ${stores.length} 件`);
