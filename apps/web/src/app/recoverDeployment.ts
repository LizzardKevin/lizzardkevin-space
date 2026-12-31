// A visitor can open a lazy view after Pages has replaced its hashed file.
// Revalidate that exact work URL. Leave ordinary network errors to the app.
export async function recoverDeployment() {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (!current) return;
  try {
    const url = location.href;
    const response = await fetch(url, { cache: "reload" });
    if (!response.ok || url !== location.href) return;
    const html = new DOMParser().parseFromString(await response.text(), "text/html");
    const next = html.querySelector('script[type="module"][src]')?.getAttribute("src");
    if (!next || url !== location.href) return;
    const entry = new URL(next, response.url);
    if (entry.origin !== location.origin || entry.href === current.src) return;
    const key = "space:updated-entry";
    if (sessionStorage.getItem(key) === entry.href) return;
    sessionStorage.setItem(key, entry.href);
    location.reload();
  } catch {
    // A failed version check is not evidence that the site changed.
  }
}
