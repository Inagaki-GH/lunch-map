import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { allowedGenres, validateStores } from "../app/scripts/store-data.mjs";
import { getRecommendedMenus, areRecommendedMenus } from "../app/store-fields.js";

const origin = "http://127.0.0.1:4175";
const host = new URL(origin).host;
const dataFile = new URL("../app/data/stores.json", import.meta.url);
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/admin.js", ["admin.js", "text/javascript"]],
  ["/store-fields.js", ["../app/store-fields.js", "text/javascript"]],
]);

function loadStores() {
  const source = readFileSync(dataFile, "utf8");
  const stores = JSON.parse(source);
  const revision = createHash("sha256").update(source).digest("hex");
  return { stores, revision, genres: allowedGenres };
}

function writeStores(stores) {
  const temporaryFile = new URL(`./.stores-${randomUUID()}.tmp`, dataFile);
  try {
    writeFileSync(temporaryFile, `${JSON.stringify(stores, null, 2)}\n`, { flag: "wx" });
    renameSync(temporaryFile, dataFile);
  } finally {
    rmSync(temporaryFile, { force: true });
  }
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32 * 1024) throw new Error("送信データが大きすぎます。");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const json = (status, value) => response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
  }).end(JSON.stringify(value));

  if (request.headers.host !== host) return json(403, { error: "ローカル管理画面から開いてください。" });

  const asset = assets.get(request.url);
  if (request.method === "GET" && asset) {
    const [filename, mime] = asset;
    return response.writeHead(200, { "Content-Type": `${mime}; charset=utf-8` })
      .end(readFileSync(new URL(filename, import.meta.url)));
  }

  if (request.url !== "/api/stores") return json(404, { error: "ページが見つかりません。" });

  if (request.method === "GET") {
    try {
      return json(200, loadStores());
    } catch {
      return json(500, { error: "店舗ファイルを読み込めませんでした。" });
    }
  }

  if (request.method !== "POST") return json(405, { error: "未対応の操作です。" });
  if (request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {
    return json(403, { error: "ローカル管理画面から保存してください。" });
  }

  let stores;
  try {
    const { operation, revision, store } = await readBody(request);
    const current = loadStores();
    if (revision !== current.revision) {
      return json(409, { error: "店舗ファイルが変更されました。再読み込みして確認してください。" });
    }
    const index = current.stores.findIndex(({ id }) => id === store?.id);
    if (operation === "add" && index !== -1) throw new Error("この店舗IDは登録済みです。");
    if (operation === "update" && index === -1) throw new Error("対象店舗が見つかりません。");
    if (operation !== "add" && operation !== "update") throw new Error("追加または更新を選んでください。");
    const { id, name, genre, budget, walkMinutes, recommendation, reason, note, tags,
      googleMapsUrl, mapPosition, lunchHours, googleMapsPlaceId } = store;
    const menus = getRecommendedMenus(store);
    if (!areRecommendedMenus(menus)) throw new Error("各おすすめメニューの名称・価格・紹介文を入力してください。");
    const record = {
      ...(current.stores[index] ?? { coordinates: null, isDemo: false }),
      id, name, genre, walkMinutes, recommendation, reason, note, tags, googleMapsUrl,
      budget: { min: budget?.min, max: budget?.max },
      recommendedMenus: menus.map(({ name, price, description }) => ({ name, price, description })),
      mapPosition: { x: mapPosition?.x, y: mapPosition?.y },
    };
    if (Object.hasOwn(store, "lunchHours")) {
      if (lunchHours == null) delete record.lunchHours;
      else record.lunchHours = {
        schedule: lunchHours.schedule, sourceUrl: lunchHours.sourceUrl, checkedOn: lunchHours.checkedOn,
      };
    }
    if (Object.hasOwn(store, "googleMapsPlaceId")) {
      if (googleMapsPlaceId == null) delete record.googleMapsPlaceId;
      else record.googleMapsPlaceId = googleMapsPlaceId;
    }
    delete record.routePosition;
    delete record.price;
    delete record.recommendedMenu;
    stores = [...current.stores];
    if (index === -1) stores.push(record);
    else stores[index] = record;
    validateStores(stores);
  } catch (error) {
    return json(400, { error: error.message });
  }

  try {
    writeStores(stores);
    return json(200, loadStores());
  } catch {
    return json(500, { error: "店舗ファイルの保存結果を確認できませんでした。再読み込みしてください。" });
  }
}).listen(Number(new URL(origin).port), "127.0.0.1", () => {
  console.log(`ひるどこ 店舗管理 ${origin}/`);
});
