import { initMapColors } from "./map-colors.js";

export const officeMap = {
  latitude: 35.6466361,
  longitude: 139.7127498,
  radiusMeters: 300,
  widthMeters: 1120,
  heightMeters: 650,
};

function trace(ctx, lines) {
  ctx.beginPath();
  for (const points of lines) {
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(...points[i]);
    }
  }
}

function inkShade(color, strength) {
  const paperInk = [89, 69, 45];
  const channel = (offset, ink) => {
    const base = Number.parseInt(color.slice(offset, offset + 2), 16);
    return Math.round(base + (ink - base) * strength);
  };
  return `rgb(${paperInk.map((ink, i) => channel(i * 2 + 1, ink)).join(", ")})`;
}

function paintMap(ctx, map, colors) {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, officeMap.widthMeters, officeMap.heightMeters);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  function stroke(color, width, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
  }

  trace(ctx, map.parks);
  ctx.fillStyle = colors.parks;
  ctx.fill();
  stroke(inkShade(colors.parks, 0.32), 1.5);

  trace(ctx, map.river);
  stroke(inkShade(colors.river, 0.23), 17);
  stroke(colors.river, 14);

  trace(ctx, map.local);
  stroke(inkShade(colors.local, 0.34), 6);
  stroke(colors.local, 4.1);

  trace(ctx, map.rail);
  stroke(colors.rail, 4.2);
  stroke(colors.background, 1.4, [3, 5]);

  trace(ctx, map.main);
  stroke(inkShade(colors.main, 0.49), 13);
  stroke(colors.main, 10);
}

export async function renderOfficeMap(frame, status) {
  const { radiusMeters, widthMeters, heightMeters } = officeMap;
  frame.style.aspectRatio = `${widthMeters} / ${heightMeters}`;
  frame.querySelector("#map-radius").style.width = `${(2 * radiusMeters * 100) / widthMeters}%`;
  const canvas = frame.querySelector("canvas");
  canvas.width = widthMeters * 2;
  canvas.height = heightMeters * 2;

  let map;
  let ctx;
  let drawRequest = null;
  const readColors = initMapColors(frame, () => {
    if (!map || drawRequest !== null) return;
    drawRequest = requestAnimationFrame(() => {
      drawRequest = null;
      paintMap(ctx, map, readColors());
    });
  });

  try {
    const response = await fetch("./data/ebisu-map.json");
    if (!response.ok) throw new Error(`Map data request failed: ${response.status}`);
    ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable");
    map = await response.json();
    paintMap(ctx, map, readColors());
  } catch (error) {
    status.hidden = false;
    console.error(error);
  }
}
