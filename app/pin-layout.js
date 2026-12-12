export const pinSize = 44;
const gap = 3;
const baseLift = 16;

function centeredBox({ x, y }, size) {
  const half = size / 2;
  return { left: x - half, right: x + half, top: y - half, bottom: y + half };
}

function labelBox(point, stores) {
  const grouped = stores.length > 1;
  const text = grouped ? `${stores.length}件` : String(stores[0].displayNumber ?? "");
  const width = Math.max(12, text.length * (grouped ? 7 : 8));
  return {
    left: point.x - width / 2,
    right: point.x + width / 2,
    top: point.y - 9,
    bottom: point.y + 9,
  };
}

function overlap(a, b) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

function groupStores(stores, width, height) {
  const byBuilding = new Map();
  for (const store of stores) {
    const positionKey = `${store.mapPosition.x}:${store.mapPosition.y}`;
    const key = store.buildingId
      ? `building:${store.buildingId}:${positionKey}`
      : `store:${store.id}`;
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
    const displayPosition = members[0].store.pinPosition;
    return { anchor, displayPosition, stores: members.map(({ store }) => store) };
  });
}

export function layoutStorePins(stores, width, height, landmarks) {
  if (!width || !height) return [];
  const clamp = (value, size) => Math.max(pinSize / 2, Math.min(size - pinSize / 2, value));
  const clampPoint = ({ x, y }) => ({ x: clamp(x, width), y: clamp(y, height) });
  const groups = groupStores(stores, width, height);
  const occupied = landmarks.map((box) => ({ type: "landmark", box }));
  const score = (point, group) => occupied.reduce((total, item) => {
    const candidate = item.type === "landmark"
      ? centeredBox(point, pinSize + gap)
      : labelBox(point, group.stores);
    return total + overlap(candidate, item.box);
  }, 0);

  function place(group, center) {
    group.center = center;
    occupied.push({ type: "label", box: labelBox(center, group.stores) });
  }

  for (const group of groups) {
    group.preferred = clampPoint(group.displayPosition
      ? { x: group.displayPosition.x * width, y: group.displayPosition.y * height }
      : { x: group.anchor.x, y: group.anchor.y - baseLift });
    if (group.displayPosition || !score(group.preferred, group)) place(group, group.preferred);
  }

  for (const group of groups) {
    if (group.center) continue;
    let position = clampPoint(group.preferred);
    let best = score(position, group);
    // Try points in expanding rings so a pin stays as close to its origin as possible.
    for (let distance = 8; best > 0 && distance <= Math.hypot(width, height) + 8; distance += 8) {
      const steps = Math.ceil((Math.PI * 2 * distance) / 8);
      for (let i = 0; i < steps; i++) {
        const angle = (Math.PI * 2 * i) / steps;
        const candidate = clampPoint({
          x: group.preferred.x + Math.cos(angle) * distance,
          y: group.preferred.y + Math.sin(angle) * distance,
        });
        const current = score(candidate, group);
        if (current < best) {
          best = current;
          position = candidate;
          if (!best) break;
        }
      }
    }
    place(group, position);
  }

  const parents = groups.map((_, index) => index);
  const find = (index) => parents[index] === index ? index : (parents[index] = find(parents[index]));
  const join = (left, right) => { parents[find(right)] = find(left); };

  for (let left = 0; left < groups.length; left++) {
    for (let right = left + 1; right < groups.length; right++) {
      const leftBox = labelBox(groups[left].center, groups[left].stores);
      const rightBox = labelBox(groups[right].center, groups[right].stores);
      if (overlap(leftBox, rightBox) > 0) {
        join(left, right);
      }
    }
  }

  const mergedGroups = new Map();
  groups.forEach((group, index) => {
    const root = find(index);
    if (!mergedGroups.has(root)) mergedGroups.set(root, { stores: [], anchors: [], centers: [] });
    const merged = mergedGroups.get(root);
    merged.stores.push(...group.stores);
    merged.anchors.push(group.anchor);
    merged.centers.push(group.center);
  });

  return [...mergedGroups.values()].map(({ stores: members, anchors: memberAnchors, centers: memberCenters }) => {
    const mean = (points, axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length;
    const anchor = { x: mean(memberAnchors, "x"), y: mean(memberAnchors, "y") };
    const center = { x: mean(memberCenters, "x"), y: mean(memberCenters, "y") };
    const preferred = { x: anchor.x, y: anchor.y - baseLift };
    return {
      stores: members,
      anchor,
      center,
      displaced: Math.hypot(center.x - preferred.x, center.y - preferred.y) > 2,
    };
  });
}
