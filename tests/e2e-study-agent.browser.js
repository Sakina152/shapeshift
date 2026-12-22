// End-to-end: My Study Agent asks Shapeshift Docs across origins (consent card, Allow),
// gets a shaped link, then saves it to the study plan.
// Needs docs on 8090, my-agent on [::1]:8092 and node tools/mock-llm.mjs --delay 3000.
// Run: node tools/shot.mjs "http://[::1]:8092/" out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-study-agent.browser.js
(async () => {
  const { Store } = await import("/js/store.js");
  Store.saveProfile({ code_language: "python", os: "windows", experience: "new", goal: "Add a partner site", display_name: "Riya" });
  const t0 = Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const lastBot = () => [...document.querySelectorAll("#ns-msgs > *")].slice(-1)[0]?.textContent ?? "";
  const busy = () => document.querySelector("#ns-send")?.disabled;
  const waitTurn = async (limitMs, done) => {
    const end = Date.now() + limitMs;
    let consent = 0;
    await sleep(1500);
    while (Date.now() < end) {
      const allow = document.querySelector('.ns-consent-actions button[data-d="allow"]');
      if (allow) { consent++; allow.click(); }
      if (done.test(lastBot())) break;
      await sleep(700);
    }
    return consent;
  };
  document.querySelector("#ask-partner").click();
  const consents = await waitTurn(100000, /study plan\?|did not answer|Error/i);
  const answer = lastBot();
  const askSeconds = Math.round((Date.now() - t0) / 1000);
  document.querySelector("#ns-input").value = "save it";
  document.querySelector("#ns-send").click();
  await waitTurn(60000, /Saved|Error|could not/i);
  const plan = Store.plan ? Store.plan() : null;
  return {
    askSeconds,
    consentCardsClicked: consents,
    answer: answer.slice(0, 300),
    shapedLink: [...document.querySelectorAll('#ns-msgs a[href*="shape=1"]')].map((a) => a.href)[0] || "",
    linkLabel: document.querySelector('#ns-msgs a[href*="shape=1"]')?.textContent || "",
    nameLeaked: /Riya/.test(answer),
    saved: lastBot().slice(0, 120),
    planItems: plan?.length ?? document.querySelectorAll("#plan-list li, .plan-item").length,
  };
})()
