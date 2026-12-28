// Sample games show Steam's own pictures. None are stored with Nexus.
const steamPictures = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/";
function asset(name) {
  const [, id, type] = /^(\d+)-?(.+)$/.exec(name);
  return steamPictures + id + "/" + (type === ".png" ? "logo.png" : type);
}
const missingArt = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><path fill="#24262c" d="M0 0h600v900H0z"/><g transform="translate(180 330) scale(10)" fill="none" stroke="#5b5e67" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258A4 4 0 0 0 17.32 5zM6 11h4M8 9v4M15 12h.01M18 10h.01"/></g></svg>');
// Offline, covers without their own fallback become a plain picture.
document.addEventListener("error", (e) => {
  if (e.target.tagName === "IMG" && !e.target.onerror && e.target.src.startsWith(steamPictures) && /600x900/.test(e.target.src)) e.target.src = missingArt;
}, true);
const $ = (s) => document.querySelector(s),
  query = $("#query"),
  modal = $("#modal"),
  page = $("#page");
const pageScroll = () =>
  getComputedStyle(page).overflowY === "auto" ? page : document.scrollingElement;
// Browsers only send scroll keys to the page plate once it has focus.
document.addEventListener("keydown", (e) => {
  const target = pageScroll();
  if (target !== page || modal.open || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  if (page.contains(e.target) || e.target.closest("input,select,textarea,.rail")) return;
  if (e.key === " " && e.target.closest("button,a,summary")) return;
  const step = { ArrowDown: 60, ArrowUp: -60, PageDown: page.clientHeight * 0.9, PageUp: -page.clientHeight * 0.9,
    " ": page.clientHeight * (e.shiftKey ? -0.9 : 0.9), Home: -1e7, End: 1e7 }[e.key];
  if (!step) return;
  e.preventDefault();
  page.scrollBy(0, step);
});
const icon = (n) => icons[n] || "",
  art = (g, wide = false) =>
    asset(g.id + "-library_" + (wide ? "hero" : "600x900") + ".jpg");
document
  .querySelectorAll("[data-icon]")
  .forEach((e) => (e.innerHTML = icon(e.dataset.icon)));
const statuses = [
  "Playing",
  "Paused",
  "Want to play",
  "Backlog",
  "Completed",
  "Replaying",
  "On hold",
  "Dropped",
  "Endless",
  "Archived",
  "Restart",
];
const games = [
  [1086940, "Baldur’s Gate 3", 76, 1, "GOG", "bg3"],
  [292030, "The Witcher 3: Wild Hunt", 162, 4, "GOG", "tw3"],
  [1145360, "Hades", 39, 0, "Epic", ""],
  [367520, "Hollow Knight", 16, 1],
  [1593500, "God of War", 42, 4, "Epic", "gow"],
  [275850, "No Man’s Sky", 29, 8, "Steam", "nms"],
  [1091500, "Cyberpunk 2077", 87, 0, "GOG", "cp2077"],
  [1245620, "Elden Ring", 124, 0, "Steam", "er"],
  [1174180, "Red Dead Redemption 2", 65, 0, "Epic", "rdr2"],
  [39210, "Final Fantasy XIV", 312, 8, "Steam", "ff14 ffxiv"],
  [413150, "Stardew Valley", 32, 1],
  [814380, "Sekiro: Shadows Die Twice", 0, 3],
  [1151640, "Horizon Zero Dawn", 0, 2, "Epic"],
  [753640, "Outer Wilds", 0, 3],
  [620, "Portal 2", 15, 4],
  [588650, "Dead Cells", 0, 2],
  [105600, "Terraria", 63, 5],
  [632360, "Risk of Rain 2", 0, 3],
  [489830, "Skyrim", 180, 4],
  [1466860, "Age of Empires IV", 0, 2, "Steam", "aoe4"],
  [1085660, "Destiny 2", 29, 7],
  [1172470, "Apex Legends", 46, 6],
  [570, "Dota 2", 5, 9],
  [1240440, "Halo Infinite", 0, 3],
  [578080, "PUBG: Battlegrounds", 21, 1],
].map(([id, name, h, s, store = "Steam", alias = ""], i) => ({
  id,
  name,
  h,
  status: statuses[s],
  store,
  alias,
  i,
  installed: i < 11 || i === 14,
  fav: [0, 1, 6, 7, 9].includes(i),
}));
const hybrid = typeof hybridShelf === "function";
const storageKey = hybrid ? "nexusHybrid" : "nexus1";
let prefs = {
  theme: "Dark",
  view: "grid",
  sort: "Default",
  edits: {},
  plugins: {},
};
try {
  Object.assign(prefs, JSON.parse(localStorage[storageKey] || "{}"));
} catch {}
games.forEach((g) => Object.assign(g, prefs.edits[g.id]));
// Move existing installs to the Luma look once. A theme picked afterwards stays.
if (hybrid && !prefs.lumaLook) Object.assign(prefs, {theme: "Luma", lumaLook: true});
const save = () => {
  try {
    if(typeof accountScope!=="undefined" && accountScope){
      const {railCollections,...settings}=prefs;
      localStorage[storageKey]=JSON.stringify(settings);
      persistAccountLibrary();
      scheduleNexusSync();
    }else localStorage[storageKey] = JSON.stringify(prefs);
  } catch {}
};
function theme(t) {
  prefs.theme = t;
  document.body.classList.remove("dark", "light", "oled");
  document.body.classList.toggle("luma", t === "Luma");
  document.body.classList.add(t === "Luma" ? "dark" : t.toLowerCase());
  save();
}
theme(prefs.theme);
const recent = [6, 7, 8],
  times = ["Today", "Yesterday", "3 days ago"];
let area = "Library",
  status = "All games",
  store = "",
  installed = false;
const button = (name, action, ic = "", active = false) =>
  `<button class="${active ? "active" : ""}" onclick="${action}">${icon(ic)}${name}</button>`;
const tool = (n, action, ic, active) =>
  `<button class="${active ? "active" : ""}" aria-label="${n}" title="${n}" onclick="${action}">${icon(ic)}</button>`;
let selected = null,
  originY = 0;
prefs.rail ??= "Recent";
prefs.effects ??= true;
prefs.adaptive ??= false;
if (hybrid) {
  prefs.particles ??= false;
  prefs.backdrop ??= true;
  prefs.density ??= "Balanced";
}
const genres = [
  "Party RPG",
  "Open world RPG",
  "Roguelike",
  "Metroidvania",
  "Action adventure",
  "Space exploration",
  "Open world RPG",
  "Action RPG",
  "Western adventure",
  "MMORPG",
  "Farming sim",
  "Action adventure",
  "Open world RPG",
  "Exploration",
  "Puzzle",
  "Roguelike",
  "Sandbox",
  "Roguelike",
  "Open world RPG",
  "Strategy",
  "Online shooter",
  "Battle royale",
  "MOBA",
  "Shooter",
  "Battle royale",
];
games.forEach((g, i) => {
  g.players = [
    54280, 18230, 4190, 6922, 3520, 13260, 32614, 41583, 23852, 17102, 63842,
    5500, 2351, 1204, 7080, 2371, 36500, 8020, 21380, 6203, 29104, 105234,
    568125, 3187, 318143,
  ][i];
  g.fps = [102, 117, 161, 165, 96, 124, 104, 60, 93][i] || 91;
  g.total = i === 6 ? 57 : 48;
  g.done = Math.min(g.total, Math.floor(g.h * 0.49));
  g.last = recent.includes(i) ? recent.indexOf(i) : g.h ? i + 3 : 999;
});
const logo = '<img src="orbit.svg" alt="">';
$("#toggle").insertAdjacentHTML("beforebegin",'<span class="compactBrand" aria-label="Nexus" role="img">'+logo+'</span>');
function wallpaper(g) {
  const gameHue = selected?.key ? [...selected.key].reduce((hue, char) =>
    (hue * 31 + char.codePointAt(0)) % 360, 0) : 256;
  const hue = [
    217, 201, 10, 224, 351, 192, 48, 38, 7, 253, 210, 26, 30, 198, 200, 330,
    268, 202, 210, 36, 255, 9, 13, 215, 32,
  ][g?.i] ?? gameHue;
  const root = document.documentElement.style;
  const gameAccent = prefs.adaptive && !!selected;
  document.body.classList.toggle("noart", prefs.backdrop === false);
  document.body.classList.toggle("dust", prefs.particles !== false);
  document.body.classList.toggle("gameAccent", gameAccent);
  root.setProperty("--tone", gameAccent ? hue : 256);
  if (hybrid) updateMotion();
  else document.body.classList.toggle("still", !prefs.effects);
  const image = !selected && g ? art(g,true) : "";
  setWallpaperImage(image);
}
function setWallpaperImage(image) {
  const wall = $("#wall");
  if (image && prefs.backdrop !== false) {
    if(wall.getAttribute("src") !== image) wall.src = image;
  } else if(wall.hasAttribute("src")) wall.removeAttribute("src");
}
const steamStoreUrl = "https://store.steampowered.com/";
// Tabs with Steam's own pages. Only the Windows launcher can show them.
const steamTabs = location.origin === "https://launcher.nexus.example" ? ["Store", "Steam profile"] : [];
// My stats needs the scripts that only the Nexus layout loads.
const statsTab = hybrid ? ["My stats"] : [];
const inLibrary = () => !["Activity", ...statsTab, ...steamTabs].includes(area);
function openDestination(url) {
  if (window.openSteamAddress?.(url)) return;
  window.open(url,"_blank","noopener,noreferrer");
}
const navigation = () =>
  ["Library", ...steamTabs, "Activity", ...statsTab]
    .map((n) => button(n, "go('" + n + "')", "", n === area))
    .join("");
function nav() {
  document.body.dataset.area=area;
  if (hybrid) {
    document.body.dataset.density = prefs.density;
    document.body.classList.toggle("inGame", !!selected);
  }
  const y = $(".rail")?.scrollTop || 0;
  query.placeholder="Search games…";
  query.setAttribute("aria-label",query.placeholder.slice(0,-1));
  const local = window.localLibraryActive?.();
  wallpaper(local ? localWallpaper() : selected ?? games[recent[0]]);
  $("nav").innerHTML = navigation();
  $("aside").innerHTML =
    `<div class="brand">${logo}Nexus</div><div class="mobileNav">${navigation()}</div>
 <select aria-label="Collections" onchange="go(this.value==='All games'?'Library':this.value)">${options(["All games", "Favorites", "Installed", ...(local?["Not installed"]:[]), "Never played"], area)}</select>
 <div class="railTitle"><b>Games</b><select aria-label="Sort games" onchange="prefs.rail=this.value;save();nav();document.querySelector('.rail').scrollTop=0">${options(["Recent", "Playtime", "Player count", "Title", "Achievements", "Average FPS"], prefs.rail)}</select></div>
 <div class="rail"></div><div class="base">${button("Settings", "settings()", "settings")}<small>Sample data</small></div>`;
  if (local) localRailView();
  else {
  const sorted = [...games].filter((g) =>
    area === "Favorites"
      ? g.fav
      : area === "Installed"
        ? g.installed
        : area === "Never played"
          ? !g.h
          : true,
  );
  const key = prefs.rail;
  const value = (g) =>
    ({
      "Player count": g.players,
      Playtime: g.h,
      Achievements: g.done / g.total,
      "Average FPS": g.h ? g.fps : 0,
      Recent: -g.last,
    })[key];
  sorted.sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name));
  $(".rail").innerHTML = sorted
    .map(
      (g) =>
        `<button title="${g.name}" class="${selected === g ? "active" : ""}" onclick="detail(${g.i})"><img src="${art(g)}" alt=""><span>${g.name}</span><small>${key === "Player count" ? g.players.toLocaleString("en-US") : key === "Achievements" ? Math.round(100 * value(g)) + "%" : key === "Average FPS" ? (g.h ? g.fps : "—") : key === "Title" ? "" : key === "Recent" ? times[g.last] || (g.h ? g.last + "d" : "—") : g.h + "h"}</small></button>`,
    )
    .join("");
  if (window.launcher) $(".base").append(buttonNode("My library", () => changeLibrary(false)));
  }
  $(".rail").scrollTop = y;
  const a = $(".rail .active");
  if (a) {
    const rail = $(".rail"),
      y = a.getBoundingClientRect().top - rail.getBoundingClientRect().top;
    if (y < 0 || y + a.offsetHeight > rail.clientHeight)
      rail.scrollTop += y - rail.clientHeight / 2;
  }
}
$("#toggle").onclick = () =>
  document.body.classList.toggle(innerWidth <= 850 ? "open" : "closed");
function reset() {
  query.value = "";
  status = "All games";
  store = "";
  installed = false;
}
function go(name) {
  area = name;
  reset();
  document.body.classList.remove("open");
  render();
  if(name==="Library")window.launcher?.("libraryVisible");
  pageScroll().scrollTop = 0;
}
// Titles missing from the library open in the normal browser.
function addStoreSearch(container){
  const term=encodeURIComponent(query.value.trim().slice(0,160));
  const section=document.createElement("section");
  section.className="libraryStoreSearch";
  section.setAttribute("aria-label","Store search");
  for(const [name,url] of [["Steam",steamStoreUrl+"search/?term="+term],["GOG","https://www.gog.com/en/games?query="+term]]){
    const search=document.createElement("button");
    search.textContent="Search "+name+" ↗";
    search.onclick=()=>openDestination(url);
    section.append(search);
  }
  container.append(section);
}
const norm = (s) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const searchKeys = games.map(g => [g.name, ...g.alias.split(" ")].filter(Boolean).map(norm));
function searchRank(keys,q) {
    if (!q) return 0;
    let best = 4;
    for (const key of keys) {
      if (key === q) return 0;
      if (key.startsWith(q)) best = Math.min(best, 1);
      else if (key.includes(q)) best = Math.min(best, 2);
      else if (best === 4 && q.length >= 4) {
        let i = 0;
        for (const c of key) if (c === q[i]) i++;
        if (i === q.length) best = 3;
      }
    }
    return best;
}
function matches(all = false) {
  const q = norm(query.value);
  if (!q && query.value.trim()) return [];
  const ranks = searchKeys.map(keys=>searchRank(keys,q));
  const rows = games.filter(
    (g) => ranks[g.i] < 4 && (all || (
      (!installed || g.installed) &&
      (!store || store === g.store) &&
      (status === "All games" || g.status === status) &&
      (area !== "Favorites" || g.fav) &&
      (area !== "Installed" || g.installed) &&
      (area !== "Never played" || !g.h))),
  );
  return rows.sort(
    (a, b) =>
      ranks[a.i] - ranks[b.i] ||
      (q && Number(b.installed) - Number(a.installed)) ||
      (prefs.sort === "Title"
        ? a.name.localeCompare(b.name)
        : prefs.sort === "Playtime"
          ? b.h - a.h
          : prefs.sort === "Player count" ? b.players - a.players
          : prefs.sort === "Recent" ? a.last - b.last
            : 0),
  );
}
const options = (a, v) =>
  a.map((n) => `<option ${v === n ? "selected" : ""}>${n}</option>`).join("");
const changeStatus = (s) => {
  status = s;
  if(window.localLibraryActive?.() && $("#localResults"))return refreshStatusGrid();
  render();
};
function libraryTools(sorts) {
  const active=installed || !!store || (window.localLibraryActive?.() && !!Object.keys(railRules).length);
  return `${button("Filters", "filters()", "sliders-horizontal", active)}
<select aria-label="Sort by" onchange="prefs.sort=this.value;save();render()">${options(sorts, prefs.sort)}</select>
<div class="segment">${["grid", "list"].map((v) => tool(v + " view", "prefs.view='" + v + "';save();render()", v === "grid" ? "layout-grid" : "list", prefs.view === v)).join("")}</div>`;
}
function statusTabs() {
  const visibleStatuses=["All games", ...statuses.slice(0, 5)];
  if(window.localLibraryActive?.())visibleStatuses.splice(3,0,"On hold");
  const extra=!visibleStatuses.includes(status);
  const listed=window.localLibraryActive?.() && !query.value && !store && !installed?realGames().filter(g=>localCollectionMatches(g,area)):null;
  const count=s=>listed && s!=="All games"?`<small class="tabCount" aria-hidden="true" data-count="${listed.filter(g=>g.status===s).length||""}"></small>`:"";
  return `<div class="tabs">${visibleStatuses.map((s) => button(s + count(s), "changeStatus('" + s + "')", "", s === status)).join("")}${button(extra ? status : "More", "more()", "chevron-down", extra)}</div>`;
}
const libraryRotationDelay=10000;
let libraryShelfView=prefs.libraryShelf==="popular"?"popular":"continue";
let stopLibraryRotation;
const libraryShelves=[["continue","Continue playing"],["popular","Popular on Steam"]];
function libraryHome(continueContent) {
  return `<div class="libraryHome">
    <div class="libraryShelfControls" role="group" aria-label="Library shelf controls">
      ${libraryShelves.map(([view,label])=>`<button class="shelfTab" type="button" data-view="${view}" aria-controls="${view}Shelf">${label}<i class="libraryProgress"></i></button>`).join("")}
      <button class="libraryRotation" type="button"></button>
    </div>
    <div class="libraryShelfViewport">
      <div id="continueShelf">${continueContent}</div>
      <div id="popularShelf">${libraryPopularShelf()}</div>
    </div>
  </div>`;
}
function startLibraryHome() {
  stopLibraryRotation?.();
  const home=$(".libraryHome");
  if(!home)return;
  const rotation=home.querySelector(".libraryRotation");
  const viewport=home.querySelector(".libraryShelfViewport");
  const tabs=[...home.querySelectorAll(".shelfTab")];
  const popularShelf=home.querySelector("#popularShelf");
  const rotates=()=>prefs.libraryRotation===true;
  let timer, elapsed=0, lastTick=performance.now();
  stopLibraryRotation=()=>cancelAnimationFrame(timer);
  function drawProgress(){
    for(const tab of tabs)tab.querySelector(".libraryProgress").style.transform=
      `scaleX(${tab.dataset.view===libraryShelfView && rotates()?Math.min(1,elapsed/libraryRotationDelay):0})`;
  }
  function select(view){
    libraryShelfView=view;
    for(const tab of tabs){
      const active=tab.dataset.view===view;
      tab.classList.toggle("active",active);
      tab.setAttribute("aria-pressed",active);
      home.querySelector("#"+tab.dataset.view+"Shelf").hidden=!active;
    }
    if(view==="popular")paintPopularGames(popularShelf.firstElementChild);
    elapsed=0;
    lastTick=performance.now();
    drawProgress();
  }
  function updateRotation(){
    cancelAnimationFrame(timer);
    const active=rotates();
    rotation.title=active?"Pause rotation":"Resume rotation";
    rotation.setAttribute("aria-label",rotation.title);
    rotation.classList.toggle("rotating",active);
    rotation.innerHTML=active?"":icon("play");
    lastTick=performance.now();
    drawProgress();
    if(active)timer=requestAnimationFrame(function tickFrame(){
      if(!home.isConnected)return;
      timer=requestAnimationFrame(tickFrame);
      const now=performance.now();
      const paused=document.hidden || !document.hasFocus() || document.body.classList.contains("still") || modal.open ||
        viewport.matches(":hover,:focus-within");
      const tick=now-lastTick;
      lastTick=now;
      if(paused)return;
      elapsed+=tick;
      if(elapsed>=libraryRotationDelay)select(libraryShelfView==="popular"?"continue":"popular");
      else drawProgress();
    });
  }
  rotation.onclick=()=>{prefs.libraryRotation=!rotates();save();updateRotation()};
  for(const tab of tabs)tab.onclick=()=>select(tab.dataset.view);
  select(libraryShelfView);
  updateRotation();
}
let popularGamesRequest;
const libraryChartTtl=5*60000;
function popularGames() {
  if (!popularGamesRequest || Date.now() >= popularGamesRequest.expires) {
    const expires = Date.now()+libraryChartTtl;
    const signal = AbortSignal.timeout(12000);
    const endpoint = new URL("https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/");
    const results = catalogRequest(endpoint,signal).then(async data => {
      const ranks = (data.response?.ranks || [])
        .filter(row=>Number.isSafeInteger(row.appid) && row.appid>0 && Number.isSafeInteger(row.rank) && row.rank>0)
        .sort((a,b)=>a.rank-b.rank).slice(0,6);
      const games = await Promise.all(ranks.map(async row => {
        const url = new URL("api/appdetails",steamStoreUrl);
        url.search = new URLSearchParams({appids:row.appid,l:"english"});
        const info = await catalogRequest(url,signal).then(result=>result[row.appid]?.data).catch(()=>null);
        return info?.type==="game" && typeof info.name==="string" && info.name.trim()
          ? {id:row.appid,name:info.name,rank:row.rank,image:catalogLink(info.header_image,["steamstatic.com","akamaihd.net"])} : null;
      }));
      return games.filter(Boolean).slice(0,3);
    }).catch(()=>[]);
    popularGamesRequest = {expires,results};
  }
  return popularGamesRequest.results;
}
let trendingGamesRequest;
function trendingGames(){
  if(!trendingGamesRequest || Date.now()>=trendingGamesRequest.expires){
    const url=catalogUrl({provider:"Steam",term:"",sort:0,number:1,deals:false});
    url.searchParams.set("filter","popularnew");
    url.searchParams.set("count","12");
    const results=catalogRequest(url,AbortSignal.timeout(12000)).then(data=>
      readCatalog(data,"Steam").rows.filter(row=>/^\d+$/.test(row.id) && row.title).slice(0,3)
        .map(row=>({id:Number(row.id),name:row.title,image:catalogLink(row.image,["steamstatic.com","akamaihd.net"])}))
    ).catch(()=>[]);
    trendingGamesRequest={expires:Date.now()+libraryChartTtl,results};
  }
  return trendingGamesRequest.results;
}
function paintPopularGames(container) {
  if(Date.now()<Number(container.dataset.expires))return;
  container.dataset.expires=Date.now()+libraryChartTtl;
  async function draw(){
    const [trending,top]=await Promise.all([trendingGames(),popularGames()]);
    if(!container.isConnected)return;
    const live=[...new Map([...top,...trending].map(g=>[g.id,g])).values()];
    const rows=trending.length?[...trending,...live.filter(g=>!trending.some(t=>t.id===g.id))]:top;
    const entries=rows.length?rows:games.filter(g=>g.store==="Steam");
    container.replaceChildren();
    for(const [index,game] of entries.slice(0,3).entries()){
      const card=document.createElement("a");
      card.className="popularGame "+(index?"sideGame":"hero");
      followCatalogLink(card,new URL("app/"+game.id+"/",steamStoreUrl).href,"");
      const tile=index?card:document.createElement("div");
      if(!index){
        tile.className="feature";
        const label=document.createElement("span");
        label.className="eyebrow";
        label.textContent=trending.length?"New & trending":"Top played";
        tile.append(label,card);
        const actions=document.createElement("div");
        actions.className="resume";
        const view=document.createElement("button");
        view.className="primary";view.textContent="View on Steam";
        view.onclick=()=>card.click();
        const charts=document.createElement("a");
        followCatalogLink(charts,new URL("charts/mostplayed/",steamStoreUrl).href,"Top played ↗");
        actions.append(view,charts);tile.append(actions);
      }
      const title=document.createElement("strong"),meta=document.createElement("span");
      title.textContent=game.name;
      meta.className="last";
      meta.textContent=!rows.length?"Sample game":game.rank?"Steam rank "+game.rank:"New & trending";
      card.append(title,meta);
      const image=new Image();
      const bundled=games.find(entry=>entry.id===game.id);
      const urls=[rows.length&&"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"+game.id+"/library_hero.jpg",game.image,bundled&&art(bundled,true)].filter(Boolean);
      image.onload=()=>tile.style.backgroundImage=(index?"linear-gradient(0deg,#02050bfa,#05070c88 45%,transparent 100%),":"")+"url("+JSON.stringify(image.src)+")";
      image.onerror=()=>{if(urls.length)image.src=urls.shift()};
      if(urls.length)image.src=urls.shift();
      container.append(tile);
    }
  }
  if(typeof catalogRequest==="function")draw();
  else document.addEventListener("DOMContentLoaded",draw,{once:true});
}
function libraryPopularShelf(){
  return '<div class="recent mostPlayed steamHighlights" aria-label="Popular on Steam"><p role="status">Loading Steam games…</p></div>';
}
// Entrance animations play when a view opens, not when background updates draw it again.
let shownView = "";
function enterView(view, name = "") {
  page.className = [name, view === shownView ? "" : "entering"].filter(Boolean).join(" ");
  shownView = view;
}
function render() {
  selected = null;
  enterView(area);
  nav();
  if(area==="Activity") return secondary();
  if(steamTabs.includes(area)) return steamPage();
  if(statsTab.includes(area)) return statsPage();
  if(window.localLibraryActive?.()) return localGrid();
  let rows = matches(),
    standard = area === "Library",
    cont =
      standard &&
      !query.value &&
      !installed &&
      !store;
  const hidden = query.value.trim() ? matches(true).length - rows.length : 0;
  page.innerHTML =
    (cont ? libraryHome(hybrid ? hybridShelf()
      : `<div class="recent">${recent
          .map((n, j) => {
            let g = games[n];
            return `<button class="hero" style="background-image:linear-gradient(transparent 25%,#06090bea),url('${art(g, true)}')" onclick="detail(${n})"><span><strong>${g.name}</strong><small>${g.h}h played &nbsp;·&nbsp; ${times[j]}</small></span><span class="play">${icon("play")}</span></button>`;
          })
          .join("")}</div>`) : "") +
    (hybrid ? `<div class="bar libraryHead"><h1>${standard ? "My library" : area}<small>${rows.length}</small></h1></div>
<div class="libraryBar">${statusTabs()}<div class="tools">${libraryTools(["Default", "Title", "Playtime", "Recent", "Player count"])}</div></div>`
      : `<div class="bar"><h1>${standard ? "My library" : area}<small>${rows.length}</small></h1><div class="tools">${libraryTools(["Default", "Title", "Playtime", "Recent", "Player count"])}</div></div>
${statusTabs()}`) + `
<div class="chips">${hidden ? button("Search all games (" + hidden + " hidden)", "area='Library';store='';installed=false;changeStatus('All games');query.focus()") : ""}${store ? button(store, "store='';render()", "x") : ""}${installed ? button("Installed", "installed=false;render()", "x") : ""}${store || installed || status !== "All games" ? button("Clear filters", "store='';installed=false;changeStatus('All games')") : ""}</div>
<div class="${prefs.view}">${rows.map((g) => `<button class="card" onclick="detail(${g.i})"><img src="${art(g)}" alt="" loading="lazy" decoding="async"><b>${g.name}</b><small>${g.store} &nbsp;·&nbsp; ${prefs.view === "list" ? g.status + " · " : ""}${g.h ? g.h + "h" : "Never played"}</small></button>`).join("") || '<div class="empty"><h2>No games found</h2><p>' + (hidden ? "Your filters hide matching games." : "Try another title or remove your filters.") + '</p></div>'}</div>`;
  if(hybrid && !rows.length && !hidden && query.value.trim())addStoreSearch(page.querySelector(".empty"));
  if(hybrid && cont)sampleStage();
  startLibraryHome();
  if(hybrid)watchBar($(".libraryBar"));
}
query.oninput = () => {
  if (!inLibrary()) {
    area = "Library";
    installed = false;
    store = "";
    status = "All games";
  }
  render();
  pageScroll().scrollTop = 0;
};
document.onkeydown = (e) => {
  if (modal.open) return;
  if(window.localLibraryActive?.() && !selected && document.activeElement===query && e.key==="Enter"){
    e.preventDefault();
    const rows=localRows();
    if(e.ctrlKey && rows.length===1 && rows[0].id)launchLocal(rows[0].key);
    else if(rows.length)localDetails(rows[0]);
    return;
  }
  if (selected && e.key === "Escape" && document.activeElement !== query) {
    backToLibrary();
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    query.focus();
    query.select();
  }
  if (document.activeElement === query) {
    if (e.key === "Escape") {
      query.value = "";
      query.oninput();
      query.blur();
    }
    if (e.key === "Enter" && query.value.trim()) {
      e.preventDefault();
      const first = matches()[0];
      if (first) detail(first.i);
    }
  }
};
function show(content, banner = "") {
  modal.innerHTML =
    '<button class="close" aria-label="Close" onclick="modal.close()">' +
    icon("x") +
    "</button>" +
    banner +
    '<div class="inside">' +
    content +
    "</div>";
  if (!modal.open) modal.showModal();
}
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
function filters() {
  if(window.localLibraryActive?.())return railFilters();
  const platforms = ["Steam", "GOG", "Epic"];
  show(
    `<h2>Filters</h2><label class="setting">Platform<select onchange="store=this.selectedIndex?this.value:'';render()">${options(["All platforms", ...platforms], store)}</select></label><label class="setting">Installed only<input style="flex:none" type="checkbox" ${installed ? "checked" : ""} onchange="installed=this.checked;render()"></label><button class="primary" onclick="modal.close()">Done</button>`,
  );
}
function more() {
  show(
    "<h2>More statuses</h2>" +
      statuses
        .slice(5)
        .filter(s=>s!=="Restart" || !window.localLibraryActive?.())
        .map((s) => button(s, "changeStatus('" + s + "');modal.close()"))
        .join(""),
  );
}
const stats = (items) =>
  '<div class="stats">' +
  items
    .map(
      ([k, v]) =>
        "<div><small>" + k + "</small><strong>" + v + "</strong></div>",
    )
    .join("") +
  "</div>";
function edit(i, key, v) {
  let g = games[i];
  g[key] = v;
  prefs.edits[g.id] = { fav: g.fav, status: g.status };
  save();
  if (selected) nav();
  else render();
  if (key === "fav" && selected)
    document
      .querySelector(".command button:last-child")
      .classList.toggle("active", v);
}
let originFocus;
function backToLibrary() {
  const stage = $(".gameHeader");
  const art = hybrid && stage?.querySelector("img");
  const from = art && { src: art.src, from: stage.getBoundingClientRect(), radius: 0 };
  selected = null;
  render();
  const origin = originFocus?.();
  (origin || query).focus({preventScroll: true});
  pageScroll().scrollTop = originY;
  const cover = from && origin && !origin.closest(".stage") && origin.querySelector("img");
  if (cover) flyArt(cover, from, 12);
}
function openGame(g) {
  if(!inLibrary()){
    area="Library";
    reset();
  }
  if (!selected) {
    originY = pageScroll().scrollTop;
    const source = document.activeElement;
    const container = source.closest(".rail") ? ".rail" : "#page";
    originFocus = () => source === query ? query : [...$(container).querySelectorAll("button")].find(node =>
      source.dataset.gameKey ? node.dataset.gameKey === source.dataset.gameKey && node.className === source.className :
        source.hasAttribute("onclick") && node.getAttribute("onclick") === source.getAttribute("onclick"));
  }
  if (hybrid) rememberArt(document.activeElement);
  selected = g;
  document.body.classList.remove("open");
  query.blur();
  nav();
}
function gamePage(banner, command, facts, tabs, content, keep) {
  const back = `<button class="return" onclick="backToLibrary()">${icon("arrow-left")} Back</button>`;
  // Tabs and background updates draw the page again. Reusing loaded pictures avoids a flash.
  const tab = keep && $(".game .tabs .active")?.textContent;
  const loaded = keep ? page.querySelectorAll(".gameHeader > img, .gameLogo") : [];
  enterView(keep ? shownView : "game:" + (selected.key ?? selected.id), "game");
  page.innerHTML = hybrid ? `<div class="gameHeader stage"><div class="stageArt shown"></div>${back}
      <div class="command">${command}<span class="playState" role="status"></span></div>
      <div class="metrics stageStrip">${facts}</div></div>
    <div class="gameBar"><strong class="barTitle"></strong>${tabs}<button class="primary barPlay">${icon("play")}Play</button></div>
    <div class="content">${content}</div>` : `<div class="gameHeader">${back}</div>
    <div class="content"><div class="command">${command}</div><div class="metrics">${facts}</div>${tabs}${content}</div>`;
  if (tab && tab !== $(".game .tabs .active").textContent) page.classList.add("turned");
  for (const image of loaded) $(image.className ? ".game .title" : ".gameHeader").prepend(image);
  if (banner) setGameArtwork($(".gameHeader"), banner);
  if (hybrid) {
    const play = $(".command .primary"), short = $(".barPlay");
    $(".playState").dataset.key = selected.key ?? "sample:" + selected.i;
    $(".barTitle").textContent = selected.name;
    short.hidden = play.textContent.trim() !== "Play";
    short.setAttribute("aria-label", "Play " + selected.name);
    short.onclick = () => play.click();
    watchBar($(".gameBar"));
    paintPlayState();
  }
  if (!keep) {
    $(".return").focus({preventScroll: true});
    pageScroll().scrollTop = 0;
    if (hybrid && flight) flyArt($(".gameHeader"), flight, 0);
  }
}
function setGameArtwork(header, url) {
  const image = header.querySelector(":scope > img") || document.createElement("img");
  image.alt = "";
  if(image.getAttribute("src")!==url)image.src = url;
  if(!image.parentNode)header.prepend(image);
  const glow = header.querySelector(".stageArt");
  if(glow)glow.style.backgroundImage = "url(" + JSON.stringify(url) + ")";
}
function setGameLogo(url) {
  const title=$(".game .title");
  const old=title.querySelector(".gameLogo");
  if(old?.getAttribute("src")===url)return;
  old?.remove();
  if(!url)return;
  const logo=new Image();
  logo.alt="";
  logo.className="gameLogo";
  logo.onload=()=>{if(title.isConnected && !title.querySelector(".gameLogo"))title.prepend(logo)};
  logo.src=url;
}
function detail(i, tab = "Overview", keep = false) {
  const g = games[i];
  openGame(g);
  const session = g.h ? Math.min(12, Math.ceil(g.h / 2)) : 0;
  const played = times[g.last] || (g.h ? g.last + " days ago" : "Never");
  const low = Math.round(g.fps * 0.72);
  const metric = (ic, label, value) =>
    `<div>${icon(ic)}<span><small>${label}</small><strong>${value}</strong></span></div>`;
  const perf = g.h
    ? `<div class="chartHead"><div><strong>${g.fps}</strong> FPS avg</div><span>${low} FPS · 1% low</span><span>68°C · GPU</span></div>
 <svg class="graph" viewBox="0 0 600 90" preserveAspectRatio="none" role="img" aria-label="Illustrative frame rate over the last session">
 <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".42"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
 <path d="M0 22H600 M0 50H600 M0 78H600" stroke="currentColor" stroke-opacity=".18"/>
 <path id="curve" pathLength="1" d="M${Array.from({ length: 121 }, (_, j) => j * 5 + " " + Math.round(31 + 6 * Math.sin(j / 5) + 5 * Math.sin(j * i + 1) + 7 * Math.cos(j * 2.7) + (j % 29 === 10 ? 32 : 0))).join(" L")}" stroke="currentColor" fill="none" stroke-width="2"/>
 <use href="#curve" fill="url(#fade)" style="display:none"/><path id="shade" fill="url(#fade)"/></svg>
 <div class="legend"><span>0 min</span><span>39 min</span><span>78 min</span></div>`
    : "<p>No sessions yet.</p>";
  const achievements = `<div class="chartHead"><div><strong>${g.done}</strong> / ${g.total}</div><span>${Math.round((100 * g.done) / g.total)}% complete</span></div><progress value="${g.done}" max="${g.total}"></progress><div class="badges">${["trophy", "sparkles", "gauge", "star", "layers"].map((ic, k) => '<i class="' + (k < g.done ? "earned" : "") + '">' + icon(ic) + "</i>").join("")}<small>+${g.total - 5}</small></div>`;
  const panel = (name, ic, content, target) =>
    `<article><div class="bar"><h3>${icon(ic)} ${name}</h3>${target && tab === "Overview" ? button("Details", "detail(" + i + ",'" + target + "',true)") : ""}</div>${content}</article>`;
  const activity = g.h
    ? Array.from(
        { length: Math.min(3, session) },
        (_, k) =>
          `<div class="history"><b>${k === 0 ? played : g.last + k * 4 + " days ago"}</b><span>${["1h 18m", "48m", "2h 06m"][k]}</span><span>${g.fps - k * 2} FPS</span></div>`,
      ).join("")
    : "<p>No play history yet.</p>";
  const info = panel(
    "Game information",
    "layers",
    `<div class="history">${genres[i]}<span>${g.store}</span></div><div class="history">Main story <span>${12 + i * 2} hours</span></div><div class="history">DLC <span>${i % 4} packs</span></div>`,
  );
  gamePage(art(g, true), `<button class="primary" onclick="show('<h2>Preview only</h2><p>No game launcher is connected.</p>')">${icon(g.installed ? "play" : "download")}${g.installed ? "Play" : "Install"}</button>
 <div class="title"><h1>${g.name}</h1><small>${g.store} &nbsp;·&nbsp; ${genres[i]} &nbsp;·&nbsp; ${g.installed ? "Installed" : "Not installed"}</small></div>
 <select aria-label="Game status" onchange="edit(${i},'status',this.value)">${options(statuses, g.status)}</select>${tool("Favorite", "edit(" + i + ",'fav'," + !g.fav + ")", "star", g.fav)}`,
 `${metric("clock-3", "Playtime", g.h + " hours")}${metric("calendar", "Last played", played)}${metric("users", "Steam players", g.players.toLocaleString("en-US"))}${metric("trophy", "Achievements", g.done + " / " + g.total)}`,
 `<div class="tabs">${["Overview", ...(hybrid ? ["Gameplay"] : []), "Performance", "Achievements", "Activity"].map((t) => button(t, "detail(" + i + ",'" + t + "',true)", "", t === tab)).join("")}</div>`,
 `${hybrid ? '<small class="sampleNotice">Sample game data · Your rating is saved locally</small>' : ""}
 <div class="panels ${tab === "Overview" ? "" : "single"}">
 ${
   hybrid && ["Overview","Gameplay"].includes(tab) ? gameSections(g,tab,panel,perf,achievements) : tab === "Overview"
     ? panel("Last session", "activity", perf, "Performance") +
       panel("Achievements", "trophy", achievements, "Achievements") +
       panel("Recent activity", "clock-3", activity, "Activity") +

       info
     : tab === "Performance"
       ? panel(
           "Performance · Last session",
           "activity",
           perf +
             (g.h
               ? stats([
                   ["GPU", "Sample GPU"],
                   ["CPU", "Sample CPU"],
                   ["Session", "78 min"],
                 ])
               : ""),
         )
       : tab === "Achievements"
         ? panel(
             "Achievement progress",
             "trophy",
             achievements +
               "<p>" +
               (g.total - g.done) +
               " achievements remaining</p>",
           )
         : (hybrid ? recorder(g) : "") + panel("Play history", "clock-3", (hybrid ? playGraph(g) : "") + activity)
 }
 </div><p class="foot">Sample data · Session sync disconnected</p>`, keep);
  setGameLogo(asset(g.id + ".png"));
  if ($(".journal textarea")) $(".journal textarea").value=prefs.journal?.[g.id] || "";
  if ($("#shade"))
    $("#shade").setAttribute(
      "d",
      $("#curve").getAttribute("d") + " L600 90 L0 90 Z",
    );
}
function settings(t = "Appearance") {
  if(window.launcher && t==="Plugins")return connections();
  show(
    '<h2>Settings</h2><div class="tabs">' +
      ["Appearance", "Plugins", "Server", ...(window.launcher ? ["Updates"] : [])]
        .map((n) => button(n, "settings('" + n + "')", "", n === t))
        .join("") +
      "</div>" +
      (t === "Appearance"
        ? (hybrid ? hybridSettings() : "") + '<label class="setting">Theme<select onchange="theme(this.value)">' +
          options([...(hybrid ? ["Luma"] : []), "Dark", "Light", "OLED"], prefs.theme) +
          `</select></label>${[
            ["adaptive", "Match game accent colors"],
            ["backdrop", "Blurred game artwork"],
            ["effects", "Interface motion"],
            ["particles", "Floating particles"],
          ]
            .map(
              ([key, title]) =>
                '<label class="setting">' +
                title +
                '<input style="flex:none" type="checkbox" ' +
                (prefs[key] ? "checked" : "") +
                ' onchange="prefs.' +
                key +
                '=this.checked;save();nav()"></label>',
            )
            .join("")}${window.launcher ? libraryInactivitySetting() : ""}<p>Changes are saved on this device.</p>${window.nexusSession?`<button onclick="window.nexusSession({}).then(()=>this.textContent='Automatic sign-in disabled').catch(e=>alert(e.message))">Forget saved sign-in</button>`:""}`
        : t === "Updates"
          ? updateSettings()
        : t === "Plugins"
          ? "<p>Preview preferences only. No plugins are installed.</p>" +
            ["Steam", "GOG", "Epic", "XIVLauncher", "Performance monitor"]
              .map(
                (n) =>
                  `<label class="setting">${n}<input style="flex:none" type="checkbox" ${prefs.plugins[n] ? "checked" : ""} onchange="prefs.plugins['${n}']=this.checked;save()"></label>`,
              )
              .join("")
          : window.nexusHomeServer ? homeServerSettings() : "<h3>Unraid · Not connected</h3>" +
            stats([
              ["Processor", "8 cores"],
              ["Capacity", "8 TB"],
              ["Network", "1 Gbps"],
            ]) +
            "<p>Sample hardware. Session sync and monitoring are not connected in this preview.</p>"),
  );
}
function profile() {
  if(window.launcher)return connections();
  show(
    "<h2>Profile</h2><p>Local preview profile · Steam disconnected</p>" +
      stats([
        ["Games", games.length],
        ["Favorites", games.filter((g) => g.fav).length],
      ]),
  );
}
function secondary() {
  if(hybrid && area==="Activity") {
    page.innerHTML=activityPage();
    refreshActivity();
    watchBar(null);
    return;
  }
  page.innerHTML =
    "<h1>Activity</h1><p>Sample library data</p>" + stats([
      ["Total hours", games.reduce((a, g) => a + g.h, 0)],
      ["Games played", games.filter((g) => g.h).length],
      ["Completed", games.filter((g) => g.status === "Completed").length],
    ]) +
    "<h2>Recently played</h2>" +
    recent
      .map(
        (n, j) =>
          `<button class="setting" style="width:100%" onclick="detail(${n},'Activity')">${games[n].name}<small>${times[j]}</small></button>`,
      )
      .join("");
}
render();




