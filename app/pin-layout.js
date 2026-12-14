import { officeMap } from "./office-map.js";

const dotHitRadius = 12;
const badgeHitRadius = 16;
const maxGroupSpanMeters = 45;

function distanceMeters(a, b) {
  return Math.hypot(
    (a.x - b.x) * officeMap.widthMeters,
    (a.y - b.y) * officeMap.heightMeters,
  );
}

export function layoutStorePins(stores, width, height) {
  const buildings = new Map();
  for (const store of stores) {
    const { x, y } = store.mapPosition;
    const key = store.buildingId ? `building:${store.buildingId}:${x}:${y}` : `store:${store.id}`;
    if (!buildings.has(key)) buildings.set(key, []);
    buildings.get(key).push(store);
  }

  function makePin(members, sameBuilding = members.length > 1) {
    const x = members.reduce((sum, store) => sum + store.mapPosition.x, 0) / members.length;
    const y = members.reduce((sum, store) => sum + store.mapPosition.y, 0) / members.length;
    return { stores: members, center: { x: x * width, y: y * height }, sameBuilding };
  }

  const pins = [...buildings.values()].map((members) => makePin(members));
  while (true) {
    let closest = null;
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const a = pins[i], b = pins[j];
        const radius = (pin) => pin.stores.length > 1 ? badgeHitRadius : dotHitRadius;
        const distance = Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y);
        if (distance >= radius(a) + radius(b) || (closest && distance >= closest.distance)) continue;
        // Keep stores separate if merging would link distant points through a chain.
        const near = a.stores.every((left) => b.stores.every((right) =>
          distanceMeters(left.mapPosition, right.mapPosition) <= maxGroupSpanMeters));
        if (near) closest = { i, j, distance };
      }
    }
    if (!closest) break;
    const { i, j } = closest;
    pins[i] = makePin([...pins[i].stores, ...pins[j].stores], false);
    pins.splice(j, 1);
  }
  return pins;
}
