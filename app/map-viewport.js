const zoomStops = [1, 1.5, 2, 3];
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function clampZoom(scale) {
  return Math.min(zoomStops.at(-1), Math.max(zoomStops[0], scale));
}

function touchSpan(first, second) {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    distance: Math.hypot(second.x - first.x, second.y - first.y),
  };
}

export function createMapViewport(frame, world, onChange) {
  const controls = frame.parentElement.querySelector(".map-zoom");
  const zoomIn = controls.querySelector("[data-zoom-in]");
  const zoomOut = controls.querySelector("[data-zoom-out]");
  const reset = controls.querySelector("[data-zoom-reset]");
  const slider = controls.querySelector("#map-zoom-level");
  const output = controls.querySelector("output");
  let scale = 1;
  let center = { x: 0.5, y: 0.5 };
  let pan = null;
  const touches = new Map();
  let pinch = null;
  let safariGesture = null;

  function update(nextScale, nextCenter) {
    const margin = 0.5 / nextScale;
    const clamp = (value) => Math.max(margin, Math.min(1 - margin, value));
    const x = clamp(nextCenter.x);
    const y = clamp(nextCenter.y);
    if (nextScale === scale && x === center.x && y === center.y) return;
    const changedScale = scale !== nextScale;
    scale = nextScale;
    center = { x, y };
    world.style.width = `${scale * 100}%`;
    world.style.height = `${scale * 100}%`;
    world.style.left = `${(0.5 - center.x * scale) * 100}%`;
    world.style.top = `${(0.5 - center.y * scale) * 100}%`;
    if (changedScale) {
      const focused = document.activeElement;
      const percent = Math.round(scale * 100);
      frame.classList.toggle("is-zoomed", scale > 1);
      slider.value = percent;
      slider.setAttribute("aria-valuetext", `${percent}%`);
      output.value = `${percent}%`;
      zoomIn.disabled = scale === zoomStops.at(-1);
      zoomOut.disabled = reset.disabled = scale === zoomStops[0];
      if (focused === zoomIn && zoomIn.disabled) zoomOut.focus({ preventScroll: true });
      if ((focused === reset || focused === zoomOut) && zoomOut.disabled) zoomIn.focus({ preventScroll: true });
    }
    onChange();
  }

  function viewOffset(clientX, clientY) {
    const rect = frame.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / rect.width - 0.5,
      y: (clientY - rect.top) / rect.height - 0.5,
    };
  }

  function startZoom(x, y) {
    const offset = viewOffset(x, y);
    return {
      scale,
      anchor: { x: center.x + offset.x / scale, y: center.y + offset.y / scale },
    };
  }

  function zoomAt(start, factor, x, y) {
    const nextScale = clampZoom(start.scale * factor);
    const offset = viewOffset(x, y);
    update(nextScale, {
      x: start.anchor.x - offset.x / nextScale,
      y: start.anchor.y - offset.y / nextScale,
    });
  }

  zoomIn.addEventListener("click", () => {
    const next = zoomStops.find((stop) => stop > slider.valueAsNumber / 100);
    update(next ?? zoomStops.at(-1), center);
  });
  zoomOut.addEventListener("click", () => {
    const next = zoomStops.findLast((stop) => stop < slider.valueAsNumber / 100);
    update(next ?? zoomStops[0], center);
  });
  reset.addEventListener("click", () => update(1, { x: 0.5, y: 0.5 }));
  slider.addEventListener("input", () => update(slider.valueAsNumber / 100, center));

  frame.addEventListener("wheel", (event) => {
    // A plain wheel event can also be a two-finger scroll on a trackpad.
    if (safariGesture || !event.ctrlKey) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
    if (!event.deltaY || !event.cancelable) return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * unit * 0.002);
    zoomAt(startZoom(event.clientX, event.clientY), factor, event.clientX, event.clientY);
  }, { passive: false });

  // Safari can report trackpad pinch separately from wheel and touch pointers.
  frame.addEventListener("gesturestart", (event) => {
    event.preventDefault();
    if (!touches.size) safariGesture = startZoom(event.clientX, event.clientY);
  });
  frame.addEventListener("gesturechange", (event) => {
    event.preventDefault();
    if (safariGesture && !touches.size) zoomAt(safariGesture, event.scale, event.clientX, event.clientY);
  });
  frame.addEventListener("gestureend", () => { safariGesture = null; });

  frame.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size > 1) {
        if (touches.size === 2) {
          const [first, second] = touches.keys();
          const span = touchSpan(touches.get(first), touches.get(second));
          pinch = { first, second, distance: Math.max(1, span.distance), start: startZoom(span.x, span.y) };
          pan = null;
          frame.classList.remove("is-panning");
          frame.setPointerCapture(first);
        }
        frame.setPointerCapture(event.pointerId);
        return;
      }
    }
    if (pan || !event.isPrimary || event.button !== 0 || event.target.closest("button, a")) return;
    if (event.pointerType === "mouse") frame.focus({ preventScroll: true });
    if (scale === 1) return;
    const { width, height } = world.getBoundingClientRect();
    if (!width || !height) return;
    pan = { id: event.pointerId, x: event.clientX, y: event.clientY, center, width, height };
    frame.setPointerCapture(event.pointerId);
    frame.classList.add("is-panning");
  });

  frame.addEventListener("pointermove", (event) => {
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch) {
        const first = touches.get(pinch.first);
        const second = touches.get(pinch.second);
        if (first && second) {
          const span = touchSpan(first, second);
          zoomAt(pinch.start, span.distance / pinch.distance, span.x, span.y);
        }
        return;
      }
    }
    if (event.pointerId !== pan?.id) return;
    update(scale, {
      x: pan.center.x - (event.clientX - pan.x) / pan.width,
      y: pan.center.y - (event.clientY - pan.y) / pan.height,
    });
  });

  function stopPointer(event) {
    if (event.type === "lostpointercapture" && event.target !== frame) return;
    if (touches.delete(event.pointerId) && !touches.size) pinch = null;
    if (event.pointerId !== pan?.id) return;
    pan = null;
    frame.classList.remove("is-panning");
  }
  frame.addEventListener("pointerup", stopPointer);
  frame.addEventListener("pointercancel", stopPointer);
  frame.addEventListener("lostpointercapture", stopPointer);

  frame.addEventListener("keydown", (event) => {
    if (scale === 1 || event.target !== frame || !Object.hasOwn(arrows, event.key)) return;
    event.preventDefault();
    const [dx, dy] = arrows[event.key];
    const step = 0.2 / scale;
    update(scale, { x: center.x + dx * step, y: center.y + dy * step });
  });

  return {
    reveal(position) {
      if (scale === 1) return;
      const visibleMargin = 0.43 / scale;
      if (Math.abs(position.x - center.x) > visibleMargin ||
          Math.abs(position.y - center.y) > visibleMargin) update(scale, position);
    },
  };
}
