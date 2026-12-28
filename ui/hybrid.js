const hybridShelf=()=>'<div class="localShelf"></div>';
function sampleStage() {
  buildStage($(".localShelf"),games.filter(g=>g.h).sort((a,b)=>a.last-b.last).slice(0,8).map(g=>{
    const tile=document.createElement("button"),cover=new Image();
    cover.src=art(g);
    cover.alt="";
    tile.append(cover);
    tile.setAttribute("aria-label",g.name);
    return {key:"sample:"+g.i,name:g.name,meta:`${g.store} · ${g.h}h played · ${times[g.last] || g.last+" days ago"}`,logo:asset(g.id+".png"),tile,
      paint:layer=>layer.style.backgroundImage=`url("${art(g,true)}")`,open:()=>detail(g.i),
      play:()=>show("<h2>Preview only</h2><p>No game launcher is connected.</p>")};
  }));
}
function hybridSettings() {
  return `<label class="setting">Library density<select onchange="prefs.density=this.value;save();nav()">${options(["Compact","Balanced","Spacious"],prefs.density)}</select></label>`;
}

// Local preview series, oldest day first. Respect the last-played date.
function playDays(list) {
  return Array.from({length:14}, (_,i) => list.reduce((sum,g) => {
    const age = 13 - i - g.last;
    if (!g.h || age < 0) return sum;
    if (age % 4 || age / 4 >= Math.ceil(g.h / 2)) return sum;
    return sum + ([78,48,126][age/4] || 0);
  },0));
}
function twitchDays(g) {
  return [0.61,0.84,0.74,0.57,1.14,0.91,1].map(f =>
    Math.round((230 + (g.i + 2) * 517 % 7300) * f));
}
const duration = n => n >= 60 ? Math.floor(n/60) + "h " + n%60 + "m" : n + "m";
const fmt = n => n.toLocaleString("en-US");
function dayBars(series, format, today=new Date(), stacks=null) {
  const peak = Math.max(1,...series);
  return `<div class="dayBars">${series.map((n,i)=>{
    const date = new Date(today);
    date.setDate(date.getDate() + i + 1 - series.length);
    const day = date.toLocaleDateString("en-GB",{month:"short",day:"numeric"});
    const label = day + " · " + format(n)+(stacks?stacks[i].map(([seconds,,name])=>
      "&#10;"+name.replaceAll('"',"&quot;")+" · "+(100*seconds/n).toFixed(1)+"%").join(""):"");
    const columns=stacks?stacks[i].map(([seconds,color])=>`<i style="height:${100*seconds/n}%;--bar-color:${color}"></i>`).join(""):
      `<i style="height:${100*n/peak}%;--delay:${i*25}ms"></i>`;
    return `<span ${stacks?`class="stackedDay" style="--day:${(n/peak).toFixed(4)}"`:""} tabindex="0" role="img" aria-label="${label}" data-tip="${label}">${columns}</span>`;
  }).join("")}</div><div class="legend"><span>${series.length-1} days ago</span><span>Today</span></div>`;
}
function playGraph(g) {
  const data = playDays(g ? [g] : games);
  const total = data.reduce((a,b)=>a+b,0);
  return `<div class="trend"><div class="chartHead"><div><strong>${duration(total)}</strong> in 14 days</div><span>Sample playtime</span></div>
    ${activityLine(data)}</div>`;
}
function twitchGraph(g) {
  const data = twitchDays(g);
  return `<div class="trend twitch"><div class="chartHead"><div><strong>${fmt(data.at(-1))}</strong> viewers</div><span>${Math.ceil(data.at(-1)/43)} channels</span></div>
    ${dayBars(data,n=>fmt(n)+" viewers")}<small>Sample Twitch audience · daily snapshots</small></div>`;
}
// Hand-authored fixtures for the bundled games, keyed by Steam app ID.
// The numbers below are never imported from accounts or used for live records.
const gameProfiles = {
  1086940:["Quests completed","Dice checks passed","Companions",["Digital Deluxe Edition"],"Companion dialogue and co-op fixes","baldursgate3"],
  292030:["Contracts cleared","Gwent wins","Places discovered",["Hearts of Stone","Blood and Wine"],"A closer look at the new photo mode","witcher3"],
  1145360:["Escape attempts","Clears","Boons collected",["Original Soundtrack"],"Community challenge · fastest clear","hades"],
  367520:["Charms found","Bosses defeated","Grubs rescued",["Gods & Nightmares"],"A return to Hallownest","hollowknight"],
  1593500:["Artifacts found","Ravens found","Favors completed",[],"PC performance and controller support","godofwar"],
  275850:["Planets visited","Bases built","Species scanned",[],"Expedition preview · beyond the frontier","nomanssky"],
  1091500:["Gigs completed","Vehicles owned","Fast travel points",["Phantom Liberty"],"Night City update · vehicles and photo mode","cyberpunk2077"],
  1245620:["Bosses defeated","Great Runes","Sites of Grace",["Shadow of the Erdtree"],"Balance changes for weapons and spells","eldenring"],
  1174180:["Missions completed","Legendary animals","Challenges cleared",[],"Frontier dispatch · this week’s bonuses","reddeadredemption2"],
  39210:["Duties completed","Jobs leveled","Mounts collected",["Dawntrail"],"Eorzea roundup · trial and raid preview","finalfantasy14"],
  413150:["Crops harvested","Festivals attended","Fish species",["Original Soundtrack"],"Farm showcase · seasonal layouts","stardewvalley"],
  814380:["Deflections","Bosses defeated","Skills learned",[],"Community spotlight · boss rush","sekiro"],
  1151640:["Machines hunted","Tallnecks","Quests completed",["The Frozen Wilds"],"Exploring the frozen frontier","horizonzerodawn"],
  753640:["Loops","Planets visited","Rumors found",["Echoes of the Eye"],"Behind the scenes · composing the soundtrack","outerwilds"],
  620:["Portals placed","Co-op chambers","Tests solved",[],"Community test chamber roundup","portal2"],
  588650:["Runs","Bosses defeated","Blueprints",["Return to Castlevania","The Queen and the Sea"],"New route ideas for your next run","deadcells"],
  105600:["Resources mined","Bosses defeated","NPCs housed",["Official Soundtrack"],"Community builds · underground cities","terraria"],
  632360:["Stages cleared","Survivors","Items discovered",["Survivors of the Void","Seekers of the Storm"],"Survivor changes and item tuning","riskofrain2"],
  489830:["Quests completed","Dragons slain","Locations found",["Anniversary Upgrade"],"Creator spotlight · new adventures","skyrimspecialedition"],
  1466860:["Matches played","Victories","Masteries",["The Sultans Ascend"],"Season preview · maps and balance","ageofempiresiv"],
  1085660:["Strikes","Raids completed","Exotics found",["The Final Shape","Lightfall"],"This week’s activities and rewards",""],
  1172470:["Matches played","Wins","Knockdowns",[],"Ranked rotation and legend updates",""],
  570:["Matches played","Wins","Assists",[],"Hero balance and map changes",""],
  1240440:["Matches played","Wins","Medals",["Campaign"],"Forge spotlight · community playlists",""],
  578080:["Matches played","Wins","Eliminations",[],"Battlegrounds map rotation",""]
};
function gameSections(g,tab,panel,perf,achievements) {
  const [a,b,c,dlcs,story,mods] = gameProfiles[g.id];
  const store = "https://store.steampowered.com/";
  const community = "https://steamcommunity.com/app/"+g.id+"/";
  const link = (url,text)=>`<a href="${url}">${text} <span aria-hidden="true">↗</span></a>`;
  const score = 81 + (g.i * 7 + 5) % 17;
  const positive = Math.min(99,score + g.i % 5);
  const rating = prefs.ratings?.[g.id];
  const review = panel("Game score","star",`
    <div class="scoreRow">
      <div class="scoreDial" style="--score:${score}%"><strong>${score}</strong></div>
      <div><b>${positive}% positive</b><small>${fmt(12423+g.i*3317)} sample reviews</small>
      ${link(community+"reviews/","Read Steam reviews")}</div>
    </div>
    <label class="personalScore">Your rating<select id="rating">${options(["Unrated",...Array.from({length:10},(_,i)=>(10-i)+" / 10")],rating)}</select></label>`);
  const news = `<a class="newsBanner" href="${steamStoreUrl}news/app/${g.id}" target="_blank" rel="noopener noreferrer">View game news ↗</a>`;
  const workshop = [620,588650,105600,570].includes(g.id);
  const extras = panel("DLC & extras","layers",`
    <div class="gameLinks">${link(steamStoreUrl+"app/"+g.id+"/","Steam page")}${news}</div>
    ${dlcs.map((pack,j)=>`<p>${pack}</p>`).join("") || "<small>No add-ons in this preview.</small>"}
    <div class="gameLinks">${workshop?link(community+"workshop/","Steam Workshop"):""}${mods?link("https://www.nexusmods.com/"+mods,"Nexus Mods"):""}${link(community+"guides/","Guides")}</div>`);
  const gameplay = panel("Your gameplay","activity", g.h ?
    stats([[a,Math.max(1,Math.floor(g.h*.64))],[b,Math.max(1,Math.floor(g.h*.048))],[c,Math.ceil(g.h*.52)]])+
    `<small>Sample progress · ${g.name}</small>` : "<p>Play a session to start tracking progress.</p>", "Gameplay");
  if(tab==="Gameplay"){
    const sessions = Math.ceil(g.h/1.6);
    return gameplay + insight(g,panel) + panel("Session breakdown","clock-3",g.h?stats([
      ["Sessions",sessions],["Average session",duration(Math.round(g.h*60/sessions))],["Longest session","3h 24m"],
      ["Favorite time","Evening"],["Last session","1h 18m"],["Average FPS",g.fps]
    ]):"<p>No sessions yet.</p>") + panel("Recent activity","clock-3",playGraph(g));
  }
  return `<div class="gameColumn">${gameplay}${panel("Recent activity","clock-3",playGraph(g),"Activity")}
    ${panel("Achievements","trophy",achievements,"Achievements")}${guidePanel(g,panel)}${panel("Last session","activity",perf,"Performance")}</div>
    <div class="gameColumn">${notesPanel(g,panel)}${review}${panel("Twitch","users",twitchGraph(g))}${extras}</div>`;
}
document.addEventListener("change",e=>{
  if(e.target.id!=="rating" || !selected) return;
  prefs.ratings ??= {};
  prefs.ratings[selected.id]=e.target.value;
  save();
});

function activityLine(series,format=duration,label="Daily playtime"){
  const peak=Math.max(1,...series);
  const pts=series.map((n,i)=>[600*i/(series.length-1),85-77*n/peak]);
  let path="M"+pts[0].join(" ");
  pts.slice(1).forEach(([x,y],i)=>{
    const mid=(x+pts[i][0])/2;
    path+=` C${mid} ${pts[i][1]} ${mid} ${y} ${x} ${y}`;
  });
  return `<div class="activityLine"><svg viewBox="0 0 600 90" preserveAspectRatio="none" class="graph" aria-label="${label}">
    <defs><linearGradient id="activityFade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".4"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 22H600 M0 50H600 M0 78H600" stroke="currentColor" opacity=".18"/>
    <path d="${path} L600 90 H0 Z" fill="url(#activityFade)"/>
    <path class="trace" pathLength="1" d="${path}" stroke="currentColor" fill="none" stroke-width="2.4"/></svg>
    ${dayBars(series,format)}</div>`;
}
function insight(g,panel){
  const days=playDays([g]), week=days.slice(7).reduce((a,b)=>a+b), before=days.slice(0,7).reduce((a,b)=>a+b);
  const dates=days.filter(Boolean);
  const main=12+g.i*2;
  const typical=g.h?duration(Math.round(g.h*60/Math.ceil(g.h/1.6))):"—";
  return panel("Playing habits","clock-3",stats([
    ["This week",duration(week)],["Previous week",duration(before)],["Active days",dates.length+" / 14"],
    ["Busiest day",dates.length?duration(Math.max(...dates)):"—"],["Average session",typical],["Achievements left",g.total-g.done]
  ])) + panel("Completion estimates","activity",["Main story","Story + extras","Completionist"].map((n,j)=>{
    const hours=Math.round(main*[1,1.65,2.4][j]);
    return `<div class="history">${n}<strong>${hours}h</strong></div><progress max="100" value="${hours/(main*2.4)*100}"></progress>`;
  }).join("")+"<small>Sample estimates · Independent of your save progress</small>");
}


const gameGuide=[
  ["Solo · Co-op","Build a party, negotiate with rival factions and use the terrain to turn a fight. Choices can change who stays with you."],
  ["Solo","Follow Geralt through the Northern Kingdoms. Investigate monster contracts, prepare oils and potions, and choose which alliances to keep."],
  ["Solo","Fight out of the Underworld with a different combination of Olympian boons on each attempt. Return home to unlock weapons and new conversations."],
  ["Solo","Explore the interconnected ruins of Hallownest. New movement abilities open shortcuts and hidden routes through familiar rooms."],
  ["Solo","Travel through Norse realms with Atreus, solving environmental puzzles and upgrading Kratos’s armor and axe."],
  ["Solo · Online co-op","Chart star systems, catalogue life, build bases and upgrade your fleet. Expeditions offer a more structured route through the galaxy."],
  ["Solo","Take contracts across Night City as V. Build around hacking, stealth or direct combat, then follow the stories of the people you meet."],
  ["Solo · Online co-op · PvP","Explore the Lands Between, uncover legacy dungeons and experiment with weapons, spells and spirit summons."],
  ["Solo · Online","Ride with the Van der Linde gang as Arthur Morgan. Between story missions, track wildlife, hunt bounties and explore frontier towns."],
  ["Online · Co-op · PvP","Follow the main scenario through Eorzea, switch jobs on one character and team up for dungeons, trials and raids."],
  ["Solo · Co-op","Restore a farm over changing seasons. Plan crops, fish, explore the mines and develop friendships in Pelican Town."],
  ["Solo","Recover a kidnapped heir by mastering timed deflections, breaking enemy posture and choosing the right prosthetic tool."],
  ["Solo","Hunt machines in an open world as Aloy. Scan for weak points, harvest parts and investigate the ruins of an earlier civilization."],
  ["Solo","Explore a miniature solar system caught in a time loop. Use your ship log to connect clues between planets."],
  ["Solo · Co-op","Use paired portals to move through test chambers. A separate two-player campaign adds a second set of portals."],
  ["Solo","Fight through shifting levels, choose a route at each junction and unlock new gear for future runs."],
  ["Solo · Co-op · PvP","Dig for ores, build homes for NPCs and tackle bosses that transform the world and unlock new materials."],
  ["Solo · Co-op","Stack items and fight through successive stages as the difficulty rises. Decide when to activate the teleporter and move on."],
  ["Solo","Explore Skyrim as the Dragonborn, learn shouts and follow guild quest lines alongside the main story."],
  ["Solo · Online co-op · PvP","Lead a civilization through four ages. Balance resource gathering, technological upgrades and military expansion."],
  ["Online · Co-op · PvP","Build a Guardian around subclasses and gear. Join a fireteam for strikes and raids or compete in the Crucible."],
  ["Online · PvP","Choose a Legend and coordinate abilities with your squad as the playable area shrinks."],
  ["Online · PvP","Draft a hero and coordinate lanes, objectives and team fights to destroy the opposing Ancient."],
  ["Solo · Co-op · PvP","Explore Zeta Halo in the campaign or join arena matches and large-scale multiplayer battles."],
  ["Online · PvP","Choose a landing zone, find equipment and rotate into the safe zone to be the last player or squad standing."]
];
function guidePanel(g,panel){
  const [modes,summary]=gameGuide[g.i];
  return panel("About the game","layers",`<p class="synopsis">${summary}</p><small>${genres[g.i]} · ${modes}</small>`);
}
function notesPanel(g,panel){
  return panel("Next session","activity",`<label class="journal"><textarea aria-label="Next session notes" maxlength="1200" placeholder="Save a goal, build idea or reminder…" data-game="${g.id}"></textarea></label><small>Saved on this device</small>`);
}
document.addEventListener("input",e=>{
  if(!e.target.matches(".journal textarea[data-game]")) return;
  prefs.journal??={};
  prefs.journal[e.target.dataset.game]=e.target.value;
  save();
});


// Local recordings are stored independently from preview game statistics.
const meters=[
  ["Game CPU","%"],["Game RAM","MB"],["PC CPU","%"],["PC RAM","GB"],
  ["GPU load","%"],["GPU temperature","°C"],["VRAM","MB"],["GPU power","W"]
];
const activityWindow=30*24*60*60*1000;
const sessionEnd=s=>s.start+s.elapsed*1000;
// Unknown for sessions recorded before active play was measured. Never treat that as zero.
const activeSeconds=s=>Number.isFinite(s.active) && s.active>=0?Math.min(s.active,s.elapsed):null;
// Compares what the server last accepted with the session as it is now. Restored sessions came from the server.
const sessionBackedUp=s=>!!s.restoredFrom || (!!s.backedUp && s.backedUp.elapsed===s.elapsed && s.backedUp.done===!!s.done);
const formatMeter=(v,i)=>v==null?"—":Number(v).toFixed(1)+" "+meters[i][1];
const formatPlaytime=seconds=>seconds>=60?duration(Math.floor(seconds/60)):Math.floor(seconds)+"s";
let historyPC=[], currentPC=null, metricPC=2, saveFailed=false;
let timelineMetric=2,timelineRange=location.protocol==="https:"?"hour":"all";
try {
  const saved=JSON.parse(localStorage.nexusSessions||"[]");
  if(Array.isArray(saved)) historyPC=saved;
}catch{}
// Frees browser storage without losing any session's summary.
function dropOldestGraphs(){
  const detailed=historyPC.filter(s=>s.points?.length).sort((a,b)=>a.start-b.start);
  for(const session of detailed.slice(0,Math.ceil(detailed.length/10))){
    session.points=[];
    if(session===currentPC)session.sampleTimes=[];
    else delete session.sampleTimes;
  }
  return detailed.length>0;
}
function saveHistory(){
  for(;;){
    try{
      if(typeof accountScope!=="undefined" && accountScope)storeAccountData("activity",historyPC);
      else localStorage.nexusSessions=JSON.stringify(historyPC);
      saveFailed=false;
      return;
    }catch(error){
      if(error.name!=="QuotaExceededError" || !dropOldestGraphs()){saveFailed=true;return}
    }
  }
}
function persistPC(){
  saveHistory();
  if(typeof accountScope!=="undefined" && accountScope && !currentPC)scheduleNexusSync();
}
function recordCommand(op,args={}){
  if(document.body.classList.contains("nativeFrame")) window.chrome.webview.postMessage({op,...args});
}
function activityPage(){
  return `<div class="stage activityStage"><div class="stageArt"></div>
      <div class="activityHeader"><h1>Activity</h1>${location.origin==="https://launcher.nexus.example"?'<button onclick="openActivityBackup()">Sync and restore</button><button onclick="openCloudFiles()">Cloud files</button>':""}
        ${window.launcher?`<label class="recordSwitch">Automatically record detected games <input type="checkbox" ${prefs.autoRecord===false?"":"checked"} onchange="setAutoRecord(this.checked)"></label>`:""}</div>
      <div class="activityLead"><h2>Last 30 days</h2><p></p>${recordButton()}</div>
      <div class="stageStrip" id="activityFacts"></div></div>
    <div class="activityColumns"><section id="activitySummary" aria-label="Recorded playtime in the last 30 days"></section>
    ${recorder(null,true)}
    <section class="recorder activityTimeline" aria-labelledby="activityTimelineTitle">
      <div class="bar">
        <h2 id="activityTimelineTitle">PC usage timeline</h2>
        <div class="timelineControls">
          <label>Metric <select id="timelineMetric" aria-label="Timeline metric" onchange="timelineMetric=Number(this.value);refreshActivityTimeline()">
            ${meters.map(([label,unit],i)=>`<option value="${i}" ${i===timelineMetric?"selected":""}>${label} (${unit})</option>`).join("")}
          </select></label>
          <label>Range <select id="timelineRange" aria-label="Timeline range" onchange="timelineRange=this.value;refreshActivityTimeline()">
            ${[["hour","Last hour"],["all","All recordings"],["1","Last 24 hours"],["7","Last 7 days"],["30","Last 30 days"]].map(([value,label])=>
              `<option value="${value}" ${value===timelineRange?"selected":""}>${label}</option>`).join("")}
          </select></label>
        </div>
      </div>
      <div id="activityTimelinePlot"></div>
      <div id="activityPCAverages"></div>
    </section></div>
    ${typeof nexusAccount!=="undefined" && nexusAccount?'<section class="activityServer"><div class="bar"><h2>Server statistics</h2><button id="refreshServer">Refresh</button></div><div id="serverFrame"></div></section>':""}`;
}
function refreshActivityTimeline(){
  const plot=$("#activityTimelinePlot");
  if(!plot)return;
  const now=Date.now();
  const idle=typeof accountScope!=="undefined" && accountScope?storedAccountData("baselinePC",[]):[];
  const idleSeries=idle.map(([time,row])=>({time,value:row[timelineMetric]}));
  const averages=$("#activityPCAverages");
  if(averages){
    const gaming=historyPC.reduce((total,s)=>{
      const sample=s.values?.[timelineMetric];
      if(sample?.n){total.sum+=sample.sum;total.n+=sample.n}
      return total;
    },{sum:0,n:0});
    const outside=idleSeries.filter(point=>Number.isFinite(point.value));
    const fps=historyPC.filter(s=>Number.isFinite(s.averageFPS));
    const latest=idleSeries.at(-1), active=currentPC?.points?.at(-1);
    averages.replaceChildren();
    for(const [name,value] of [
      ["Current",formatMeter(active?active[timelineMetric]:now-latest?.time<90000?latest.value:null,timelineMetric)],
      ["Gaming average",formatMeter(gaming.n?gaming.sum/gaming.n:null,timelineMetric)],
      ["Outside games",formatMeter(outside.length?outside.reduce((sum,p)=>sum+p.value,0)/outside.length:null,timelineMetric)],
      ["Last recorded FPS",fps.length?fps[0].averageFPS.toFixed(1):"—"]]){
      const cell=document.createElement("div"),number=document.createElement("strong");
      number.textContent=value;cell.append(name,number);averages.append(cell);
    }
    if(fpsProblem){
      const note=document.createElement("p");
      note.id="fpsProblem";
      note.setAttribute("role","status");
      note.textContent="FPS was not recorded. "+fpsProblem;
      averages.append(note);
    }
  }
  const sessions=historyPC.filter(s=>Number.isFinite(s?.start) && s.start<=now &&
    Number.isFinite(s.elapsed) && s.elapsed>=0)
    .map(session=>({session,start:session.start,end:Math.min(now,sessionEnd(session))}))
    .sort((a,b)=>a.start-b.start);
  const all=timelineRange==="all";
  const first=Math.min(sessions[0]?.start??now,idle[0]?.[0]??now);
  const end=all?Math.max(first+1000,idle.at(-1)?.[0]??0,...sessions.map(s=>s.end)):now;
  const start=all?Math.min(first,end-60000):now-(timelineRange==="hour"?3600000:Number(timelineRange)*86400000);
  const [label,unit]=meters[timelineMetric];
  const shown=sessions.filter(s=>s.end>=start && s.start<=end);
  const baseline=idleSeries.map(point=>Number.isFinite(point.value)&&point.time>=start&&point.time<=end?point:null);
  let estimated=false;
  const series=shown.map(({session,end:sessionEndTime,start:sessionStart})=>{
    const points=Array.isArray(session.points)?session.points:[];
    const offsets=session.sampleTimes;
    return points.map((point,index)=>{
      if(!Number.isFinite(point?.[timelineMetric]))return null;
      const offset=offsets?.[index];
      const exact=Number.isFinite(offset);
      const time=exact?sessionStart+offset:Math.max(sessionStart,sessionEndTime-(points.length-1-index)*5000);
      if(time<start || time>end)return null;
      estimated ||= !exact;
      return {time,value:point[timelineMetric]};
    });
  });
  series.push(baseline);
  const samples=series.flat().filter(Boolean);
  const peak=Math.max(unit==="%"?100:1,...samples.map(point=>point.value));
  const x=time=>4+592*(time-start)/(end-start);
  const y=value=>86-76*value/peak;
  const paths=series.map((points,seriesIndex)=>{
    let path="";
    const dots=[];
    points.forEach((point,index)=>{
      if(!point)return;
      const connected=other=>other && Math.abs(other.time-point.time)<=(seriesIndex===series.length-1?45000:12000);
      path+=(connected(points[index-1])?"L":"M")+x(point.time)+" "+y(point.value)+" ";
      if(!connected(points[index-1])&&!connected(points[index+1]))
        dots.push(`<circle cx="${x(point.time)}" cy="${y(point.value)}" r="2"/>`);
    });
    return (path?`<path class="timelineSeries ${seriesIndex===series.length-1?"timelineBaseline":""}" d="${path}"/>`:"")+dots.join("");
  });
  const bands=shown.map(s=>`<rect class="timelineSession" x="${x(Math.max(start,s.start))}" y="91"
    width="${Math.max(1,x(Math.min(end,s.end))-x(Math.max(start,s.start)))}" height="7">
    <title>${gameLabel(s.session)} · ${new Date(s.start).toLocaleString()} to ${new Date(s.end).toLocaleString()}</title></rect>`);
  const format=new Intl.DateTimeFormat(undefined,{...(end-start>86400000?{month:"short",day:"numeric"}:{}),...(end-start<=2*86400000?{hour:"numeric",minute:"2-digit"}:{})});
  const labels=[start,start+(end-start)/2,end].map(time=>`<time datetime="${new Date(time).toISOString()}">${format.format(time)}</time>`);
  plot.innerHTML=`<div class="timelineChart">
    <div class="timelineScale"><span>${formatMeter(peak,timelineMetric)}</span><span>${formatMeter(0,timelineMetric)}</span></div>
    <div><svg class="graph" role="img" aria-label="${label} across ${shown.length} recorded ${shown.length===1?"session":"sessions"}"
      viewBox="0 0 600 100" preserveAspectRatio="none">
      <path class="timelineGrid" d="M4 10H596 M4 48H596 M4 86H596"/>
      ${paths.join("")}${bands.join("")}
    </svg><div class="timelineDates">${labels.join("")}</div></div></div>
    <div class="timelineKey"><span>Gaming</span><span>Outside games</span></div>
    <small>Bars show recorded game sessions. Gaps show time without a recording.
    ${samples.length?"":"No "+label+" readings in this range."}${estimated?" Older reading times are estimated.":""}</small>`;
}
function recordBaselinePC(at, readings){
  if(typeof accountScope==="undefined" || !accountScope)return;
  const values=storedAccountData("baselinePC",[]);
  values.push([at,readings]);
  try{storeAccountData("baselinePC",values.slice(-2880))}catch{}
  refreshActivityTimeline();
}
function setAutoRecord(enabled){
  prefs.autoRecord=enabled;
  save();
  recordCommand("autoRecord",{pid:enabled?1:0});
}
function recordingDays(cutoff, now){
  const day=new Date(cutoff);
  day.setHours(0,0,0,0);
  const days=[];
  while(+day<=now){
    const start=+day;
    day.setDate(day.getDate()+1);
    days.push({start:Math.max(cutoff,start),end:Math.min(now,+day),seconds:0});
  }
  return days;
}
const appIdOf=id=>typeof id==="string"?/^steam:(\d+)$/.exec(id)?.[1]:games.find(game=>game.id===id)?.id;
// Best picture first.
function activityArt(app){
  const fixture=games.find(game=>String(game.id)===String(app));
  return fixture?[art(fixture,true)]:["library_hero","header"].map(name=>"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"+app+"/"+name+".jpg");
}
function refreshActivity(){
  const summary=$("#activitySummary");
  if(!summary)return;
  const server=$("#serverFrame");
  if(server && !server.dataset.ready){
    server.dataset.ready="true";
    setupServerDashboard(server,$("#refreshServer"))();
  }
  refreshActivityTimeline();
  const open=new Set([...summary.querySelectorAll("details[open]")].map(el=>el.dataset.game));
  const focused=summary.contains(document.activeElement)?document.activeElement.parentElement.dataset.game:undefined;
  const now=Date.now(), cutoff=now-activityWindow;
  const days=recordingDays(cutoff,now);
  const contributions=days.map(()=>new Map());
  const byGame=new Map();
  for(const session of historyPC){
    if(session===currentPC)continue;
    const end=Math.min(now,sessionEnd(session));
    const start=Math.max(cutoff,session.start);
    const seconds=(end-start)/1000;
    if(!Number.isFinite(seconds)||seconds<=0)continue;
    const key=JSON.stringify(session.id);
    if(!byGame.has(key)){
      byGame.set(key,{key,id:session.id,label:gameLabel(session),seconds:0,count:0,active:0,activeCount:0,last:0,frameSum:0,frameSeconds:0,
        values:meters.map(()=>({n:0,sum:0,peak:0}))});
    }
    const game=byGame.get(key);
    for(const [index,day] of days.entries()){
      if(day.start>=end)break;
      const overlap=Math.max(0,Math.min(end,day.end)-Math.max(start,day.start))/1000;
      day.seconds+=overlap;
      if(overlap)contributions[index].set(key,(contributions[index].get(key)||0)+overlap);
    }
    game.seconds+=seconds;
    if(Number.isFinite(session.averageFPS)){game.frameSum+=session.averageFPS*seconds;game.frameSeconds+=seconds}
    game.count++;
    const active=activeSeconds(session);
    if(active!==null){game.active+=Math.min(active,seconds);game.activeCount++}
    game.last=Math.max(game.last,end);
    if(session.points?.some(point=>point.some(Number.isFinite)) &&
        (!game.latestGraph || session.start>game.latestGraph.start))game.latestGraph=session;
    game.values.forEach((value,i)=>{
      const sample=session.values?.[i];
      if(!sample?.n)return;
      value.n+=sample.n;
      value.sum+=sample.sum;
      value.peak=Math.max(value.peak,sample.peak);
    });
  }
  const ranked=[...byGame.values()].sort((a,b)=>b.seconds-a.seconds||b.last-a.last);
  const total=ranked.reduce((sum,g)=>sum+g.seconds,0);
  const sessionCount=ranked.reduce((sum,g)=>sum+g.count,0);
  const activeCount=ranked.reduce((sum,g)=>sum+g.activeCount,0);
  const activeLabel=g=>!g.activeCount?"Active play not recorded":formatPlaytime(g.active)+" active play"+
    (g.activeCount<g.count?` in ${g.activeCount} of ${g.count} sessions`:"");
  const colors=new Map(ranked.map((game,index)=>[game.key,
    ["#a993fa","#70a9de","#73c5ad","#ef9c7a","#e0c779","#e184ae"][index]||`hsl(${index*137.5%360} 65% 64%)`]));
  const stacks=contributions.map(day=>ranked.filter(g=>day.has(g.key)).map(g=>[day.get(g.key),colors.get(g.key),g.label]));
  const played=days.filter(day=>day.seconds>0).length;
  $(".activityLead p").innerHTML=ranked.length?`${ranked.length>1?`${ranked[0].label} took ${Math.round(100*ranked[0].seconds/total)}% of your playtime`:`You played ${ranked[0].label}`}, and you played on ${played} ${played===1?"day":"days"}.`:
    "No recorded playtime yet. Start a game and Nexus records it, or choose Record session.";
  const lead=appIdOf(ranked[0]?.id);
  $(".activityStage .stageArt").style.backgroundImage=lead?activityArt(lead).map(url=>`url("${url}")`).join(","):"none";
  $(".activityStage .stageArt").classList.toggle("shown",!!lead);
  $("#activityFacts").innerHTML=[
      ["Time open",formatPlaytime(total)],
      ["Active play",activeCount?formatPlaytime(ranked.reduce((sum,g)=>sum+g.active,0)):"Not recorded"],
      ["Games played",ranked.length],
      ["Sessions",sessionCount]
    ].map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join("");
  summary.innerHTML=`${ranked.length?`<div class="activitySplit"><section class="trend" aria-label="Daily recorded playtime">
      <h3>Time open each day</h3>
      ${dayBars(days.map(day=>day.seconds),formatPlaytime,new Date(now),stacks)}
    </section>
    <section class="activityTop" aria-label="Top games"><h3>Top games</h3><ol class="activityGames">${ranked.map(g=>{
      const key=encodeURIComponent(g.key);
      return `<li><details data-game="${key}" ${open.has(key)?"open":""}>
        <summary><span><strong style="--game-color:${colors.get(g.key)||"var(--dim)"}">${g.label}</strong><small>${g.count} ${g.count===1?"session":"sessions"} · ${activeLabel(g)} · ${relativeDay(g.last)}</small></span><span class="gameShare">${(100*g.seconds/total).toFixed(1)}%<b>${formatPlaytime(g.seconds)}</b><small>open</small></span><i class="shareBar" style="--share:${(100*g.seconds/total).toFixed(1)}%;--game-color:${colors.get(g.key)}"></i></summary>
        <div class="activityPerformance">
          <table><caption>PC performance across these sessions</caption>
            <thead><tr><th scope="col">Metric</th><th scope="col">Average</th><th scope="col">Peak</th></tr></thead>
            <tbody>${g.values.map(({n,sum,peak},i)=>`<tr><th scope="row">${meters[i][0]}</th>
              <td>${formatMeter(n?sum/n:null,i)}</td><td>${formatMeter(n?peak:null,i)}</td></tr>`).join("")}</tbody>
          </table>
          <small>${g.frameSeconds?"Average FPS "+(g.frameSum/g.frameSeconds).toFixed(1)+" · ":""}Full-session measurements · Dashes indicate missing readings</small>
          ${g.latestGraph?`<button type="button" data-session="${Number(g.latestGraph.start)}">View latest session graph</button>`:""}
        </div></details></li>`;
    }).join("")}</ol></section></div>
    <p class="quiet activityHow">${activeCount && activeCount<sessionCount?`<span class="activeCoverage">Active play covers ${activeCount} of ${sessionCount} sessions. It is unknown for the rest.</span> `:""}Time open is how long the game ran. Active play is time with the game in front and input in the last 10 minutes. Based on sessions recorded in Nexus on this device.</p>`:""}`;
  [...summary.querySelectorAll(".activityGames summary")].forEach((row,index)=>{
    const app=appIdOf(ranked[index].id);
    if(!app)return;
    const image=document.createElement("img");
    image.alt="";
    image.loading="lazy";
    image.className="activityGameArt";
    image.onerror=()=>image.remove();
    image.src=activityArt(app).at(-1);
    row.querySelector("span").prepend(image);
  });
  [...summary.querySelectorAll("details")].find(el=>el.dataset.game===focused)?.querySelector("summary").focus({preventScroll:true});
  summary.onclick=event=>{
    const button=event.target.closest("button[data-session]");
    const select=$("#sessionPC");
    if(!button || !select)return;
    const session=historyPC.find(item=>item.start===Number(button.dataset.session));
    if(!session)return;
    if(!session.points.some(point=>Number.isFinite(point[metricPC])))
      metricPC=meters.findIndex((_,i)=>session.points.some(point=>Number.isFinite(point[i])));
    select.value=button.dataset.session;
    updateReadings(session);
    select.focus({preventScroll:true});
    select.scrollIntoView({block:"nearest"});
  };
}
function recordButton(){
  return `<button class="primary" id="startPC" ${currentPC?"hidden":""} onclick="pickGame(recorderFilter())">Record session</button>`;
}
function recorder(g,allSessions=false){
  const filter=g?.key||g?.id||0;
  const canRecord=!g?.key || g.id;
  return `<div class="recorder" data-filter="${encodeURIComponent(filter)}" data-local="${!!g?.key}" data-all="${allSessions}">
    <div class="bar"><h2>${allSessions?"Recorded sessions":"PC performance"}</h2>${canRecord&&!allSessions?recordButton():""}</div>
    <div id="pcBody">${sessionPanel(filter,allSessions)}</div></div>`;
}
function recorderFilter(){
  const {filter,local}=$(".recorder[data-all]").dataset;
  return local==="true"?decodeURIComponent(filter):Number(filter);
}
function sessionPanel(filter,allSessions){
  const local=typeof filter==="string" || window.localLibraryActive?.() && !filter;
  const sessions=allSessions?historyPC:historyPC.filter(s=>(typeof s.id==="string")===!!local && (!filter||s.id===filter));
  const showing=sessions.find(s=>s.start===Number($("#sessionPC")?.value))||sessions[0];
  const running=currentPC?`<button class="stopPC" onclick="recordCommand('stop')">● Recording ${gameLabel(currentPC)} · Stop</button>`:"";
  const strip=allSessions && sessions.length>1?`<div class="sessionStrip" role="group" aria-label="Latest recordings">${sessions.slice(0,8).map(s=>
    `<button data-start="${Number(s.start)}" class="${s===showing?"active":""}" aria-pressed="${s===showing}" onclick="chooseSession(${Number(s.start)})"><b>${gameLabel(s)}</b><small>${sessionDate(s.start)}</small><small>${s===currentPC?"Recording now":formatPlaytime(s.elapsed)+" open"}${Number.isFinite(s.averageFPS)?" · "+Math.round(s.averageFPS)+" FPS":""}</small></button>`).join("")}</div>`:"";
  return running+strip+(showing?`<select aria-label="Recorded session" id="sessionPC" onchange="refreshPC()">${sessions.map(s=>`<option value="${Number(s.start)}" ${s===showing?"selected":""}>${gameLabel(s)} · ${new Date(s.start).toLocaleString()}</option>`).join("")}</select><div id="readings">${readings(showing)}</div>`:
    `<p>${document.body.classList.contains("nativeFrame")?"Choose a game and its running process to record CPU, memory and supported NVIDIA sensors every five seconds. Recording ends when the process exits.":"Open Nexus Launcher.exe to record a running game. No sessions recorded here."}</p>`);
}
const sessionDate=time=>new Date(time).toLocaleString(undefined,{weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"});
function chooseSession(start){
  $("#sessionPC").value=start;
  refreshPC();
  $(`.sessionStrip [data-start="${start}"]`)?.focus({preventScroll:true});
}
// The last 30 days of one game's recordings, or null without any.
function recordedMonth(key){
  const now=Date.now(),cutoff=now-activityWindow,days=recordingDays(cutoff,now);
  let open=0,active=0,known=0,count=0,frames=0,frameSeconds=0;
  for(const session of historyPC){
    if(session===currentPC || session.id!==key)continue;
    const start=Math.max(cutoff,session.start),end=Math.min(now,sessionEnd(session)),seconds=(end-start)/1000;
    if(!Number.isFinite(seconds) || seconds<=0)continue;
    for(const day of days)day.seconds+=Math.max(0,Math.min(end,day.end)-Math.max(start,day.start))/1000;
    open+=seconds;count++;
    const played=activeSeconds(session);
    if(played!==null){active+=Math.min(played,seconds);known++}
    if(Number.isFinite(session.averageFPS)){frames+=session.averageFPS*seconds;frameSeconds+=seconds}
  }
  if(!count)return null;
  return {days:days.map(day=>day.seconds),stats:[["Time open",formatPlaytime(open)],
    ["Active play",known?formatPlaytime(active):"Not recorded"],["Sessions",count],
    ["Average FPS",frameSeconds?(frames/frameSeconds).toFixed(0):"—"]],
    note:known && known<count?`Active play covers ${known} of ${count} sessions. It is unknown for the rest.`:""};
}
function gameLabel(session){
  const span=document.createElement("span");
  span.textContent=session.name || games.find(g=>g.id===session.id)?.name || "Game";
  return span.innerHTML;
}
function pickGame(id){
  if(!document.body.classList.contains("nativeFrame")){
    show("<h2>Desktop feature</h2><p>Open Nexus Launcher.exe to record a running game.</p>");return;
  }
  const local=typeof id==="string" || window.localLibraryActive?.() && !id;
  const choices=local?realGames().filter(g=>g.id).sort(localSort("Title")):games;
  if(!choices.length){show("<h2>Record session</h2><p>Add or rescan an installed game first.</p>");return}
  show(`<h2>Record session</h2><label class="setting">Game<select id="pcGame"></select></label>
    <label class="setting">Running window<select id="pcProcess"></select></label>
    <p>Choose the game itself. Nexus records from now until you stop or the process exits. Session summaries for the last 30 days, older ones not yet backed up, and detailed graphs for the latest 30 sessions stay on this device. Older graphs go first if storage fills up.</p>
    <button onclick="recordCommand('processes')">Refresh list</button><button class="primary" id="confirmPC" disabled>Start recording</button>`);
  $("#pcGame").replaceChildren(...choices.map(g=>new Option(g.name,g.id,false,(local?g.key:g.id)===id)));
  $("#confirmPC").onclick=()=>{
    const game=choices[$("#pcGame").selectedIndex];
    const installed=local?localTitles.find(t=>t.key===game.key):game;
    if(!installed){show("<h2>Record session</h2><p>The game was removed. Select an installed game.</p>");return}
    recordCommand("record",{id:installed.id,pid:Number($("#pcProcess").value),draft:local?"local":""});
    modal.close();
  };
  recordCommand("processes");
}
let fpsProblem="";
function meterEvent(m){
  if(m.apps){
    const select=$("#pcProcess");
    if(!select)return;
    select.replaceChildren(...m.apps.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>new Option(p.name+" · "+p.pid,p.pid)));
    $("#confirmPC").disabled=!m.apps.length;
    return;
  }
  if(m.recordError){show("<h2>Could not record</h2><p>Choose an accessible game that is still running.</p>");return}
  if(m.record){
    fpsProblem="";
    document.body.classList.add("recordingPC");
    launching="";
    currentPC={id:m.recordKey||m.record,name:m.recordName,start:Date.now(),elapsed:0,points:[],sampleTimes:[],values:meters.map(()=>({n:0,sum:0,peak:0}))};
    if(m.recordKey)saveLocal(m.recordKey,"lastRecorded",currentPC.start);
    historyPC.unshift(currentPC);
    const cutoff=currentPC.start-activityWindow;
    // Keep recordings the server has not confirmed. Earlier versions only noted the time of the last backup,
    // which is enough for a finished session that has no confirmation of its own.
    const lastBackup=typeof accountScope!=="undefined" && accountScope?storedAccountData("lastBackup",0):0;
    const confirmed=s=>sessionBackedUp(s) || (!s.backedUp && s.done && sessionEnd(s)<=lastBackup);
    historyPC=historyPC.filter((s,i)=>i<30||sessionEnd(s)>cutoff||!confirmed(s));
    for(const session of historyPC.slice(30)){
      session.points=[];
      delete session.sampleTimes;
    }
    if($("#sessionPC"))$("#sessionPC").selectedIndex=-1;
  }else if(currentPC && m.sample){
    fpsProblem=m.fpsError||"";
    currentPC.elapsed=m.elapsed;
    if(Number.isFinite(m.active))currentPC.active=Math.min(m.active,m.elapsed);
    currentPC.points.push(m.sample.map(n=>n==null?null:Math.round(n*10)/10));
    currentPC.sampleTimes.push(Math.round(m.elapsed*1000));
    if(currentPC.points.length>720){
      currentPC.points.shift();
      currentPC.sampleTimes.shift();
    }
    m.sample.forEach((v,i)=>{
      if(v==null)return;
      const a=currentPC.values[i];a.n++;a.sum+=v;a.peak=Math.max(a.peak,v);
    });
  }else if(currentPC && m.finished!==undefined){
    document.body.classList.remove("recordingPC");
    if(m.gameClosed && typeof queueCloudFolders==="function")queueCloudFolders(currentPC);
    fpsProblem=Number.isFinite(m.averageFPS)?"":m.fpsError||"";
    if(Number.isFinite(m.averageFPS))currentPC.averageFPS=m.averageFPS;
    if(Number.isFinite(m.active))currentPC.active=Math.min(m.active,m.finished);
    currentPC.elapsed=m.finished;currentPC.done=true;currentPC=null;
    refreshActivity();
  }else return;
  persistPC();
  updateMotion();
  paintPlayState();
  if(m.record || m.sample)refreshActivityTimeline();
  if(m.sample && $("#readings") && Number($("#sessionPC").value)===currentPC.start) updateReadings(currentPC);
  else if(!m.sample) refreshPC();
}
function refreshPC(){
  if(!$("#pcBody"))return;
  if($("#startPC"))$("#startPC").hidden=!!currentPC;
  $("#pcBody").innerHTML=sessionPanel(recorderFilter(),$(".recorder[data-all]").dataset.all==="true");
}
function updateReadings(s){
  const focus=document.activeElement?.dataset.metric;
  $("#readings").innerHTML=readings(s);
  document.querySelectorAll(".sessionStrip button").forEach(node=>{
    const chosen=Number(node.dataset.start)===s.start;
    node.classList.toggle("active",chosen);
    node.setAttribute("aria-pressed",chosen);
  });
  if(focus!=null) $(`[data-metric="${focus}"]`)?.focus({preventScroll:true});
}
function chooseMeter(i){
  metricPC=i;
  updateReadings(historyPC.find(s=>s.start===Number($("#sessionPC").value)));
}
function readings(s){
  const hasPoints=s.points.length>0;
  const last=s.points.at(-1)||[];
  const data=s.points.slice(-120).map(p=>p[metricPC]);
  const peak=Math.max(1,...data.filter(n=>n!=null));
  let path="";
  const markers=[];
  data.forEach((n,j)=>{
    if(n==null)return;
    const x=data.length===1?300:4+592*j/(data.length-1);
    const y=84-76*n/peak;
    path+=(data[j-1]==null?"M":"L")+x+" "+y+" ";
    if(data[j-1]==null && data[j+1]==null)markers.push(`<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>`);
  });
  const a=s.values[metricPC];
  const active=activeSeconds(s), clock=seconds=>Math.floor(seconds/60)+"m "+Math.floor(seconds%60)+"s";
  return `<div class="pcCaption">${s===currentPC?"Recording":s.done?"Recorded":"Interrupted"} · ${clock(s.elapsed)} open · ${active===null?"Active play not recorded":clock(active)+" active play"}${saveFailed?" · Storage unavailable":""}</div>
    <div class="pcGrid">${meters.map(([label],i)=>`<button data-metric="${i}" class="${i===metricPC?"active":""}" aria-pressed="${i===metricPC}" onclick="chooseMeter(${i})"><small>${label}</small><b>${formatMeter(hasPoints?last[i]:s.values[i].n?s.values[i].sum/s.values[i].n:null,i)}</b></button>`).join("")}</div>
    <div class="pcSummary"><b>${meters[metricPC][0]}</b><span>Average ${formatMeter(a.n?a.sum/a.n:null,metricPC)}</span><span>Peak ${formatMeter(a.n?a.peak:null,metricPC)}</span></div>
    ${path?`<svg class="graph" role="img" aria-label="${meters[metricPC][0]} over the latest ${data.length} ${data.length===1?"sample":"samples"}" viewBox="0 0 600 90" preserveAspectRatio="none"><path d="M0 10H600 M0 47H600 M0 84H600" stroke="currentColor" opacity=".16"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2"/>${markers.join("")}</svg>`:""}
    <small>${hasPoints?`Latest ${data.length} samples · `:""}Full session averages and peaks · Dashes indicate missing readings</small>`;
}

