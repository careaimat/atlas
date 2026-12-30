/** Keeps a copy of the site in the browser so the map opens without a connection. */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      const { active } = await navigator.serviceWorker.ready;
      // Files fetched before the worker took over still need to be stored
      const urls = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((url) => url.startsWith(window.location.origin));
      active?.postMessage({ type: 'keep', urls: [window.location.pathname, ...urls] });
    } catch {
      // The site works the same without an offline copy
    }
  });
}
