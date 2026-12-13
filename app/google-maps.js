export function isGoogleMapsPlaceId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);
}

export function getWalkingDirectionsUrl(origin, store) {
  const { name, googleMapsPlaceId } = store;
  if (!isGoogleMapsPlaceId(googleMapsPlaceId)) return null;
  const url = new URL("https://www.google.com/maps/dir/");
  url.search = new URLSearchParams({
    api: "1",
    origin: `${origin.latitude},${origin.longitude}`,
    destination: name,
    destination_place_id: googleMapsPlaceId,
    travelmode: "walking",
  }).toString();
  return url.href;
}

export function getGoogleMapsUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const mapsPath = url.pathname === "/maps" || url.pathname.startsWith("/maps/");
    const isGoogleMaps = (["google.com", "www.google.com", "www.google.co.jp"].includes(url.hostname) && mapsPath) ||
      (url.hostname === "maps.google.com" && (mapsPath || url.pathname === "/")) ||
      (url.hostname === "maps.app.goo.gl" && url.pathname.length > 1);
    return isGoogleMaps ? url.href : null;
  } catch {
    return null;
  }
}
