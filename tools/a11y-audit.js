// In-page accessibility audit: accessible names, labels, headings, duplicate ids and WCAG AA
// text contrast (alpha backgrounds blended). Emoji glyphs show as false contrast positives.
// Run: node tools/shot.mjs <url> out.png --light|--dark --eval-file tools/a11y-audit.js
(() => {
  const name = (el) => (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") && document.getElementById(el.getAttribute("aria-labelledby"))?.textContent || el.textContent || el.getAttribute("title") || el.value || "").trim();
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const out = { lang: document.documentElement.lang || "MISSING" };
  out.unnamedButtons = [...document.querySelectorAll("button, [role=button]")].filter((b) => visible(b) && !name(b)).map((b) => b.outerHTML.slice(0, 120));
  out.unnamedLinks = [...document.querySelectorAll("a[href]")].filter((a) => visible(a) && !name(a) && !a.querySelector("img[alt]")).map((a) => a.outerHTML.slice(0, 120));
  out.unlabelledInputs = [...document.querySelectorAll("input, select, textarea")].filter((i) => visible(i) && i.type !== "hidden" && !i.labels?.length && !i.getAttribute("aria-label") && !i.getAttribute("aria-labelledby")).map((i) => i.outerHTML.slice(0, 120));
  out.imgsNoAlt = [...document.querySelectorAll("img:not([alt])")].length;
  const hs = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visible).map((h) => +h.tagName[1]);
  out.h1count = hs.filter((x) => x === 1).length;
  out.headingSkips = hs.map((h, i) => i && h - hs[i - 1] > 1 ? `h${hs[i - 1]}->h${h}` : null).filter(Boolean);
  out.dupIds = Object.entries([...document.querySelectorAll("[id]")].reduce((m, e) => (m[e.id] = (m[e.id] || 0) + 1, m), {})).filter(([, n]) => n > 1).map(([k]) => k);
  // contrast of body text and muted text
  const lum = (c) => { const p = rgba(c); const [r, g, b] = [p.r, p.g, p.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgba = (c) => { let v = (c.match(/[\d.]+/g) || []).map(Number); if (c.startsWith("color(srgb")) v = [v[0] * 255, v[1] * 255, v[2] * 255, ...(v.length > 3 ? [v[3]] : [])]; return { r: v[0] ?? 255, g: v[1] ?? 255, b: v[2] ?? 255, a: v.length > 3 ? v[3] : 1 }; };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c.a > 0) layers.push(c); if (c.a >= 1) break; }
    let base = layers.length && layers[layers.length - 1].a >= 1 ? layers.pop() : rgba(getComputedStyle(document.body).backgroundColor).a ? rgba(getComputedStyle(document.body).backgroundColor) : { r: 255, g: 255, b: 255, a: 1 };
    for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a), a: 1 };
    return `rgb(${base.r}, ${base.g}, ${base.b})`;
  };
  const low = [];
  for (const el of document.querySelectorAll("p, li, span, a, button, small, dd, dt, label, h1, h2, h3")) {
    if (!visible(el) || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const st = getComputedStyle(el); const L1 = lum(st.color), L2 = lum(bgOf(el));
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const big = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.6 && +st.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) low.push(`${ratio.toFixed(2)} ${el.tagName.toLowerCase()}.${[...el.classList].join(".")} "${el.textContent.trim().slice(0, 40)}"`);
  }
  out.lowContrast = [...new Set(low)].slice(0, 15);
  out.lowContrastCount = new Set(low).size;
  return out;
})()
