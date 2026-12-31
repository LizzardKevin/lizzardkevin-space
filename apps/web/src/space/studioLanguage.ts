// The physical player draws its copy on textures. Wake it when the parent changes language.
export function setStudioLanguage(zh: boolean) {
  const lang = zh ? "zh" : "en";
  if (document.documentElement.lang === lang) return;
  document.documentElement.lang = lang;
  window.dispatchEvent(new Event("studio-language"));
}
