/** Each entry loads just its own input and camera bridge. */
export function studioUrl(touch: boolean) {
  return import.meta.env.BASE_URL + (touch ? "studio/touch.html" : "studio/index.html");
}
