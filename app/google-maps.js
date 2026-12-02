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
