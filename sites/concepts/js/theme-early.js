// Apply a saved light or dark choice before the page paints. A classic (not module)
// script in <head>, so it runs before first paint; a file rather than inline, so the
// page's Content-Security-Policy can keep script-src 'self'.
try {
  const saved = localStorage.getItem("concepts-theme");
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
} catch (error) { /* storage blocked: follow the system */ }
