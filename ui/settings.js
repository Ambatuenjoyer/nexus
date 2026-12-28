// The Settings dialog and the profile menu behind the round button in the top bar.
let settingsTab = "Appearance";
const settingsIcons = {Appearance: "palette", Library: "library", Accounts: "link", Server: "server", Updates: "download"};
function settingSwitch(title, hint, checked, change) {
  return `<label class="setting"><span>${title}${hint ? `<small>${hint}</small>` : ""}</span><input type="checkbox" ${checked ? "checked" : ""} onchange="${change}"></label>`;
}
function settingSelect(title, values, chosen, change) {
  return `<label class="setting"><span>${title}</span><select onchange="${change}">${options(values, chosen)}</select></label>`;
}
function setPreference(key, value) {
  prefs[key] = value;
  save();
  nav();
}
function setTheme(name) {
  theme(name);
  nav();
  settings("Appearance");
}
function appearanceSettings() {
  return settingSelect("Theme", [...(hybrid ? ["Luma"] : []), "Dark", "Light", "OLED"], prefs.theme, "setTheme(this.value)") +
    (hybrid ? settingSelect("Library density", ["Compact", "Balanced", "Spacious"], prefs.density, "setPreference('density',this.value)") : "") +
    [
      ["adaptive", "Match game accent colors", "Each game page gets its own accent."],
      ["backdrop", "Blurred game artwork", "A soft glow of the artwork behind the page."],
      ["effects", "Interface motion", hybrid ? "Always off while a game is being recorded." : ""],
      // The Luma theme has no layer for the particles.
      ...(prefs.theme === "Luma" ? [] : [["particles", "Floating particles", ""]]),
    ].map(([key, title, hint]) => settingSwitch(title, hint, prefs[key], `setPreference('${key}',this.checked)`)).join("") +
    '<p class="quiet">Changes are saved on this device.</p>';
}
function librarySettings() {
  return settingSwitch("Record detected games automatically", "Playtime, FPS and PC readings for Activity and My stats.", prefs.autoRecord !== false, "setAutoRecord(this.checked)") +
    (window.nexusFindSaves ? settingSwitch("Back up game saves automatically", "Nexus finds the saves of a recorded game and copies them to your server when you close it.", prefs.autoSaves !== false, "setPreference('autoSaves',this.checked)") : "") +
    libraryInactivitySetting();
}
function settings(t = settingsTab) {
  const tabs = ["Appearance", ...(window.launcher ? ["Library", "Accounts"] : []), "Server", ...(window.launcher ? ["Updates"] : [])];
  if (!tabs.includes(t) && t !== "Accounts") t = "Appearance";
  const focused = modal.contains(document.activeElement) ? document.activeElement.id : "";
  const scroll = settingsTab === t && $(".settingsBody")?.scrollTop || 0;
  settingsTab = t;
  show('<div class="settings"><div class="settingsTabs"><h2>Settings</h2>' +
    tabs.map((name) => `<button id="settings${name}" class="${name === t ? "active" : ""}" ${name === t ? 'aria-current="true"' : ""} onclick="settings('${name}')">${icon(settingsIcons[name])}${name}</button>`).join("") +
    `</div><section class="settingsPane" aria-label="${t}"><h3>${t}</h3><div class="settingsBody">` +
    (t === "Appearance" ? appearanceSettings() :
      t === "Library" ? librarySettings() :
      t === "Accounts" ? accountSettings() :
      t === "Updates" ? updateSettings() :
      window.nexusHomeServer ? homeServerSettings() : "<p>The Windows launcher connects to your server here. This preview works offline.</p>") +
    "</div></section></div>");
  if (t === "Accounts") paintAccountSettings();
  // Connect and Disconnect take each other's place.
  const target = focused && (document.getElementById(focused) || document.getElementById(focused.replace("disconnect", "action")));
  if (target) target.focus({preventScroll: true});
  $(".settingsBody").scrollTop = scroll;
}

// Name and picture from Steam when known, otherwise the Nexus account.
function profilePerson() {
  if (!window.launcher) return {name: "Nexus preview"};
  const account = typeof accountScope !== "undefined" && accountScope;
  const steam = account && (statsProfile || storedAccountData("gamingProfile", null))?.person?.steam;
  return {name: steam?.name || account && prefs.nexusUsername || "", picture: steam?.avatar};
}
function paintFace(parent, {name, picture}) {
  parent.innerHTML = icon("user");
  if (name) parent.textContent = [...name][0].toUpperCase();
  if (!picture) return;
  const image = new Image();
  image.alt = "";
  image.onerror = () => image.remove();
  image.src = picture;
  parent.append(image);
}
function paintAvatar() {
  paintFace($("header .avatar"), profilePerson());
}
function profileText() {
  if (!window.launcher) return "Sample data";
  if (!window.nexusTransport) return "Local library";
  return nexusAccount?.status || nexusOffline;
}
function profile() {
  const person = profilePerson();
  const focused = modal.contains(document.activeElement) ? document.activeElement.id : "";
  const synced = !!window.nexusTransport;
  const items = [
    ...statsTab.map((name) => [name, "sparkles", () => go(name)]),
    ...(window.launcher && steamTabs.length ? [["Steam profile", "users", openSteamProfile]] : []),
    [],
    ...(synced && nexusAccount ? [["Sync and restore", "rotate-cw", openActivityBackup], ["Cloud files", "hard-drive", openCloudFiles]] : []),
    ...(window.launcher ? [["Accounts", "link", () => settings("Accounts")]] : []),
    ["Settings", "settings", () => settings("Appearance")],
    ...(synced ? [[], ...(nexusAccount ? [] : [["Sign in to Nexus", "log-in", openNexusLogin]]),
      ...(nexusAccount || nexusRemembered ? [["Sign out", "log-out", signOutNexus]] : [])] : []),
  ];
  show('<div id="profileMenu"><div class="profileHead"><span class="meFace"></span><div><strong></strong><small role="status"></small></div></div></div>');
  const menu = $("#profileMenu");
  paintFace(menu.querySelector(".meFace"), person);
  menu.querySelector("strong").textContent = person.name || "Not signed in";
  menu.querySelector("small").textContent = profileText();
  for (const [name, symbol, open] of items) {
    if (!name) {
      if (menu.lastElementChild.tagName === "BUTTON") menu.append(document.createElement("hr"));
      continue;
    }
    const item = document.createElement("button");
    item.id = "profile" + name.replaceAll(" ", "");
    item.innerHTML = icon(symbol) + name;
    item.onclick = () => {
      modal.close();
      open();
    };
    menu.append(item);
  }
  (focused && document.getElementById(focused) || menu.querySelector("button")).focus();
}
// Keeps the round button and an open menu or Accounts page right when the sign-in changes.
function refreshAccountViews() {
  paintAvatar();
  if (!modal.open) return;
  if ($("#profileMenu")) profile();
  else if ($("#connections")) connections();
}
paintAvatar();
