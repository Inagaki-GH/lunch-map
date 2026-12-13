import { officeMap } from "../office-map.js";
import { getGoogleMapsUrl, isGoogleMapsPlaceId } from "../google-maps.js";
import { getStoreBudget, isStoreBudget, getRecommendedMenus, areRecommendedMenus, isLunchHours } from "../store-fields.js";

export const allowedGenres = ["和食", "麺", "洋食", "アジア"];

export function validateStores(stores) {
  if (!Array.isArray(stores)) throw new Error("店舗データは配列にしてください。");

  const ids = new Set();
  const mapsLinks = new Set();
  for (const store of stores) {
    const { id, name, genre, walkMinutes, recommendation, reason, note, tags, mapPosition, coordinates, googleMapsUrl } = store;
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id) || ids.has(id)) {
      throw new Error("店舗IDが不正か重複しています。");
    }
    ids.add(id);
    if (typeof name !== "string" || !name.trim() || name.length > 80 || !allowedGenres.includes(genre)) {
      throw new Error(`${id}: 店舗名またはジャンルが不正です。`);
    }
    if (!isStoreBudget(getStoreBudget(store))) {
      throw new Error(`${id}: 予算の下限と上限は正の整数で、上限は下限以上にしてください。`);
    }
    if (!areRecommendedMenus(getRecommendedMenus(store))) {
      throw new Error(`${id}: おすすめメニューの名称・価格・紹介文を確認してください。`);
    }
    if (!Number.isSafeInteger(walkMinutes) || walkMinutes <= 0) {
      throw new Error(`${id}: 徒歩分数は正の整数にしてください。`);
    }
    if (!Number.isInteger(recommendation) || recommendation < 1 || recommendation > 5) {
      throw new Error(`${id}: おすすめ度は 1〜5 の整数にしてください。`);
    }
    if (typeof reason !== "string" || typeof note !== "string" ||
        !Array.isArray(tags) || tags.some((tag) => typeof tag !== "string" || !tag.trim())) {
      throw new Error(`${id}: 紹介文・補足メモ・タグが不正です。`);
    }
    const { x, y } = mapPosition ?? {};
    const distance = Math.hypot((x - 0.5) * officeMap.widthMeters, (y - 0.5) * officeMap.heightMeters);
    if (![x, y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1) ||
        distance > officeMap.radiusMeters) {
      throw new Error(`${id}: 店舗位置は会社から約300mの範囲内にしてください。`);
    }
    if (coordinates !== null) throw new Error(`${id}: coordinates は null にしてください。`);
    if (store.googleMapsPlaceId != null && !isGoogleMapsPlaceId(store.googleMapsPlaceId)) {
      throw new Error(`${id}: 徒歩ルートの目的地にはGoogleマップのPlace IDを入力してください。`);
    }
    if (store.lunchHours != null && !isLunchHours(store.lunchHours)) {
      throw new Error(`${id}: ランチ営業情報・HTTPSの出典リンク・確認日を入力してください。`);
    }
    if (googleMapsUrl != null) {
      const url = getGoogleMapsUrl(googleMapsUrl);
      if (!url || mapsLinks.has(url)) throw new Error(`${id}: Google マップのリンクが不正か重複しています。`);
      mapsLinks.add(url);
    }
  }
}
