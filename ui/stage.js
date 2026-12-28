// The artwork stage at the top of Library, game pages and Activity, and the motion between them.
const calm = () => document.body.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const recordingNow = () => typeof currentPC !== "undefined" && currentPC;
// No animation may cost a running game frames.
function updateMotion() {
  document.body.classList.toggle("still", !prefs.effects || !!recordingNow());
}
function relativeDay(time) {
  if (!time) return "Never";
  const midnight = new Date().setHours(0, 0, 0, 0);
  const days = Math.round((midnight - new Date(time).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? days + " days ago" : new Date(time).toLocaleDateString();
}
function stageLogo(parent, url) {
  if (!url) return;
  const logo = new Image();
  logo.alt = "";
  logo.className = "gameLogo";
  logo.onload = () => { if (parent.isConnected) parent.prepend(logo); };
  logo.src = url;
}

// Entries: {key, name, meta, logo, tile, paint(layer), open(), play()}. Tiles preview on hover or focus and open on click.
let stageChoice = "";
function buildStage(shelf, entries) {
  shelf.className = "recent stage localShelf";
  shelf.innerHTML = `<div class="stageArts"></div><div class="feature"><button class="hero"></button>
    <div class="resume"><button class="primary">${icon("play")}Play</button><button class="more">Game page</button><span class="playState" role="status"></span></div></div>
    <div class="stageStrip recentGames" role="group" aria-label="Recently played"></div>`;
  const hero = shelf.querySelector(".hero"), layers = new Map();
  let shown, timer;
  function select(entry) {
    clearTimeout(timer);
    if (shown === entry) return;
    shown = entry;
    stageChoice = entry.key;
    let layer = layers.get(entry);
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "stageArt";
      shelf.querySelector(".stageArts").append(layer);
      layers.set(entry, layer);
      entry.paint(layer);
      layer.offsetWidth; // Start the fade from transparent.
    }
    for (const [item, node] of layers) node.classList.toggle("shown", item === entry);
    for (const item of entries) item.tile.classList.toggle("active", item === entry);
    const name = document.createElement("strong"), meta = document.createElement("span"), title = document.createElement("span");
    name.textContent = entry.name;
    meta.className = "last";
    meta.textContent = entry.meta;
    title.className = "stageTitle";
    title.append(name, meta);
    hero.replaceChildren(title);
    stageLogo(title, entry.logo);
    hero.setAttribute("aria-label", "View " + entry.name);
    for (const node of [hero, shelf.querySelector(".more")]) {
      node.dataset.gameKey = entry.key;
      node.onclick = entry.open;
    }
    shelf.querySelector(".primary").onclick = entry.play;
    shelf.querySelector(".playState").dataset.key = entry.key;
    paintPlayState();
  }
  for (const entry of entries) {
    const { tile } = entry;
    tile.className = "recentGame";
    tile.title = entry.name;
    tile.dataset.gameKey = entry.key;
    tile.onpointerenter = () => { timer = setTimeout(select, 90, entry); };
    tile.onpointerleave = () => clearTimeout(timer);
    tile.onfocus = () => select(entry);
    shelf.querySelector(".stageStrip").append(tile);
  }
  select(entries.find((entry) => entry.key === stageChoice) || entries[0]);
}

// Shows a started game as starting, then as playing for as long as Nexus records it.
let launching = "", launchTimer;
function setLaunching(key) {
  clearTimeout(launchTimer);
  launching = key;
  if (key) launchTimer = setTimeout(setLaunching, 9000, "");
  paintPlayState();
}
function paintPlayState() {
  document.querySelectorAll(".playState").forEach((node) => {
    const running = recordingNow(), playing = !!running && running.id === node.dataset.key;
    const minutes = playing ? Math.floor(running.elapsed / 60) : 0;
    node.textContent = playing ? "Playing now" + (minutes ? " · " + duration(minutes) : "")
      : launching && launching === node.dataset.key ? "Starting…" : "";
    node.classList.toggle("playing", playing);
    node.closest(".stage").classList.toggle("launching", !playing && !!node.textContent);
  });
}

// Opening and leaving a game fades from one view to the other as a whole. The old view stays until the new
// one is drawn and its artwork is there, so nothing is blank in between. Resolves once the new view is drawn.
let turning = false, latestTurn;
const artWait = 200;
function turnPage(draw) {
  if (!hybrid || calm() || !document.startViewTransition) { draw(); return; }
  // Where the page itself scrolls, the sidebar and header stay out of the fade.
  const root = document.documentElement;
  root.classList.toggle("turningPage", pageScroll() === page);
  const turn = latestTurn = document.startViewTransition(async () => {
    turning = true;
    try {
      draw();
      await artReady();
    } finally { turning = false; }
    // The fade replaces the usual entrances. Only these run along with it.
    for (const motion of document.getAnimations())
      if (page.contains(motion.effect?.target) && !["lift", "settle", "rise", "draw"].includes(motion.animationName)) motion.finish();
  });
  turn.ready.catch(() => {}); // Rejects when a newer turn or a hidden window skips the fade.
  turn.finished.catch(() => {}).then(() => { if (latestTurn === turn) root.classList.remove("turningPage"); });
  return turn.updateCallbackDone;
}
async function artReady() {
  const end = performance.now() + artWait;
  const loaded = () => {
    const header = $(".gameHeader"), layer = $(".stageArt.shown");
    if (header) return header.querySelector(":scope > img")?.complete;
    return !layer || !!layer.style.backgroundImage && layer.style.backgroundImage !== "none";
  };
  while (!loaded() && performance.now() < end) await new Promise(done => setTimeout(done, 15));
}
function fadeIn(node) {
  return calm() || turning ? Promise.resolve() : node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" }).finished.catch(() => {});
}

// Marks a sticky bar while it is held at the top, so it can show the game's name and Play button.
let stuckObserver;
function watchBar(bar) {
  stuckObserver?.disconnect();
  if (!bar) return;
  const mark = document.createElement("i");
  mark.className = "barMark";
  bar.before(mark);
  const inset = pageScroll() === page ? 0 : $("header").offsetHeight;
  stuckObserver = new IntersectionObserver(([entry]) =>
    bar.classList.toggle("stuck", !entry.isIntersecting && entry.boundingClientRect.top < innerHeight / 2),
  { root: pageScroll() === page ? page : null, rootMargin: `-${inset}px 0px 0px` });
  stuckObserver.observe(mark);
}
