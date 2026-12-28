// Sorts games that would pile up in On hold into the category that fits them. The result is worked out again every time
// and never saved, so it can't replace a status chosen by hand, here or on the server.
const sortRules={completed:.8,longAgo:365*dayMs};
const sortsOnHold=()=>prefs.sortOnHold!==false;
// Descriptions of achievements that come with the end of a game. A tutorial, chapter or "with 10 goals" doesn't count.
const endingPatterns=[
  /\b(?:complete|completed|finish|finished|beat|clear)\s+(?:the\s+)?(?:(?:main|entire|whole|full|base|single[- ]player)\s+)*(?:game|story|storyline|campaign|story mode|main quest|main questline)(?=\s*(?:$|[.!,;(])|\s+(?:once|for the first time|(?:on|in) (?:any|(?:\S+ )?(?:easy|normal|hard|nightmare)|\S+ (?:difficulty|mode)))\b)/i,
  /\b(?:complete|finish|beat|clear)\s+the\s+(?:final|last)\s+(?:chapter|mission|level|act|episode|quest)\b/i,
  /\b(?:defeat|beat|kill)\s+the\s+(?:final|last)\s+boss\b/i,
  /\b(?:reach|see|get|unlock|view|watch|achieve|obtain|witness)\s+(?:the|an|any|a)\s+(?:\S+\s+)?(?:ending|end credits|credits)\b/i,
];
const endingAchievement=awards=>awards.find(award=>award.achieved===1 && !/\b(?:tutorial|prologue|demo)\b/i.test(award.description||"") &&
  endingPatterns.some(pattern=>pattern.test(award.description||"")))?.name||"";
// Achievements per Steam game: [unlocked, total, playtime at that moment, checked at, unlocked achievement for the ending].
let steamProgressSaved={identity:"",games:{}};
try{
  const saved=JSON.parse(localStorage.nexusSteamProgress);
  if(saved?.identity && saved.games)steamProgressSaved=saved;
}catch{}
function savedProgress(game){
  const progress=linkedSteam && steamProgressSaved.identity===linkedSteam && steamProgressSaved.games[steamGameId(game)];
  return Array.isArray(progress)?progress:null;
}
function rememberProgress(message){
  if(steamProgressSaved.identity!==message.identity)steamProgressSaved={identity:message.identity,games:{}};
  const id=String(message.steamStats), awards=message.achievements||[];
  // Steam sends nothing for a private profile or while it is away. Keep what is known then.
  if(!awards.length && steamProgressSaved.games[id]?.[1])return;
  steamProgressSaved.games[id]=[awards.filter(award=>award.achieved===1).length,awards.length,
    owned.find(game=>String(game.appid)===id)?.playtime_forever??null,Date.now(),endingAchievement(awards)];
  try{localStorage.nexusSteamProgress=JSON.stringify(steamProgressSaved)}catch{}
}
function playedOnlineOnly(game){
  const {genres=[],features=[]}=railFacts.get(game.key)||{};
  if(genres.includes("Massively Multiplayer") || features.includes("MMO"))return true;
  // Games made only for co-op usually have a story that ends.
  const has=pattern=>features.some(feature=>pattern.test(feature));
  return !has(/^Single-player$/) && (has(/PvP/) || has(/^Multi-player$/) && !has(/Co-op/));
}
function idleText(last){
  const days=Math.floor((Date.now()-last)/dayMs), years=Math.floor(days/365);
  // Steam gives 1970 for games last played before it kept dates.
  return last<Date.UTC(2003,0) ? "last played before Steam kept dates" :
    years ? "not played for "+(years===1?"over a year":"over "+years+" years") : "not played for "+days+" days";
}
// Returns the status and the reason shown on the game page. Games that fit nowhere else stay in On hold.
// Short or old playtime doesn't show whether a game was finished, so nothing goes to Dropped or Backlog because of it.
function sortIdleGame(game,now=Date.now()){
  const last=localRecent(game), idle=idleText(last), long=now-last>=sortRules.longAgo;
  const [unlocked,total,,,ending]=savedProgress(game)||[];
  const played=Number.isFinite(game.minutes)?duration(game.minutes)+" played, ":"";
  if(!sortsOnHold())return ["On hold",idle];
  if(total && unlocked/total>=sortRules.completed)return ["Completed",unlocked+" of "+total+" achievements"];
  if(ending)return ["Completed","unlocked “"+ending+"”"];
  if(playedOnlineOnly(game))return ["Endless","online game without an ending"];
  return [long?"Archived":"On hold",played+idle];
}
const isIdle=game=>!!localRecent(game) && Date.now()-localRecent(game)>=restartDays()*dayMs;
function manualStatus(game){
  const status=localPrefs[game.key]?.status||"";
  return status==="Playing" && belowPlayingMinimum(game)?"":status;
}
function paintSortReason(game){
  let line=$(".game .title .sortReason");
  const idle=!manualStatus(game) && isIdle(game);
  if(!idle){line?.remove();return}
  if(!line){
    line=localNode("small","");
    line.className="sortReason";
    $(".game .title").append(line);
  }
  const [status,reason]=sortIdleGame(game);
  line.textContent=(status==="On hold"?"On hold: ":"Sorted into "+status+": ")+reason;
}
// Achievements can arrive while the game page is open.
function paintSortedGame(game){
  if(!$(".game .command select"))return;
  const automatic=localStatus(game);
  game.status=manualStatus(game)||automatic;
  $(".game .command select").options[0].textContent="Automatic ("+automatic+")";
  paintSortReason(game);
}
function setSortOnHold(on){
  prefs.sortOnHold=on;
  save();
  if(selected?.key)localDetails(realGames().find(g=>g.key===selected.key),localTab,true);
  else render();
  scheduleSortFacts();
}

// Looks up achievements and store details for idle games, one game at a time and never while a game records.
const sortPause=3000, progressAge=7*dayMs, sortLookedUp=new Set();
let sortTimer, sortChanged=false;
function needsProgress(game){
  if(!linkedSteam || !canSync || !(game.minutes>0) || !owned.some(own=>String(own.appid)===steamGameId(game)))return false;
  const progress=savedProgress(game);
  // Builds before the ending was recognized saved four values.
  return !progress || progress.length<5 || progress[2]!==game.minutes || !progress[1] && Date.now()-progress[3]>=progressAge;
}
const needsStoreFacts=game=>game.platform==="Steam" && needsRailFacts(game);
function scheduleSortFacts(){
  clearTimeout(sortTimer);
  if(sortsOnHold() && localLibraryActive())sortTimer=setTimeout(loadNextSortFacts,sortPause);
}
async function loadNextSortFacts(){
  if(document.hidden || recordingNow())return scheduleSortFacts();
  // Another Steam account gets its own lookups.
  const lookup=game=>game.key+" "+(canSync?linkedSteam:"");
  const next=realGames().filter(game=>isIdle(game) && !manualStatus(game) && !sortLookedUp.has(lookup(game)) &&
    (needsProgress(game) || needsStoreFacts(game))).sort(localSort("Recent"))[0];
  if(!next){
    // Moving cards around while someone browses is distracting, so the library is drawn again once, at the end.
    if(sortChanged && !selected && inLibrary() && !modal.open){
      const tabs=$("#page .tabs");
      if(tabs && !tabs.contains(document.activeElement))tabs.outerHTML=statusTabs();
      refreshLibraryFilters();
    }
    sortChanged=false;
    return;
  }
  sortLookedUp.add(lookup(next));
  sortChanged=true;
  if(needsProgress(next))launcher("steamStats",{id:Number(steamGameId(next))});
  // With a store filter on, the library already loads these details.
  if(needsStoreFacts(next) && !usesStoreFilters(railRules))await loadRailFacts([next],true);
  scheduleSortFacts();
}

// For finished games that no achievement gives away. Ticked games get the same status as one chosen on the game page.
function markFinished(){
  const games=realGames().filter(game=>localRecent(game) && !manualStatus(game) && game.status!=="Completed").sort(localSort("Playtime"));
  show('<section id="finishedGames"><h2>Which games did you finish?</h2><p>Tick the ones you completed. The most played are at the top.</p>'+
    '<input type="search" aria-label="Search played games" placeholder="Search by title"><div class="finishedList"></div>'+
    '<div class="railFooter"><strong role="status"></strong></div></section>');
  const list=$(".finishedList"), footer=$("#finishedGames .railFooter"), chosen=new Set();
  const submit=buttonNode("Mark as Completed",()=>{
    for(const key of chosen)saveLocal(key,"status","Completed");
    modal.close();
    render();
  });
  submit.className="primary";
  footer.append(submit);
  const count=()=>{
    footer.querySelector("strong").textContent=chosen.size+(chosen.size===1?" game":" games")+" ticked";
    submit.disabled=!chosen.size;
  };
  const rows=games.map(game=>{
    const row=localNode("label",""), box=document.createElement("input");
    box.type="checkbox";
    box.onchange=()=>{
      if(box.checked)chosen.add(game.key);else chosen.delete(game.key);
      count();
    };
    row.append(box,localNode("span",game.name),localNode("small",[game.minutes!=null?duration(game.minutes):"",relativeDay(localRecent(game))].filter(Boolean).join(" · ")));
    list.append(row);
    return [row,norm(game.name)];
  });
  if(!rows.length)list.append(localNode("p","No played games left to mark."));
  $("#finishedGames input[type=search]").oninput=event=>{
    const term=norm(event.target.value);
    for(const [row,name] of rows)row.hidden=!name.includes(term);
  };
  count();
}
