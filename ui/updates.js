// Settings > Updates and the "Restart to update" button. Updates.cs does the work.
let updateState = null;
function updateMessage(state) {
  updateState = state;
  let restart = $("#updateReady");
  if (state.ready && !restart) {
    $("header .avatar").insertAdjacentHTML("beforebegin", '<button id="updateReady" title="Nexus closes, updates and opens again">Restart to update</button>');
    $("#updateReady").onclick = () => { settings("Updates"); launcher("updateInstall"); };
  } else if (!state.ready && restart) restart.remove();
  if (modal.open && $("#updates")) $("#updates").replaceChildren(...updateContent());
}
function updateLine(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function updateButton(text, op, detail) {
  const node = updateLine("button", text);
  node.onclick = () => launcher(op, detail);
  node.disabled = updateState.busy;
  return node;
}
function updateContent() {
  const s = updateState;
  if (!s) return [updateLine("p", "Loading…")];
  if (!s.installed) return [updateLine("p", "This copy of Nexus was not installed with Nexus-Setup.exe, so it does not update itself.")];
  const parts = [updateLine("h3", "Nexus build " + s.build)];
  if (s.ready) parts.push(updateLine("p", `Build ${s.ready} is downloaded. It installs when you next open Nexus, or while Nexus sits in the tray and no game is running.`));
  if (s.status) {
    const status = updateLine("p", s.status);
    status.setAttribute("role", "status");
    parts.push(status);
  }
  const row = document.createElement("div");
  row.className = "updateActions";
  if (s.blocked) row.append(updateButton(s.blocked === "updateBack" ? "Go back anyway" : "Update anyway", s.blocked, {draft: "anyway"}));
  else if (s.ready) row.append(updateButton("Restart to update", "updateInstall"));
  row.append(updateButton("Check now", "updateCheck"));
  if (s.previous) row.append(updateButton(`Go back to build ${s.previous}`, "updateBack"));
  parts.push(row);
  return parts;
}
function updateSettings() {
  launcher("update");
  setTimeout(() => $("#updates")?.replaceChildren(...updateContent()));
  return '<div id="updates"></div>';
}
