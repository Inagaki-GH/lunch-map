export const pinSize = 44;
const gap = 3;
const baseLift = 16;

function centeredBox({ x, y }, size) {
  const half = size / 2;
  return { left: x - half, right: x + half, top: y - half, bottom: y + half };
}

function overlap(a, b) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

function groupStores(stores, width, height) {
  const byBuilding = new Map();
  for (const store of stores) {
    const key = store.buildingId ? `building:${store.buildingId}` : `store:${store.id}`;
    if (!byBuilding.has(key)) byBuilding.set(key, []);
    byBuilding.get(key).push({
      store,
      x: store.mapPosition.x * width,
      y: store.mapPosition.y * height,
    });
  }
  return [...byBuilding.values()].map((members) => {
    const anchor = {
      x: members.reduce((sum, member) => sum + member.x, 0) / members.length,
      y: members.reduce((sum, member) => sum + member.y, 0) / members.length,
    };
    return { anchor, stores: members.map(({ store }) => store) };
  });
}

export function layoutStorePins(stores, width, height, landmarks) {
  if (!width || !height) return [];
  const clamp = (value, size) => Math.max(pinSize / 2, Math.min(size - pinSize / 2, value));
  const clampPoint = ({ x, y }) => ({ x: clamp(x, width), y: clamp(y, height) });
  const groups = groupStores(stores, width, height);
  const occupied = [...landmarks];
  const score = (point) => occupied.reduce((total, box) => total + overlap(centeredBox(point, pinSize + gap), box), 0);

  function place(group, center) {
    group.center = center;
    occupied.push(centeredBox(center, pinSize));
  }

  for (const group of groups) {
    group.preferred = { x: group.anchor.x, y: group.anchor.y - baseLift };
    const initial = clampPoint(group.preferred);
    if (!score(initial)) place(group, initial);
  }

  for (const group of groups) {
    if (group.center) continue;
    let position = clampPoint(group.preferred);
    let best = score(position);
    // Try points in expanding rings so a pin stays as close to its origin as possible.
    for (let distance = 8; best > 0 && distance <= Math.hypot(width, height) + 8; distance += 8) {
      const steps = Math.ceil((Math.PI * 2 * distance) / 8);
      for (let i = 0; i < steps; i++) {
        const angle = (Math.PI * 2 * i) / steps;
        const candidate = clampPoint({
          x: group.preferred.x + Math.cos(angle) * distance,
          y: group.preferred.y + Math.sin(angle) * distance,
        });
        const current = score(candidate);
        if (current < best) {
          best = current;
          position = candidate;
          if (!best) break;
        }
      }
    }
    place(group, position);
  }

  return groups.map(({ stores, anchor, center, preferred }) => ({
    stores, anchor, center,
    displaced: Math.hypot(center.x - preferred.x, center.y - preferred.y) > 2,
  }));
}
