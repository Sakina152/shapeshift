// In-page test for js/webmcp.js with a stand-in model context. Run: node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/webmcp.browser.js
(async () => {
  const { registerWebMcp } = await import("/js/webmcp.js");
  const tools = {};
  const names = registerWebMcp({ registerTool: (t) => { tools[t.name] = t; } });
  const out = [];
  out.push(["13 tools (every action but send_feedback)", names.length === 13 && !tools.send_feedback, names.length]);
  out.push(["reads are readOnly", tools.get_page_state.annotations.readOnlyHint === true && tools.move_sections_first.annotations.readOnlyHint === false]);
  const st = JSON.parse((await tools.get_page_state.execute({})).content[0].text);
  out.push(["state via WebMCP", st.sections.length === 14]);
  const mv = JSON.parse((await tools.move_sections_first.execute({ section_ids: ["testing"], reason: "via WebMCP" })).content[0].text);
  out.push(["write via WebMCP", mv.ok === true && document.querySelector("#content > .doc-section").id === "testing", JSON.stringify(mv)]);
  const bad = JSON.parse((await tools.move_sections_first.execute({ section_ids: ["nope"], reason: "x" })).content[0].text);
  out.push(["refusal via WebMCP", bad.ok === false]);
  return out;
})()
