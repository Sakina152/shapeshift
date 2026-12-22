// End-to-end: a typed goal goes through the real runtime and network to a reshaped page.
// Needs the docs on 8090 and the stand-in model: node tools/mock-llm.mjs --delay 4000
// Run: node tools/shot.mjs http://127.0.0.1:8090/ out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-goal.browser.js
(async () => {
  const t0 = Date.now();
  document.querySelector("#goal-input").value = "I know Python, I'm on Windows, I want my site live today.";
  document.querySelector("#goal-form").requestSubmit();
  const deadline = Date.now() + 100000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
    const bubbles = [...document.querySelectorAll("#ns-msgs .bot, #ns-msgs [class*=bot]")];
    const busy = document.querySelector("#ns-send")?.disabled;
    const st = document.querySelector("#goal-status")?.textContent || "";
    if (Date.now() - t0 > 5000 && !st.includes("…") && !st.includes("...")) break;
  }
  return {
    seconds: Math.round((Date.now() - t0) / 1000),
    changes: document.querySelector("#shape-count")?.textContent,
    first: [...document.querySelectorAll("#content > .doc-section")].slice(0, 3).map((s) => s.id).join(),
    status: document.querySelector("#goal-status")?.textContent.slice(0, 200),
    lastMsg: [...document.querySelectorAll("#ns-msgs > *")].slice(-1)[0]?.textContent.slice(0, 300),
  };
})()
