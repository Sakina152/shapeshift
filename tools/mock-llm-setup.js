// Init script for tools/shot.mjs --init-script: points this tab's agents at the local
// stand-in model from tools/mock-llm.mjs, with a dummy key, before the runtime boots.
// It uses the runtime's own per-tab setup slots (runtime/byok.js), as the settings panel does.
try {
  sessionStorage.setItem("nsweb-byok-tab-key", "mock-key-not-secret");
  sessionStorage.setItem("nsweb-byok-model", "mock");
  sessionStorage.setItem("nsweb-byok-router", "http://127.0.0.1:8099/v1");
} catch {}
