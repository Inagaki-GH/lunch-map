import { readFile } from "node:fs/promises";
import { validateStores } from "./store-data.mjs";

const dataUrl = new URL("../data/stores.json", import.meta.url);
const stores = JSON.parse(await readFile(dataUrl, "utf8"));
validateStores(stores);
console.log(`店舗データ検証 OK: ${stores.length} 件`);
