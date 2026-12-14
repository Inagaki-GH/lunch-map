const clamp = (value) => Math.max(0, Math.min(1, value));
const offsets = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.017], ArrowDown: [0, 0.017] };

export function createMapPositionPicker(frame, world, reveal) {
  const button = frame.querySelector("#map-position-picker");
  const crosshair = frame.querySelector("#map-position-crosshair");
  const prompt = button.querySelector("span");
  const defaultPrompt = prompt.textContent;
  let active = null;
  let previewOwner = null;

  function preview(owner, position) {
    if (active && active.owner !== owner) return;
    if (!position && previewOwner !== owner) return;
    previewOwner = position ? owner : null;
    crosshair.hidden = !position;
    if (position) {
      crosshair.style.left = `${position.x * 100}%`;
      crosshair.style.top = `${position.y * 100}%`;
    }
  }

  function finish(position, restoreFocus) {
    if (!active) return;
    const { owner, onEnd } = active;
    active = null;
    button.hidden = true;
    prompt.textContent = defaultPrompt;
    preview(owner, null);
    onEnd(position, restoreFocus);
  }

  button.addEventListener("click", (event) => {
    if (!active) return;
    const rect = world.getBoundingClientRect();
    const position = event.detail === 0 ? active.cursor : {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
    finish(position, true);
  });

  button.addEventListener("keydown", (event) => {
    if (!active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      finish(null, true);
      return;
    }
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const [dx, dy] = offsets[event.key];
    const { x, y } = active.cursor;
    active.cursor = { x: clamp(x + dx), y: clamp(y + dy) };
    reveal(active.cursor);
    preview(active.owner, active.cursor);
  });

  return {
    start(owner, { position, helpId, onEnd, message = defaultPrompt }) {
      finish(null, false);
      active = { owner, cursor: position ?? { x: 0.5, y: 0.5 }, onEnd };
      prompt.textContent = message;
      button.setAttribute("aria-describedby", helpId);
      button.hidden = false;
      reveal(active.cursor);
      preview(owner, active.cursor);
      button.focus();
    },
    stop(owner) {
      if (active?.owner === owner) {
        active = null;
        button.hidden = true;
      }
      preview(owner, null);
    },
    cancel() { finish(null, false); },
    preview,
  };
}
