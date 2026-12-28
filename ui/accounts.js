
const sources=["Steam","Epic","GOG","Ubisoft","XIVLauncher","Manual"];
const sourceNames=["Steam","Epic Games","GOG Galaxy","Ubisoft Connect","XIVLauncher","Manual"];
const importedStores=["Epic","GOG"];
const storeConnections=new Map();
let localTitles=[], clients=[], linkedSteam="", owned=[], scanBusy=true, canSync=false;
let steamLoginPending=false, steamLoginError="";
const localPrefs=Object.create(null);
let ownershipCached=false;
let localTab="Overview", previewLibrary=false;
const dayMs=86400000;
const restartDays=()=>prefs.restartDays===30?30:60;
try { Object.assign(localPrefs, JSON.parse(localStorage.nexusRealGames || "{}")); } catch {}
for(const session of historyPC){
  if(typeof session?.id!=="string" || !Number.isFinite(session.start))continue;
  const record=localPrefs[session.id]??={};
  if(session.start>(record.lastRecorded||0))record.lastRecorded=session.start;
}
const enabled=p=>prefs.sources?.[p]!==false;
window.localLibraryActive=()=>!!window.launcher && !previewLibrary;
function startLauncher(send){
  window.launcher=send;
  paintAvatar();
  launcher("accounts");
  launcher("scan");
  launcher("autoRecord",{pid:prefs.autoRecord===false?0:1});
  if(area==="Library"&&!selected)render();
}
function launcherMessage(m){
  if(m.recentGames){sendRecentGames();return}
  if(m.launchFromLuma){launchLocal(m.launchFromLuma,true);return}
  if(importedStores.includes(m.storeConnection)){
    const previous=storeConnections.get(m.storeConnection);
    storeConnections.set(m.storeConnection,{...m,games:m.connected?(m.games ?? previous?.games ?? []):[]});
    if(!Array.isArray(m.games)){
      if($("#connections")&&modal.open)connections();
      return;
    }
  }
  if(m.steamStats){
    if(m.identity && m.identity===linkedSteam){
      statsByGame.set(String(m.steamStats),m);
      rememberProgress(m);
      if(selected && steamGameId(selected)===String(m.steamStats)){
        paintSteamStats(m);
        paintSortedGame(selected);
      }
    }
    return;
  }
  if(m.steamLoginError){
    steamLoginPending=false;
    steamLoginError=m.steamLoginError;
    if($("#connections")&&modal.open)connections();
    return;
  }
  if(m.launchedGame || m.launchNotice){
    if(m.launchedGame){
      const recent=localPrefs[m.launchedGame]?.launches || [];
      const now=Date.now();
      saveLocal(m.launchedGame,"launches",[...recent.filter(n=>n>now-14*dayMs),now]);
      saveLocal(m.launchedGame,"launched",now);
      if(selected?.key===m.launchedGame){
        selected.launched=localPrefs[m.launchedGame].launched;
        selected.status=localStatus(selected,Date.now(),localPrefs[m.launchedGame]?.status);
        $(".command select").options[0].textContent="Automatic ("+localStatus(selected)+")";
        nav();
        $(".steamLast").textContent=relativeDay(localRecent(selected));
        paintSortReason(selected);
        paintLaunchHistory(selected);
        drawPersonalTrend(selected,statsByGame.get(steamGameId(selected))?.achievements);
      }
      else if(!selected && localLibraryActive() && inLibrary()) render();
      return;
    }
    setLaunching("");
    show('<h2>Nexus</h2><p id="notice"></p>');
    $("#notice").textContent=m.launchNotice;
    scanBusy=false;
    return;
  }
  if(m.platforms){
    clients=m.platforms;
    if(linkedSteam!==m.steamIdentity){owned=[];statsByGame.clear();ownershipCached=false}
    linkedSteam=m.steamIdentity;canSync=m.canSync;
    steamLoginPending=m.steamLoginPending===true;
    if(linkedSteam)steamLoginError="";
    if(linkedSteam&&canSync)launcher("sync");
  }
  if(m.installedGames){localTitles=m.installedGames;libraryBanners.clear();scanBusy=false}
  if(m.steamOwned&&linkedSteam&&m.identity===linkedSteam){owned=m.steamOwned;ownershipCached=!!m.cached}
  scheduleSortFacts();
  if($("#connections")&&modal.open)connections();
  if(!localLibraryActive())return;
  if(selected?.key){
    const updated=realGames().find(g=>g.key===selected.key);
    if(updated) localDetails(updated, localTab, true);
    else render();
  }
  else if(!selected && inLibrary()) render();
}
// The Accounts part of Settings, also opened by the Connections button in the library.
function connections(){settings("Accounts")}
function accountSettings(){
  const rows=sources.slice(0,5).map((p,i)=>{
    const count=localTitles.filter(g=>g.platform===p && g.id).length;
    const client=clients.includes(p);
    return `<div class="integration"><div><b>${sourceNames[i]}</b><small>${client?"Client detected":"Client not found"} · ${count} installed</small></div>
      <button onclick="launcher('client',{draft:'${p}'})">${client?"Open client":"Get client"} ↗</button>
      <label>Show <input type="checkbox" aria-label="Show ${sourceNames[i]} games" ${enabled(p)?"checked":""} onchange="setSource('${p}',this.checked)"></label></div>`;
  }).join("");
  return `<div id="connections">
    ${window.nexusTransport?`<section class="steamConnect" aria-label="Nexus server"><b>Nexus server</b><p id="nexusConnectionStatus" role="status"></p>
    <div class="storeConnectionActions">${nexusAccount?`<button id="nexusSync" onclick="syncNexus()">Sync now</button><button onclick="openActivityBackup()">Sync and restore…</button>`:'<button id="nexusSignIn" class="primary" onclick="openNexusLogin()">Sign in to Nexus</button>'}
    ${nexusAccount || nexusRemembered?'<button id="nexusSignOut" onclick="signOutNexus()">Sign out</button>':""}</div></section>`:""}
    <section class="steamConnect" aria-label="Steam account"><b>Steam account</b><p id="steamIdentity"></p>
    <div class="storeConnectionActions">${linkedSteam?`${canSync?`<button id="steamSync" onclick="launcher('sync')">Sync games</button>`:""}<button id="steamUnlink" onclick="launcher('unlink')">Disconnect</button>`:`<button id="connectSteam" class="primary" ${steamLoginPending?'aria-disabled="true"':''} onclick="connectSteam()">Connect Steam ↗</button>`}</div>
    ${linkedSteam?canSync?"":"<small>Set NEXUS_STEAM_WEB_API_KEY in Windows and restart Nexus to sync owned games. Local games still work.</small>":'<small id="steamLoginStatus" role="status"></small>'}</section>
    ${importedStores.map(storeConnectionCard).join("")}
    <h3>Game sources</h3>
    ${rows}<div class="storeConnectionActions"><button onclick="modal.close();refreshLocal()">Rescan games</button>
    <button onclick="editOwnedImports()">Import Epic and GOG games</button></div></div>`;
}
function paintAccountSettings(){
  const status=$("#steamLoginStatus");
  if($("#nexusConnectionStatus"))$("#nexusConnectionStatus").textContent=backupStatus();
  $("#steamIdentity").textContent=linkedSteam?"Verified SteamID · "+linkedSteam:"Sign in on Steam’s website to link your SteamID.";
  if(status)status.textContent=steamLoginPending?"Waiting for Steam in your browser…":steamLoginError;
  for(const platform of importedStores){
    const account=storeConnections.get(platform);
    const status=$("#status"+platform);
    if(status)status.textContent=account?.status || "";
  }
}
function storeConnectionCard(platform){
  const account=storeConnections.get(platform);
  const label=platform==="Epic"?"Epic Games":"GOG";
  const disabled=account?.busy?'aria-disabled="true"':"";
  const games=account?.games.length ?? 0;
  const summary=account?.connected?
    `Connected · ${games} owned ${games===1?"game":"games"}${account.cached && games?" (saved locally)":""}`:
    "Sign in to sync your owned games.";
  return `<section class="steamConnect" aria-label="${label} account"><b>${label} account</b><p>${summary}</p>
    <div class="storeConnectionActions">
    ${!account?.connected || account.needsLogin?
      `<button id="action${platform}" class="primary" ${disabled} onclick="storeAccountAction('${platform}','storeLogin')">${account?.connected?"Reconnect "+label:"Connect "+label}</button>`:
      `<button id="action${platform}" ${disabled} onclick="storeAccountAction('${platform}','storeSync')">Sync games</button>`}
    ${account?.connected?`<button id="disconnect${platform}" ${disabled} onclick="storeAccountAction('${platform}','storeDisconnect')">Disconnect</button>`:""}
    </div><small id="status${platform}" role="status"></small></section>`;
}
function storeAccountAction(platform,operation){
  if(storeConnections.get(platform)?.busy)return;
  launcher(operation,{draft:platform});
}
function parseOwnedTitles(text){
  const titles=new Map();
  for(const line of text.split(/\r?\n/)){
    const name=line.trim().slice(0,200);
    const id=norm(name);
    if(id && !titles.has(id))titles.set(id,name);
  }
  return [...titles.values()];
}
function editOwnedImports(){
  show('<h2>Import owned games</h2><p>Paste one game title per line. These lists are saved on this device. Save an empty list to clear it.</p><form id="ownedImports"></form>');
  const form=$("#ownedImports");
  const fields=importedStores.map(platform=>{
    const label=localNode("label",sourceNames[sources.indexOf(platform)]+" owned games");
    const field=document.createElement("textarea");
    field.rows=5;
    field.value=(prefs.ownedImports?.[platform] || []).join("\n");
    label.append(field);
    form.append(label);
    return field;
  });
  const actions=localNode("div","");
  const saveButton=localNode("button","Save owned games");
  saveButton.className="primary";
  const back=buttonNode("Back to Accounts",connections);
  back.type="button";
  actions.append(saveButton,back);
  form.append(actions);
  form.onsubmit=e=>{
    e.preventDefault();
    prefs.ownedImports=Object.fromEntries(importedStores.map((platform,i)=>[platform,parseOwnedTitles(fields[i].value)]));
    save();
    modal.close();
    if(selected)nav();
    else render();
  };
  fields[0].focus();
}
function connectSteam(){
  if(steamLoginPending)return;
  steamLoginError="";
  steamLoginPending=true;
  connections();
  launcher("login");
}
function setSource(name,on){
  prefs.sources??={};prefs.sources[name]=on;
  if(!on && store===name)store="";
  save();
  if(selected?.platform===name && !on || !selected && inLibrary())render();
  else nav();
}
function refreshLocal(){
  scanBusy=true;
  launcher("libraryRefresh");
  if(!selected && inLibrary())render();
}
function realGames(){
  const rows=localTitles.filter(t=>enabled(t.platform) && (t.platform==="Steam" || t.id));
  for(const platform of importedStores.filter(enabled)){
    const local=rows.filter(game=>game.platform===platform);
    const keys=new Set(local.map(game=>game.key.toLowerCase()));
    const installedTitles=new Set(local.map(game=>norm(game.name)));
    const titles=new Set(installedTitles);
    for(const game of storeConnections.get(platform)?.games || []){
      const key=game.key.toLowerCase();
      if(!keys.has(key) && !installedTitles.has(norm(game.name))){
        rows.push({key:game.key,name:game.name,platform});
        keys.add(key);
      }
      titles.add(norm(game.name));
    }
    for(const name of prefs.ownedImports?.[platform] || []){
      const title=norm(name);
      if(!titles.has(title))rows.push({key:"import:"+platform+":"+title,name,platform,imported:true});
    }
  }
  const seen=new Set(rows.filter(t=>t.platform==="Steam" && t.steamId).map(t=>String(t.steamId)));
  if(enabled("Steam"))for(const g of owned){
    if(!g.name||seen.has(String(g.appid)))continue;
    rows.push({name:g.name,platform:"Steam",steamId:String(g.appid),key:"steam:"+g.appid});
    seen.add(String(g.appid));
  }
  const account=new Map(owned.map(g=>[String(g.appid),g]));
  const localHistoryAllowed=t=>!linkedSteam || t.historyOwner===linkedSteam;
  const now=Date.now();
  return rows.map(t=>{
    const appId=steamGameId(t);
    const synced=account.get(appId);
    const game={
      ...t,
      metadataSteamId:appId||undefined,
      sample: games.find(g=>String(g.id)===appId),
      fortnight: synced?.playtime_2weeks,
      minutes: synced?.playtime_forever ?? (localHistoryAllowed(t)?t.steamMinutes:null),
      lastPlayed: Math.max(synced?.rtime_last_played || 0,localHistoryAllowed(t)?t.steamLast || 0:0)*1000,
      launched: localPrefs[t.key]?.launched || 0,
      recorded: localPrefs[t.key]?.lastRecorded || 0,
      fav: !!localPrefs[t.key]?.fav,
    };
    game.status=localStatus(game,now,localPrefs[t.key]?.status);
    return game;
  });
}
function localStatus(game,now=Date.now(),manual=""){
  if(manual && (manual!=="Playing" || !belowPlayingMinimum(game)))return manual;
  const last=localRecent(game);
  if(!last)return "Backlog";
  const idle=now-last;
  if(idle>=restartDays()*dayMs)return sortIdleGame(game,now)[0];
  if(idle>=14*dayMs)return "Paused";
  return belowPlayingMinimum(game)?"Backlog":"Playing";
}
function belowPlayingMinimum(game){
  return Number.isFinite(game.minutes) && game.minutes<120;
}
function libraryInactivitySetting(){
  return `<label class="setting">Move inactive games to On hold<select onchange="setRestartDays(this.value)">
    <option value="30" ${restartDays()===30?"selected":""}>After 30 days</option>
    <option value="60" ${restartDays()===60?"selected":""}>After 60 days</option>
    </select></label>`+
    settingSwitch("Sort On hold games into categories","A status you chose yourself always stays.",sortsOnHold(),"setSortOnHold(this.checked)")+
    `<ul class="sortRules">
    <li><b>Completed</b> the achievement for the ending, or 80% of all achievements</li>
    <li><b>Endless</b> online games without an ending</li>
    <li><b>Archived</b> not touched for a year, finished or not</li>
    <li><b>On hold</b> everything else</li></ul>
    <p>Games move to Paused after 14 days. Nexus never moves a game to Dropped by itself. The game page shows why a game was sorted. Choose Automatic there to clear a status you chose.</p>`;
}
function setRestartDays(value){
  prefs.restartDays=Number(value)===60?60:30;
  save();
  if(selected?.key)localDetails(realGames().find(g=>g.key===selected.key),localTab,true);
  else render();
}
function saveLocal(key,field,value){
  localPrefs[key]={...localPrefs[key],[field]:value};
  if(typeof accountScope!=="undefined" && accountScope){
    const saved=persistAccountLibrary();
    scheduleNexusSync();
    return saved;
  }
  try { localStorage.nexusRealGames=JSON.stringify(localPrefs); return true; } catch {return false}
}
function localRecent(g){return Math.max(g.lastPlayed||0,g.launched||0,g.recorded||0)}
function localSort(sort){
  return (a,b)=>(sort==="Recent"?localRecent(b)-localRecent(a):
    sort==="Playtime"?(b.minutes??-1)-(a.minutes??-1):
    sort==="Title"?0:Number(!!b.id)-Number(!!a.id)) || a.name.localeCompare(b.name);
}
function localCollectionMatches(game,collection){
  return (collection!=="Favorites" || game.fav) &&
    (collection!=="Installed" || !!game.id) &&
    (collection!=="Not installed" || !game.id) &&
    (collection!=="Never played" || game.minutes===0 && !localRecent(game));
}
function localRows(sort=prefs.sort,rules=railRules){
  const q=norm(query.value);
  if(!q && query.value.trim())return [];
  const ranks=new Map();
  const rows=realGames().filter(g=>
    (!store || g.platform===store) && (!installed || g.id) &&
    (status==="All games" || g.status===status) &&
    localCollectionMatches(g,area) && railMatches(g,rules,"")
  ).filter(g=>{
    const rank=searchRank([norm(g.name),...(g.sample?searchKeys[g.sample.i]:[])],q);
    ranks.set(g.key,rank);
    return rank<4;
  });
  const sortGames=localSort(sort);
  return rows.sort((a,b)=>ranks.get(a.key)-ranks.get(b.key)||sortGames(a,b));
}
function libraryHasTitle(term){
  const q=norm(term);
  return !!q && realGames().some(g=>searchRank([norm(g.name),...(g.sample?searchKeys[g.sample.i]:[])],q)<4);
}
function localFeatured(){
  return realGames().filter(game=>game.id && localRecent(game) && !belowPlayingMinimum(game))
    .sort(localSort("Recent")).slice(0,8);
}
function localWallpaper(){
  if(selected) return selected.key ? libraryFixtureArt(selected) : selected;
  return libraryFixtureArt(localFeatured()[0]);
}
function localNode(tag,text){
  const node=document.createElement(tag);node.textContent=text;return node;
}
function buttonNode(label,action){
  const node=localNode("button",label);
  node.onclick=action;
  return node;
}
function localGameButton(t,label){
  const node=buttonNode(label,()=>localDetails(t));
  node.dataset.gameKey=t.key;
  return node;
}
function localDate(time){return time?new Date(time).toLocaleDateString():"—"}
function steamGameId(t){
  const id=t.platform==="Steam"?t.steamId:steamRailMatch(t)?.steamAppId;
  return /^\d+$/.test(id)?String(id):"";
}
function libraryProduct(t){
  const appId=steamGameId(t);
  if(appId)return {id:appId,provider:"Steam",title:t.name,url:steamStoreUrl+"app/"+appId+"/",image:steamArt(t,"header")};
  const gogId=t.key.match(/^gog:(\d+)$/)?.[1];
  if(gogId)return {id:gogId,provider:"GOG",title:t.name};
}
function steamArt(t,type){
  const id=steamGameId(t);
  return id?
    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"+id+"/"+type+".jpg":"";
}
const fixtureArtwork=new Map(games.map(game=>[norm(game.name),game]));
function libraryFixtureArt(t){
  return t && (t.sample || (t.platform!=="Steam" && fixtureArtwork.get(norm(t.name))));
}
function cachedArtwork(url){
  return /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(url)?url:"";
}
const libraryBanners=new Map();
const gameArtwork=new Map();
function paintGameArtwork(node,t,url,priority){
  if(!url || !node.isConnected || selected?.key!==t.key)return;
  const current=gameArtwork.get(t.key);
  if(!current || priority<current.priority)
    gameArtwork.set(t.key,{url,priority});
  const chosen=gameArtwork.get(t.key);
  if(chosen.priority!==5)setGameArtwork(node,chosen.url);
}
function libraryBanner(node,t,gamePage=false){
  const fixture=libraryFixtureArt(t);
  const paint=(url,priority=1)=>{
    if(gamePage)paintGameArtwork(node,t,url,priority);
    else node.style.backgroundImage=url?'url("'+url+'")':"none";
  };
  if(gamePage){
    const saved=gameArtwork.get(t.key);
    if(saved)paint(saved.url,saved.priority);
    else if(cachedArtwork(t.cover))paint(t.cover,5);
  }else paint("");
  const choices=[
    {url:fixture && art(fixture,true),priority:0},
    {url:steamArt(t,"library_hero"),priority:2},
    {url:steamArt(t,"header"),priority:3}
  ].filter(choice=>choice.url && (!gamePage || choice.priority<(gameArtwork.get(t.key)?.priority??Infinity)));
  if(!choices.length)return;
  const image=new Image();
  const cached=libraryBanners.get(t.id);
  let choice;
  const load=()=>{
    choice=choices.shift();
    if(choice)image.src=choice.url;
  };
  image.onerror=load;
  image.onload=()=>{if(!node.dataset.cached)paint(image.src,choice.priority)};
  if(cached){
    if(cached.url){paint(cached.url);return}
    if(!cached.done)cached.waiting.set(node,paint);
  }else if(!fixture && t.id && t.steamId){
    libraryBanners.set(t.id,{waiting:new Map([[node,paint]])});
    launcher("gameArt",{id:t.id});
  }
  load();
}
function receiveLibraryBanner(id,banner){
  const entry=libraryBanners.get(id);
  if(!entry)return;
  entry.url=cachedArtwork(banner);
  entry.done=true;
  if(entry.url) for(const [node,paint] of entry.waiting){
    node.dataset.cached="true";
    paint(entry.url);
  }
  entry.waiting.clear();
}
function sidebarHours(minutes){
  if(minutes>0 && minutes<6)return "<0.1h";
  return (Math.round(minutes/6)/10)+"h";
}
function localCard(t,small=false){
  const card=localGameButton(t,"");
  card.title=t.name;
  if(!small)card.className="card localCard"+(t.id?"":" uninstalled");
  if(small && selected?.key===t.key)card.className="active";
  const fixture=libraryFixtureArt(t);
  const cached=cachedArtwork(t.cover);
  const poster=localNode("div",t.name);
  poster.className="localPoster";
  poster.setAttribute("aria-hidden","true");
  poster.style.setProperty("--h",String([...t.name].reduce((n,c)=>n+c.charCodeAt(0),0)%360));
  const urls=[fixture && art(fixture), t.platform==="Steam" && cached, steamArt(t,"library_600x900"),
    steamArt(t,"library_capsule"),steamArt(t,"header"),cached].filter(Boolean);
  const candidates=[...new Set(urls)];
  if(t.platform!=="Steam"){
    const fallback=localNode("span","");
    fallback.className="localPosterFallback";
    fallback.innerHTML=icon("library");
    poster.prepend(fallback);
  }
  if(candidates.length){
    const img=document.createElement("img");
    img.onerror=()=>{
      if(candidates.length)img.src=candidates.shift();
      else img.remove();
    };
    img.onload=()=>{
      poster.classList.add("hasArtwork");
      img.classList.toggle("wideArtwork",img.naturalWidth/img.naturalHeight>1.15);
    };
    img.loading="lazy";img.alt="";poster.append(img);
    img.src=candidates.shift();
  }
  card.append(poster);
  card.append(localNode(small?"span":"b",t.name),localNode("small",small?(t.minutes!=null?sidebarHours(t.minutes):t.platform):
    [t.platform, ...(t.id?[]:[t.imported?"Imported · Not installed":"Not installed"]), ...(prefs.view==="list"?[t.status]:[]), ...(t.minutes!=null?[sidebarHours(t.minutes)]:[])].join(" · ")));
  if(pickedGames.has(t.key))card.classList.add("picked");
  return card;
}
// Luma's Games menu shows the installed games, last played first.
function sendRecentGames(){
  const rows=realGames().filter(g=>g.id).sort(localSort("Recent"));
  launcher("recentGames",{payload:JSON.stringify(rows.map(g=>({key:g.key,last:Math.floor(localRecent(g)/1000)})))});
}
function launchLocal(key,fromLuma=false){
  const game=localTitles.find(t=>t.key===key && enabled(t.platform));
  if(!game)return;
  const settings=localPrefs[key] || {};
  const request={id:game.id};
  if(settings.launchOptions?.trim() && allowsArguments(game))request.launchOptions=settings.launchOptions.trim();
  if(settings.minimizeAfterLaunch)request.minimizeAfterLaunch=true;
  if(fromLuma)request.fromLuma=true;
  launcher("launch",request);
  setLaunching(key);
}
const realGameTabs=["Overview","Gameplay","Performance","Achievements","Activity","Properties"];
const allowsArguments=t=>["Steam","GOG","Manual","XIVLauncher"].includes(t.platform);
// Shows which saves Nexus found, because it uploads them without asking.
function foundSaves(t,panel,saveProperty){
  const label=localNode("label","Find the save folder automatically"), toggle=document.createElement("input");
  label.className="setting";
  toggle.type="checkbox";
  toggle.checked=!localPrefs[t.key]?.cloudSaveOff;
  label.append(toggle);
  const result=localNode("small","");
  result.className="foundSaves";
  result.setAttribute("role","status");
  const now=buttonNode("Back up now",()=>{
    queueCloudFolders({id:t.key,name:t.name,start:Date.now()},true);
    now.textContent="Backup queued";
    now.disabled=true;
  });
  const size=bytes=>bytes<1048576?Math.ceil(bytes/1024)+" KB":(bytes/1048576).toFixed(1)+" MB";
  let asked=0;
  const paint=async()=>{
    const turn=++asked, chosen=localPrefs[t.key]?.cloudSaveFolder;
    now.hidden=!accountScope || !chosen;
    if(chosen){result.textContent="Nexus uses the save folder you chose below.";return}
    if(!findsSaves(t.key)){
      result.textContent=prefs.autoSaves===false?"Automatic save backup is off in Settings > Library.":"Off for this game.";
      return;
    }
    result.textContent="Looking for saves…";
    let text;
    try{
      const response=await window.nexusFindSaves(t.id);
      if(response.ok){
        const {files,bytes,folders}=await response.json();
        if(turn!==asked)return;
        now.hidden=!accountScope || !files;
        text=files?"Found "+files+(files===1?" file":" files")+", "+size(bytes)+", in:\n"+folders.join("\n"):
          "No saves found for this game. You can choose the folder below.";
      }else text=response.status===424?"The list of save folders could not be downloaded. Nexus tries again later.":"Nexus could not read the save folder.";
    }catch(error){text=error.message}
    if(turn===asked)result.textContent=text;
  };
  toggle.onchange=()=>{saveProperty("cloudSaveOff",!toggle.checked);paint()};
  panel.append(label,result,now);
  paint();
  return paint;
}
function gameProperties(t){
  const panel=$(".gameProperties");
  const prefsForGame=localPrefs[t.key] || {};
  const status=localNode("small","Saved on this device");
  status.setAttribute("role","status");
  function saveProperty(field,value){
    status.textContent=saveLocal(t.key,field,value)?"Saved on this device":"Changes apply until Nexus closes. Local storage unavailable.";
  }
  panel.append(localNode("h3","General"));
  const label=localNode("label","Minimize Nexus after launch");
  label.className="setting";
  const toggle=document.createElement("input");
  toggle.type="checkbox";
  toggle.checked=!!prefsForGame.minimizeAfterLaunch;
  toggle.onchange=()=>saveProperty("minimizeAfterLaunch",toggle.checked);
  label.append(toggle);
  panel.append(label);
  for(const [field,title] of [["tags","Personal tags"],["friends","Friends to play with"]]){
    const label=localNode("label",title);
    label.className="railField";
    const input=document.createElement("input");
    input.value=prefsForGame[field]||"";
    input.placeholder="Separate names with commas";
    input.maxLength=300;
    input.oninput=()=>saveProperty(field,input.value);
    label.append(input);panel.append(label);
  }
  if(allowsArguments(t)){
    const title=localNode("label","Launch options");
    title.htmlFor="gameArgs";
    const hint=localNode("small","Arguments passed when you launch this game from Nexus. Leave blank for the default settings.");
    hint.id="gameArgsHelp";
    const input=document.createElement("input");
    input.type="text";
    input.id="gameArgs";
    input.setAttribute("aria-describedby",hint.id);
    input.maxLength=2048;
    input.autocomplete="off";
    input.spellcheck=false;
    input.placeholder="e.g. -window-mode borderless";
    input.value=prefsForGame.launchOptions || "";
    input.oninput=()=>saveProperty("launchOptions",input.value);
    const clear=buttonNode("Clear",()=>{input.value="";input.oninput();input.focus()});
    const row=localNode("div","");
    row.className="argsRow";
    row.append(input,clear);
    panel.append(title,hint,row);
  }else panel.append(localNode("p","Manage launch arguments in "+t.platform+"."));
  if(t.id && window.nexusPickFolder){
    panel.append(localNode("h3","Automatic cloud backup"),
      localNode("small","Nexus backs up saves to your server when a recorded game closes. Keep automatic game recording enabled."));
    const paintSaves=window.nexusFindSaves?foundSaves(t,panel,saveProperty):()=>{};
    for(const [field,title] of [["cloudSaveFolder","Save folder"],["cloudScreenshotFolder","Screenshot folder"]]){
      const row=localNode("div",""), value=localNode("small",prefsForGame[field]||"No folder selected");
      row.className="argsRow";
      function update(path){
        saveProperty(field,path);
        saveLocal(t.key,"cloudBackedUp",false);
        value.textContent=path||"No folder selected";
        if(field==="cloudSaveFolder")paintSaves();
      }
      row.append(buttonNode("Choose "+title.toLowerCase(),async()=>{
        try{
          const response=await window.nexusPickFolder();
          const {path}=await response.json();
          if(path)update(path);
        }catch(error){status.textContent=error.message}
      }),buttonNode("Clear "+title.toLowerCase(),()=>update("")));
      panel.append(row,value);
    }
  }
  panel.append(status,localNode("h3","Installation"),localNode("p",t.platform+(t.steamId?" · App ID "+t.steamId:"")+(t.id?" · Installed":" · Not installed")));
  if(importedStores.includes(t.platform) && t.metadataSteamId)
    panel.append(localNode("small","Steam metadata · App ID "+t.metadataSteamId));
  if(t.id)panel.append(buttonNode("Browse installed files",()=>launcher("gameFolder",{id:t.id})));
  if(t.platform==="Steam")panel.append(localNode("small","Manage the Steam Overlay, updates, betas and controller settings in Steam’s game properties."));
}
function localDetails(t,tab="Overview",keep=false){
  if(keep)drawDetails(t,tab,keep);
  else return turnPage(()=>drawDetails(t,tab,keep));
}
function drawDetails(t,tab,keep){
  if(importedStores.includes(t.platform))t={...t,metadataSteamId:steamRailMatch(t)?.steamAppId};
  openGame(t);
  localTab=tab;
  const metric=(label,cls)=>`<div><small>${label}</small><strong class="${cls}"></strong></div>`;
  const tabs=realGameTabs;
  const steam=t.platform==="Steam";
  const steamData=!!steamGameId(t);
  const launchLabel=t.id?"Play":steam?"Install via Steam":"Open "+sourceNames[sources.indexOf(t.platform)];
  gamePage("", `
    <button class="primary" id="localLaunch">${icon(t.id?"play":"download")}${launchLabel}</button>
    <div class="title"><h1></h1><small></small></div>
    <select aria-label="Game status"></select>
    <button id="localFavorite" aria-label="Favorite" title="Favorite" aria-pressed="${t.fav}" class="${t.fav?"active":""}">${icon("star")}</button>`, `
    ${steamData?metric("Steam playtime","steamTime"):metric("Recorded in 30 days","recordedTime")}${metric("Last played","steamLast")}${steamData?metric("Playing on Steam now","steamOnline")+metric("Achievements","steamAwards"):""}`,`
    <div class="tabs">${tabs.map(name=>button(name,"","",name===tab)).join("")}</div>`,`
    <div class="panels ${tab==="Overview"?"":"single"}">${tab==="Overview"?
      '<article><h3>Next session</h3><label class="journal"><textarea aria-label="Next session notes" maxlength="1200" placeholder="Save a goal, build idea or reminder…"></textarea></label><small>Saved on this device</small></article>':
      tab==="Properties"?'<article class="gameProperties"></article>':tab==="Performance"?recorder(t):tab==="Gameplay"||tab==="Achievements"?"":
      '<article><h3>Activity</h3><div class="localHistory"></div></article>'}</div>`,keep);
  libraryBanner($(".gameHeader"),t,true);
  setGameLogo(steamLogo(t));
  $(".title h1").textContent=t.name;
  $(".title small").textContent=t.platform+" · "+(t.id?"Installed":t.imported?"Imported · Not installed":"Owned · Not installed");
  if(steamData)$(".steamTime").textContent=t.minutes==null?"Unavailable":duration(t.minutes);
  else{
    const month=recordedMonth(t.key);
    $(".recordedTime").textContent=month.count?month.stats[0][1]:"Nothing yet";
  }
  $(".steamLast").textContent=relativeDay(localRecent(t));
  paintSortReason(t);
  $("#localLaunch").onclick=()=>{
    if(t.id)launchLocal(t.key);
    else if(steam)launcher("installSteam",{id:Number(t.steamId)});
    else launcher("client",{draft:t.platform});
  };
  const gameStatus=$(".command select");
  gameStatus.append(new Option("Automatic ("+localStatus(t)+")",""),...statuses.map(name=>new Option(name,name)));
  const manualStatus=localPrefs[t.key]?.status || "";
  const playing=gameStatus.querySelector('option[value="Playing"]');
  if(belowPlayingMinimum(t)){
    playing.disabled=true;
    playing.textContent="Playing (requires 2 hours)";
  }
  gameStatus.value=playing.disabled && manualStatus==="Playing"?"":manualStatus;
  gameStatus.onchange=()=>{
    saveLocal(t.key,"status",gameStatus.value);
    t.status=localStatus(t,Date.now(),gameStatus.value);
    paintSortReason(t);
    keepListPlaces([t.key],nav);
  };
  $("#localFavorite").onclick=e=>{
    t.fav=!t.fav;
    saveLocal(t.key,"fav",t.fav);
    e.currentTarget.classList.toggle("active",t.fav);
    e.currentTarget.setAttribute("aria-pressed",t.fav);
    nav();
  };
  $(".game .tabs").querySelectorAll("button").forEach((node,i)=>node.onclick=()=>{
    localDetails(t,tabs[i],true);
    $(".game .tabs .active").focus({preventScroll:true});
  });
  const notes=$(".journal textarea");
  if(notes){

    notes.value=localPrefs[t.key]?.note || "";
    notes.oninput=()=>saveLocal(t.key,"note",notes.value);
  }
  if(tab==="Properties")gameProperties(t);
  libraryOverview(t,tab);
  if(!steamData && !steam && needsRailFacts(t) &&
     Date.now()-(railFactsAttempted.get(t.key)||0)>5*60000){
    loadRailFacts([t]).then(()=>{
      if(selected!==t || localTab!==tab || !steamGameId(t))return;
      const linked=realGames().find(game=>game.key===t.key);
      if(linked)localDetails(linked,tab,true);
    });
  }
  const history=$(".localHistory");
  if(history){
    if(t.lastPlayed)history.append(localNode("p","Last played on Steam · "+localDate(t.lastPlayed)));
    if(t.launched)history.append(localNode("p","Last launch from Nexus · "+localDate(t.launched)));
    if(t.recorded)history.append(localNode("p","Last recorded session · "+localDate(t.recorded)));
    if(!history.childElementCount)history.append(localNode("p","No activity recorded for this game."));
  }
}
let railSearch="",railRules=prefs.libraryFilters||{},railCollection=prefs.activeRailCollection||"";
const railFacts=new Map();
try{
  for(const [key,data] of JSON.parse(localStorage.nexusRailFacts||"[]"))railFacts.set(key,data);
}catch{}
const steamMetadataAge=7*dayMs;
function steamRailMatch(game){
  const facts=railFacts.get(game.key);
  return facts?.metadataTitle===sameStoreTitle(game.name)?facts:null;
}
function rememberRailFacts(t,raw,metadata={}){
  if(!metadata.metadataTitle && steamRailMatch(t)?.steamAppId)return;
  const features=(raw.categories||[]).map(category=>category?.description ?? category?.name).filter(text=>typeof text==="string" && text);
  const genres=(raw.genres||[]).map(genre=>genre?.description ?? genre?.name).filter(text=>typeof text==="string" && text);
  const languages=storeDescription(raw.supported_languages||"").replace(/\*.*?languages with full audio/gi,"").replaceAll("*","").split(",").map(x=>x.trim()).filter(Boolean);
  railFacts.set(t.key,{...steamRailMatch(t),...metadata,genres,features,languages,controller:raw.controller_support||""});
}
function saveRailFacts(){
  try{localStorage.nexusRailFacts=JSON.stringify([...railFacts])}catch{}
}
function usesStoreFilters(rules){
  return ["players","features","genres","language","controller","tag"].some(key=>!!rules[key]?.length);
}
let railFactsLoading;
let railFactsTimer;
const railFactsAttempted=new Map();
const steamTagNames=new Map(Object.entries(steamTags).map(([name,id])=>[id,name]));
async function loadSteamGameTags(match){
  const fallback=(match.tags||[]).map(id=>steamTagNames.get(id)).filter(Boolean);
  try{
    const url=new URL("app/"+match.id+"/?l=english",steamStoreUrl);
    const html=await catalogRequest(url,AbortSignal.timeout(8000),"text");
    const template=document.createElement("template");
    template.innerHTML=html;
    const tags=[...template.content.querySelectorAll('.popular_tags[data-appid="'+match.id+'"] a.app_tag')]
      .map(tag=>tag.textContent.trim()).filter(Boolean);
    return [...new Set([...tags,...fallback])];
  }catch{return fallback}
}
function needsRailFacts(game){
  if(game.platform!=="Steam")
    return Date.now()-(steamRailMatch(game)?.metadataChecked||0)>=steamMetadataAge;
  return !!libraryProduct(game) && !railFacts.has(game.key);
}
async function loadGameRailFacts(game){
  if(game.platform!=="Steam"){
    const signal=AbortSignal.timeout(10000);
    const match=await compareProduct({title:game.name},game.platform,signal);
    const metadata={metadataTitle:sameStoreTitle(game.name),metadataChecked:Date.now(),steamAppId:null,tags:[]};
    if(match && /^[1-9]\d{0,9}$/.test(match.id) && Number(match.id)<=4294967295 &&
        new URL(match.url).pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]===match.id){
      const body=await catalogRequest(productDetailsUrl("Steam",match.id),AbortSignal.timeout(10000));
      const raw=body[match.id]?.data;
      if(!raw?.type)return false;
      if(raw?.type==="game" && raw.name && sameStoreTitle(raw.name)===metadata.metadataTitle){
        const tags=await loadSteamGameTags(match);
        rememberRailFacts(game,raw,{...metadata,steamAppId:match.id,tags});
        return true;
      }
    }
    if(steamRailMatch(game)?.steamAppId)return false;
    railFacts.set(game.key,{...railFacts.get(game.key),...metadata});
  }
  const product=libraryProduct(game);
  if(!product)return game.platform!=="Steam";
  const body=await catalogRequest(productDetailsUrl(product.provider,product.id),AbortSignal.timeout(10000));
  const raw=product.provider==="Steam"?body[product.id]?.data:body;
  if(!raw?.name && !raw?.title && !Array.isArray(raw?.categories))return false;
  rememberRailFacts(game,raw);
  return true;
}
function loadRailFacts(titles,automatic=false){
  if(railFactsLoading)return automatic?railFactsLoading:railFactsLoading.then(()=>loadRailFacts(titles));
  const now=Date.now();
  const queue=titles.filter(game=>needsRailFacts(game) &&
    (!automatic || now-(railFactsAttempted.get(game.key)||0)>5*60000));
  if(!queue.length)return Promise.resolve();
  railFactsLoading=(async()=>{
    for(let i=0;i<queue.length;i+=4){
      const found=await Promise.all(queue.slice(i,i+4).map(game=>{
        railFactsAttempted.set(game.key,Date.now());
        return loadGameRailFacts(game).catch(()=>false);
      }));
      if(found.some(Boolean)){
        saveRailFacts();
        document.dispatchEvent(new Event("library-facts"));
      }else if(automatic)break;
    }
  })().finally(()=>{
    railFactsLoading=null;
    document.dispatchEvent(new Event("library-facts"));
    if(usesStoreFilters(railRules))refreshLibraryFilters();
  });
  return railFactsLoading;
}
function scheduleLibraryMetadata(){
  clearTimeout(railFactsTimer);
  railFactsTimer=setTimeout(()=>{
    if(document.hidden || !localLibraryActive() || !inLibrary())return;
    if(usesStoreFilters(railRules))
      loadRailFacts(realGames().filter(game=>localCollectionMatches(game,area)),true);
  },1000);
}
function refreshLibraryFilters(){
  if(!localLibraryActive())return;
  const sidebarFocused=document.activeElement?.getAttribute("aria-label")==="Sidebar filters";
  const results=$("#localResults");
  if(results){
    const rows=localRows();
    $("#page .bar h1 small").textContent=rows.length;
    localResults(rows);
    $('#page .tools button[onclick="filters()"]')?.classList.toggle("active",!!Object.keys(railRules).length || installed || !!store);
  }
  nav();
  if(sidebarFocused)$('[aria-label="Sidebar filters"]')?.focus({preventScroll:true});
}
function saveLibraryFilters(){
  prefs.libraryFilters=railRules;
  prefs.activeRailCollection=railCollection;
  save();
}
const railStates={
  "Ready to play":g=>!!g.id,
  "Not installed":g=>!g.id,
  "Played":g=>g.minutes>0||!!localRecent(g),
  "Unplayed":g=>g.minutes===0&&!localRecent(g),
  "Favorites":g=>g.fav
};
function railMatches(g,rules,search){
  const term=norm(search);
  if(search.trim() && (!term || searchRank([norm(g.name),...(g.sample?searchKeys[g.sample.i]:[])],term)>=4))return false;
  const facts=railFacts.get(g.key)||{};
  const selectedIn=(field,fn)=>!rules[field]?.length||rules[field].some(fn);
  const features=facts.features||[];
  const matchesMode=mode=>features.some(feature=>typeof feature==="string" && (feature===mode ||
    (mode==="Co-op" && feature.endsWith(" Co-op")) ||
    (mode==="Multi-player" && /\b(?:Co-op|PvP|MMO)\b/i.test(feature))));
  const tags=[...(facts.genres||[]),...features,...(facts.tags||[]),localPrefs[g.key]?.tags||""].join(" ");
  return selectedIn("platform",x=>x===g.platform) &&
    selectedIn("status",x=>x===g.status) &&
    selectedIn("installation",x=>railStates[x]?.(g)) &&
    selectedIn("played",x=>railStates[x]?.(g)) &&
    (!rules.favorite?.length||g.fav) &&
    selectedIn("players",matchesMode) &&
    selectedIn("features",x=>features.includes(x)) &&
    selectedIn("genres",x=>facts.genres?.includes(x)) &&
    (!rules.language||facts.languages?.includes(rules.language)) &&
    (!rules.controller || (rules.controller==="Any support"?!!facts.controller:facts.controller===rules.controller)) &&
    (!rules.tag || norm(tags).includes(norm(rules.tag))) &&
    (!rules.friend || norm(localPrefs[g.key]?.friends||"").includes(norm(rules.friend)));
}
function railFilters(){
  const openedFromSidebar=document.activeElement?.getAttribute("aria-label")==="Sidebar filters";
  const titles=realGames().filter(game=>localCollectionMatches(game,area));
  const facts=()=>titles.map(g=>railFacts.get(g.key)).filter(fact=>Array.isArray(fact?.genres));
  const values=key=>[...new Set(facts().flatMap(f=>f[key]||[]))].sort();
  const draft=structuredClone(railRules);
  show('<section id="railFilters"><h2>Library filters</h2><div class="railColumns"></div><small id="railCoverage"></small><div class="railFooter"><strong role="status"></strong></div></section>');
  const columns=$(".railColumns");
  const footer=$(".railFooter");
  const coverage=$("#railCoverage");
  const update=()=>{
    const count=localRows(prefs.sort,draft).length;
    footer.querySelector("strong").textContent=count+(count===1?" game":" games");
  };
  let started=false;
  const fetchDetails=()=>{
    started=true;
    loadRailFacts(titles);
    paintCoverage();
  };
  const updateDraft=()=>{
    if(!started && usesStoreFilters(draft))fetchDetails();
    update();
  };
  const column=()=>{
    const el=localNode("div","");columns.append(el);return el;
  };
  const first=column(),second=column(),third=column();
  third.append(localNode("h3","Display"));
  function displayChoice(text,checked){
    const label=localNode("label","");
    const input=document.createElement("input");
    input.type="checkbox";
    input.checked=checked;
    label.append(input,document.createTextNode(text));
    third.append(label);
    return input;
  }
  const grouping=displayChoice("Group by status",prefs.railGroupStatus!==false);
  const collections=displayChoice("Show saved collections",prefs.railShowCollections!==false);
  function checks(parent,title,key,list){
    if(title)parent.append(localNode("h3",title));
    for(const text of list){
      const label=localNode("label","");
      const input=document.createElement("input");
      input.type="checkbox";
      input.checked=draft[key]?.includes(text)||false;
      input.onchange=()=>{
        draft[key]=(draft[key]||[]).filter(x=>x!==text);
        if(input.checked)draft[key].push(text);
        if(!draft[key].length)delete draft[key];
        updateDraft();
      };
      label.append(input,document.createTextNode(text));
      parent.append(label);
    }
  }
  function field(parent,title,key,choices,placeholder){
    const label=localNode("label",title);
    label.className="railField";
    const input=document.createElement(choices?"select":"input");
    if(choices)input.append(new Option(placeholder,""),...choices.map(x=>new Option(x,x)));
    else {input.placeholder=placeholder;input.maxLength=80}
    input.value=draft[key]||"";
    input.oninput=()=>{if(input.value)draft[key]=input.value;else delete draft[key];updateDraft()};
    label.append(input);parent.append(label);
    return input;
  }
  const players=["Single-player","Multi-player","Co-op","Shared/Split Screen Co-op","Online Co-op","Online PvP"];
  checks(first,"Players","players",players);
  field(first,"Controller","controller",["Any support","full","partial"],"Any controller");
  checks(first,"Platform","platform",[...new Set(titles.map(t=>t.platform))].sort());
  checks(second,"Play state","installation",["Ready to play","Not installed"]);
  checks(second,"","played",["Played","Unplayed"]);
  checks(second,"","favorite",["Favorites"]);
  checks(second,"Features","features",[...new Set(["Steam Achievements","Steam Trading Cards","Steam Workshop","Remote Play Together","Family Sharing",...values("features").filter(x=>!players.includes(x))])]);
  const language=field(third,"Language","language",values("languages"),"Any language");
  checks(third,"Genre","genres",[...new Set(["Action","Adventure","Casual","Indie","Massively Multiplayer","Racing","RPG","Simulation","Sports","Strategy",...values("genres")])]);
  checks(first,"Status","status",statuses);
  field(second,"Tags","tag",null,"Genre, feature or tag");
  field(third,"Friends","friend",null,"Friend’s name");
  const details=buttonNode("Load store details",fetchDetails);
  coverage.after(details);
  function paintCoverage(){
    const available=facts().length;
    coverage.textContent=(railFactsLoading?"Loading store details · ":"Store details available for ")+available+" of "+titles.length+" games.";
    details.disabled=!!railFactsLoading || !titles.some(needsRailFacts);
    const selected=draft.language||"";
    const options=[...new Set([selected,...values("languages")].filter(Boolean))].sort();
    language.replaceChildren(new Option("Any language",""),...options.map(value=>new Option(value,value)));
    language.value=selected;
    update();
  }
  document.addEventListener("library-facts",paintCoverage);
  modal.addEventListener("close",()=>document.removeEventListener("library-facts",paintCoverage),{once:true});
  const finish=()=>{
    modal.close();
    refreshLibraryFilters();
    $(".rail").scrollTop=0;
    const filter=openedFromSidebar?$('[aria-label="Sidebar filters"]'):$('#page .tools button[onclick="filters()"]');
    filter?.focus({preventScroll:true});
  };
  const apply=(name=JSON.stringify(draft)===JSON.stringify(railRules)?railCollection:"")=>{
    const hideActiveCollection=!collections.checked && prefs.railShowCollections!==false && railCollection &&
      JSON.stringify(draft)===JSON.stringify(railRules);
    prefs.railGroupStatus=grouping.checked;
    prefs.railShowCollections=collections.checked;
    railRules=hideActiveCollection?{}:draft;
    if(hideActiveCollection)railSearch="";
    railCollection=collections.checked?name:"";
    saveLibraryFilters();
    finish();
  };
  const reset=buttonNode("Reset filters",()=>{railRules={};railSearch="";railCollection="";saveLibraryFilters();finish()});
  const saveRules=buttonNode("Save dynamic collection",()=>{
    const name=prompt("Collection name")?.trim().slice(0,50);
    if(!name)return;
    const list=prefs.railCollections||[];
    if(list.some(x=>x.name===name)&&!confirm("Replace this collection?"))return;
    prefs.railCollections=[...list.filter(x=>x.name!==name),{name,rules:draft,search:railSearch}];
    save();apply(name);
  });
  collections.onchange=()=>{saveRules.disabled=!collections.checked};
  collections.onchange();
  const done=buttonNode("Apply",()=>apply());
  done.className="primary";
  footer.append(reset,saveRules,done);
  paintCoverage();
  if(usesStoreFilters(draft))fetchDetails();
}
function localRailView(){
  const sort=$('[aria-label="Sort games"]');
  const sorts=["Recent","Playtime","Title"];
  sort.replaceChildren(...sorts.map(name=>new Option(name,name)));
  sort.value=sorts.includes(prefs.rail)?prefs.rail:"Recent";
  $(".base small").remove();
  const rail=$(".rail");
  const tools=localNode("div","");
  tools.className="railSearch";
  const search=document.createElement("input");
  search.type="search";
  search.placeholder="Search by title";
  search.setAttribute("aria-label","Search sidebar games");
  search.value=railSearch;
  const filter=buttonNode("",railFilters);
  filter.innerHTML=icon("sliders-horizontal");
  filter.title="Sidebar filters";
  filter.setAttribute("aria-label",filter.title);
  filter.classList.toggle("active",!!Object.keys(railRules).length || prefs.railGroupStatus===false || prefs.railShowCollections===false);
  tools.append(search,filter);
  rail.before(tools);
  const saved=prefs.railCollections||[];
  if(prefs.railShowCollections!==false && saved.length){
    const row=localNode("div","");
    row.className="railSearch";
    const select=document.createElement("select");
    select.setAttribute("aria-label","Dynamic collection");
    select.append(new Option("All sidebar games",""),...saved.map(x=>new Option(x.name,x.name)));
    select.value=railCollection;
    select.onchange=()=>{
      const entry=saved.find(x=>x.name===select.value);
      railCollection=select.value;railRules=entry?.rules||{};railSearch=entry?.search||"";
      saveLibraryFilters();refreshLibraryFilters();$(".rail").scrollTop=0;
      if(usesStoreFilters(railRules))loadRailFacts(realGames().filter(game=>localCollectionMatches(game,area)));
    };
    row.append(select);
    if(railCollection){
      const remove=buttonNode("×",()=>{
        if(!confirm("Delete this dynamic collection?"))return;
        prefs.railCollections=saved.filter(x=>x.name!==railCollection);save();
        select.value="";select.onchange();
      });
      remove.title="Delete collection";row.append(remove);
    }
    rail.before(row);
  }
  const all=realGames().filter(game=>localCollectionMatches(game,area)).sort(localSort(sort.value));
  function draw(){
    const items=all.filter(g=>railMatches(g,railRules,railSearch));
    rail.replaceChildren();
    const filtering=!!railSearch.trim() || !!Object.keys(railRules).length;
    if(!items.length){
      rail.append(filtering ? buttonNode("No matches · Reset filters",()=>{
        railSearch="";railRules={};railCollection="";saveLibraryFilters();refreshLibraryFilters();
        $('[aria-label="Search sidebar games"]')?.focus({preventScroll:true});
      }) : localNode("small","No games in this view"));
      return;
    }
    if(prefs.railGroupStatus===false){
      rail.append(...items.map(game=>localCard(game,true)));
      return;
    }
    for(const name of statuses){
      const group=items.filter(t=>t.status===name);
      if(!group.length)continue;
      const section=localNode("section","");
      const list=localNode("div","");
      const header=buttonNode("",()=>{
        prefs.railFolded={...prefs.railFolded,[name]:!list.hidden};
        save();toggle(!list.hidden);
      });
      header.className="railGroup";
      header.append(localNode("span",name),localNode("small",group.length));
      function toggle(folded){
        header.setAttribute("aria-expanded",!folded);
        list.hidden=folded;
        if(!folded&&!list.childElementCount)list.append(...group.map(t=>localCard(t,true)));
      }
      toggle(!filtering&&!!prefs.railFolded?.[name]&&!(selected && railShown?.group===name));
      section.append(header,list);rail.append(section);
    }
  }
  search.oninput=()=>{railSearch=search.value;draw();rail.scrollTop=0};
  search.onkeydown=e=>{
    if(e.key==="Escape"){e.stopPropagation();search.value="";search.oninput()}
    if(e.key==="Enter")rail.querySelector("[data-game-key]:not([hidden] *)")?.click();
  };
  draw();
}
function changeLibrary(preview){
  previewLibrary=preview;
  go("Library");
}
function localGrid(){
  scheduleLibraryMetadata();
  const rows=localRows();
  const home=area==="Library" && !query.value && !store && !installed;
  page.innerHTML=`${home ? libraryHome('<div class="localShelf"></div>') : ""}
    <div class="bar libraryHead"><h1>${area==="Library"?"My library":area}<small>${rows.length}</small></h1>${home?librarySummary():""}
    <div class="localActions"><button onclick="go('Not installed')">Not installed · ${realGames().filter(g=>!g.id).length}</button><button onclick="startPicking()">Select games</button><button onclick="markFinished()">Mark finished games</button><button onclick="refreshLocal()">Rescan</button><button onclick="launcher('pick')">＋ Add game</button><button onclick="connections()">Connections</button></div></div>
    ${ownershipCached?"<small>Steam ownership and playtime from the last successful sync</small>":""}
    <div class="libraryBar">${statusTabs()}<div class="chips">${store?button(store,"store='';render()","x"):""}${installed?button("Installed","installed=false;render()","x"):""}</div><div class="tools">${libraryTools(["Default","Title","Playtime","Recent"])}</div></div>
    <div id="localResults" class="${prefs.view}"></div>`;
  if(home){
    localShelf(localFeatured());
    startLibraryHome();
  }
  localResults(rows);
  watchBar($(".libraryBar"));
}
function refreshStatusGrid(){
  const rows=localRows();
  $("#page .bar h1 small").textContent=rows.length;
  $("#page .tabs").outerHTML=statusTabs();
  localResults(rows);
  $("#page .tabs .active")?.focus({preventScroll:true});
}
function localResults(rows){
  const results=$("#localResults");
  const grouped=rows.length && prefs.railGroupStatus!==false && status==="All games" && !query.value.trim();
  results.className=grouped?"libraryGroups":prefs.view;
  if(grouped){
    results.replaceChildren(...statuses.flatMap(name=>{
      const games=rows.filter(game=>game.status===name);
      if(!games.length)return [];
      const group=localNode("div","");
      group.className="libraryStatusGroup";
      const cards=localNode("div","");
      cards.className=prefs.view;
      cards.append(...games.map(game=>localCard(game)));
      const heading=localNode("h2",name);
      heading.dataset.count=games.length;
      group.append(heading,cards);
      return [group];
    }));
    return;
  }
  results.replaceChildren(...rows.map(t=>localCard(t)));
  if(rows.length)return;
  const message=scanBusy?"Scanning installed clients…":railFactsLoading && usesStoreFilters(railRules)?"Checking store details…":
    area==="Not installed"?"No matching uninstalled games. Open Connections to sync Steam, Epic Games or GOG.":
    "No matching games. Check your filters or game sources in Connections.";
  $("#localResults").append(localNode("p",message));
  if(query.value.trim() && !libraryHasTitle(query.value))addStoreSearch(results);
}
function librarySummary(){
  const all=realGames(),known=all.filter(g=>Number.isFinite(g.minutes)),recent=all.filter(g=>g.fortnight>0);
  const hours=list=>Math.round(list/60).toLocaleString()+"h";
  return `<p class="quiet librarySummary">${[
    all.filter(g=>g.id).length+" installed",
    ...(known.length?[hours(known.reduce((sum,g)=>sum+g.minutes,0))+" played"]:[]),
    ...(recent.length?[hours(recent.reduce((sum,g)=>sum+g.fortnight,0))+" in the last 14 days"]:[])].join(" · ")}</p>`;
}
function steamLogo(t){
  const fixture=libraryFixtureArt(t),id=steamGameId(t);
  return fixture?asset(fixture.id+".png"):id?"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"+id+"/logo.png":"";
}
function localShelf(recent){
  const shelf=$(".localShelf");
  if(!recent.length){
    shelf.classList.add("emptyStage");
    shelf.append(localNode("p",scanBusy?"Scanning for recently played games…":"Recently played games will appear here."));
    return;
  }
  buildStage(shelf,recent.map(t=>({
    key:t.key,name:t.name,logo:steamLogo(t),tile:localCard(t,true),
    meta:[t.platform,...(t.minutes?[sidebarHours(t.minutes)+" played"]:[]),relativeDay(localRecent(t))].join(" · "),
    paint:layer=>libraryBanner(layer,t),open:()=>localDetails(t),play:()=>launchLocal(t.key)
  })));
}

const statsByGame=new Map();
function steamPanel(column,title,ic,details){
  const panel=localNode("article","");
  const head=localNode("h3",title);
  head.insertAdjacentHTML("afterbegin",icon(ic)+" ");
  const bar=localNode("div","");
  bar.className="bar";
  bar.append(head);
  if(details)bar.append(buttonNode("Details",details));
  panel.append(bar);
  column.append(panel);
  return panel;
}
function statCells(items){
  const grid=localNode("div","");
  grid.className="stats";
  for(const [label,value] of items){
    const cell=localNode("div","");
    cell.append(localNode("small",label),localNode("strong",value));
    grid.append(cell);
  }
  return grid;
}
function paintSteamStats(m){
  if(!$(".steamAwards"))return;
  const awards=m.achievements||[];
  drawPersonalTrend(selected,awards);
  const done=awards.filter(a=>a.achieved===1);
  $(".steamAwards").textContent=awards.length?done.length+" / "+awards.length:"—";
  const list=$("#earnedList");
  const stats=$("#playDetails");
  if(stats && localTab!=="Overview"){
    const values=(m.stats||[]).filter(s=>Number.isFinite(s.value)).map(s=>[s.name.replace(/_/g," "),s.value.toLocaleString()]);
    if(values.length)stats.replaceChildren(statCells(values));
  }
  if(!list)return;
  list.replaceChildren();
  if(!awards.length){
    list.textContent=m.statsError || "No achievements reported by Steam.";
    return;
  }
  const progress=localNode("progress","");
  progress.max=awards.length;progress.value=done.length;
  progress.setAttribute("aria-label","Achievements unlocked");
  list.append(localNode("strong",done.length+" / "+awards.length+" · "+Math.round(done.length/awards.length*100)+"% complete"),progress);
  const rows=localNode("div","");
  rows.className="earnedItems";
  list.append(rows);
  const sorted=[...awards].sort((a,b)=>b.achieved-a.achieved || b.unlocktime-a.unlocktime);
  for(const item of localTab==="Overview"?sorted.slice(0,3):sorted){
    const row=localNode("div","");
    row.className="earnedItem";
    row.append(localNode("b",(item.achieved?"✓ ":"○ ")+(item.name||item.apiname)));
    row.append(localNode("small",[item.description,item.unlocktime?localDate(item.unlocktime*1000):""].filter(Boolean).join(" · ")));
    rows.append(row);
  }
}
function paintLaunchHistory(t){
  const content=$("#localLaunchHistory");
  if(!content)return;
  const times=localPrefs[t.key]?.launches || (t.launched?[t.launched]:[]);
  const days=Array.from({length:14},(_,index)=>{
    const date=new Date();
    date.setDate(date.getDate()+index-13);
    return times.filter(time=>new Date(time).toDateString()===date.toDateString()).length;
  });
  content.replaceChildren(localNode("small","Nexus launch requests · last 14 days"));
  const sum=series=>series.reduce((a,b)=>a+b,0);
  if(sum(days))content.insertAdjacentHTML("beforeend",dayBars(days,n=>n+" launches"));
  content.append(statCells([["Last 7 days",sum(days.slice(7))],["Previous 7 days",sum(days.slice(0,7))],["Active days",days.filter(Boolean).length+" / 14"]]));
}
function recordedDays(panel,month){
  panel.insertAdjacentHTML("beforeend",`<div class="trend recordedDays ${month.count?"":"unrecorded"}">`+
    dayBars(month.days,seconds=>seconds?formatPlaytime(seconds):"Nothing recorded")+"</div>");
  if(!month.count)panel.querySelector(".recordedDays .dayBars").append(localNode("p",prefs.autoRecord===false?
    "No sessions recorded in the last 30 days. Automatic recording is off in Settings.":
    "No sessions recorded in the last 30 days. Play with Nexus open and each day gets a bar."));
  if(month.note)panel.append(Object.assign(localNode("small",month.note),{className:"quiet"}));
}
function libraryOverview(t,tab){
  const root=$(".game .panels");
  const product=libraryProduct(t);
  const steam=product?.provider==="Steam";
  const steamProgress=steam && (t.platform==="Steam" || owned.some(game=>String(game.appid)===product.id));
  const overview=tab==="Overview";
  const first=overview?localNode("div",""):root;
  const second=overview?localNode("div",""):root;
  const notes=root.querySelector("article");
  if(overview){
    first.className=second.className="gameColumn";
    root.replaceChildren(first,second);
  }
  const showTab=name=>$(".game .tabs").querySelectorAll("button")[realGameTabs.indexOf(name)].click();
  const openProduct=(game=product)=>{
    const url=product.provider==="Steam"?steamStoreUrl+"app/"+game.id+"/":providerProductLink("GOG",game.url);
    openDestination(url || "https://www.gog.com/en/games?query="+encodeURIComponent(t.name));
  };
  const month=recordedMonth(t.key);
  const online=[];
  if(overview || tab==="Gameplay"){
    const play=steamPanel(first,overview?"Your time":"Your gameplay","activity",overview?()=>showTab("Activity"):null);
    const detail=localNode("div","");
    detail.id="playDetails";
    // The stage already shows total playtime and the last time played.
    const cells=overview?[...(steam?[["Steam, last 14 days",t.fortnight==null?"—":duration(t.fortnight)]]:[]),...month.stats]:
      [["Playtime",t.minutes==null?"—":duration(t.minutes)],["Last 14 days",t.fortnight==null?"—":duration(t.fortnight)],["Last played",localDate(t.lastPlayed)]];
    if(cells.length)detail.append(statCells(cells));
    play.append(detail);
    const links=localNode("div","");
    links.className="gameLinks";
    if(product)links.append(buttonNode("Store page ↗",()=>openProduct()));
    else links.append(buttonNode("Search Steam ↗",()=>openDestination(steamStoreUrl+"search/?term="+encodeURIComponent(t.name))));

    if(!overview)play.append(links);
    if(steam && t.minutes==null)play.append(localNode("small","Steam playtime is unavailable for this account."),buttonNode("Connections",connections));
    if(!steam && !overview)play.append(localNode("small","Playtime unavailable from this client."));
    if(overview){
      recordedDays(play,month);
      if(steam)play.append(Object.assign(localNode("small","Steam counts all your time in the game. Nexus counts only the sessions it recorded while it was open."),{className:"quiet"}));
    }
  }
  if(tab==="Activity" && month.count){
    const recorded=steamPanel(first,"Recorded in the last 30 days","clock-3");
    recorded.append(statCells(month.stats));
    recordedDays(recorded,month);
  }
  if(tab==="Activity" || tab==="Gameplay"){
    personalTrend(steamPanel(first,"Recent activity","clock-3"),t);
    if(steam)online.push(playerTrend(steamPanel(first,"Steam player count","users"),product));
  }
  if(tab==="Activity"){
    const habits=steamPanel(first,"Playing habits","clock-3");
    const content=localNode("div","");
    content.id="localLaunchHistory";
    habits.append(content);
    paintLaunchHistory(t);
  }
  if(tab==="Achievements" || overview && steam){
    const achievements=steamPanel(first,"Achievements","trophy",overview?()=>showTab("Achievements"):null);
    const list=localNode("div",!steam?"No achievement feed from this client.":
      !linkedSteam || !canSync?"Connect Steam and enable sync for achievements.":
      steamProgress?"Checking Steam achievements…":"Steam achievements are unavailable for this account.");
    list.id="earnedList";
    achievements.append(list);
    if(steam && (!linkedSteam || !canSync))achievements.append(buttonNode("Connections",connections));
  }
  let description;
  if(overview){
    second.append(notes);
    const installation=[t.publisher?.trim(),t.version?.trim() && "Version "+t.version.trim()].filter(Boolean);
    if(product || installation.length){
      const about=steamPanel(second,product?"About the game":"Installed game","layers");
      description=localNode("div","");
      if(installation.length)description.append(localNode("p",installation.join(" · ")));
      about.append(description);
      if(product){
        const links=localNode("div","");
        links.className="gameLinks";
        links.append(buttonNode("Store page ↗",()=>openProduct()));
        if(steam){
          const news=localNode("a","");
          news.className="newsBanner";
          followCatalogLink(news,"https://store.steampowered.com/news/app/"+product.id,"News ↗");
          const guides=localNode("a","");
          followCatalogLink(guides,"https://steamcommunity.com/app/"+product.id+"/guides/","Guides ↗");
          links.append(news,guides);
        }
        const extras=localNode("div","");
        extras.id="gameExtras";
        about.append(links,extras);
      }
    }
  }
  const opinions=overview && product?steamPanel(first,steam?"Ratings and reviews":"Reviews","star"):null;
  if(overview && steam){
    const row=localNode("div","");
    row.className="scoreRow";
    row.id="realScore";
    const summary=localNode("div","");
    summary.className="ratingSummary";
    row.append(summary);
    const rating=localNode("label","Your rating");
    rating.className="personalScore";
    const input=localNode("select","");
    const account=linkedSteam||"local";
    const key="steam:"+product.id;
    input.replaceChildren(...["Unrated",...Array.from({length:10},(_,i)=>(10-i)+" / 10")].map(x=>new Option(x,x)));
    input.value=localPrefs[key]?.rating||localPrefs[key+"@"+account]?.rating||localPrefs[t.key+"@"+account]?.rating||"Unrated";
    input.onchange=()=>saveLocal(key,"rating",input.value);
    rating.append(input);
    row.append(rating);
    opinions.append(row);
  }
  if(overview && product){
    const players=steamPanel(second,"Players","users");
    if(steam)online.push(playerTrend(players,product));
    twitchAudience(players,t);
  }
  if(overview && product){
    loadLibraryProduct(t,product,description,openProduct);
    const reviews=localNode("div","");
    opinions.append(reviews);
    const signal=AbortSignal.timeout(16000);
    const scores=$("#realScore");
    loadGameReviews(reviews,product,product.provider,signal,scores).then(async()=>{
      if(!steam || !reviews.isConnected || reviews.querySelector(".reviewExcerpt"))return;
      const match=await compareProduct(product,"Steam",signal);
      if(!reviews.isConnected || !match?.id)return;
      const gog=localNode("div","");
      reviews.after(gog);
      await loadGameReviews(gog,match,"GOG",signal,scores);
    }).catch(()=>{});
  }
  if(!steam)return;
  const counter=$(".steamOnline");
  counter.textContent="…";
  $(".steamAwards").textContent="—";
  if(steamProgress && statsByGame.has(product.id))paintSteamStats(statsByGame.get(product.id));
  else if(steamProgress && linkedSteam && canSync)launcher("steamStats",{id:Number(product.id)});
  steamPlayerCount(product.id,AbortSignal.timeout(12000))
    .then(count=>{
      counter.textContent=count.toLocaleString();
      for(const node of online)node.textContent=counter.textContent+" playing now";
    }).catch(()=>{
      counter.textContent="—";
      for(const node of online)node.textContent="Steam player count unavailable";
    });
}
async function loadLibraryProduct(t,product,panel,openProduct){
  const artwork=$(".gameHeader");
  const score=$("#realScore");
  const extras=$("#gameExtras");
  const signal=AbortSignal.timeout(12000);
  try{
    const body=await catalogRequest(productDetailsUrl(product.provider,product.id),signal);
    if(!panel.isConnected)return;
    const raw=product.provider==="Steam"?body[product.id]?.data:body;
    const info=productData(product.provider,raw);
    if(product.provider===t.platform){
      rememberRailFacts(t,raw);
      saveRailFacts();
    }
    if(info.description)panel.append(localNode("p",info.description));
    const facts=[info.developers?.join(", "),info.release,info.genres?.join(", ")].filter(Boolean);
    if(facts.length)panel.append(localNode("small",facts.join(" · ")));
    const image=product.provider==="Steam"?safeStoreImage(info.image):
      [raw.images?.background2x,raw.images?.background,raw.images?.boxArt,info.image].map(safeStoreImage).find(Boolean);
    if(!t.sample && image)paintGameArtwork(artwork,t,image,4);
    if(!score)return;
    const critic=localNode("div","");
    panel.append(critic);
    loadCriticReviews(critic,raw);
    const points=raw.metacritic?.score;
    if(Number.isFinite(points)){
      const dial=localNode("div","");
      dial.className="scoreDial";
      dial.style.setProperty("--score",points+"%");
      dial.append(localNode("strong",points));
      score.prepend(dial);
      score.querySelector(".ratingSummary").prepend(localNode("b","Metacritic"));
    }
    if(raw.name && typeof steamReviewFor==="function")steamReviewFor(product,signal).then(summary=>{
      if(summary)score.querySelector(".ratingSummary").prepend(localNode("b",summary));
    }).catch(()=>{});
    if(info.hasDlc){
      extras.append(localNode("small",raw.dlc.length+(raw.dlc.length===1?" add-on":" add-ons")));
      const data=await catalogRequest(new URL("https://store.steampowered.com/api/dlcforapp/?appid="+product.id+"&cc=de&l=english"),signal).catch(()=>null);
      for(const row of (data?.dlc||[]).slice(0,4)){
        if(!/^\d+$/.test(row.id))continue;
        const btn=buttonNode(row.name,()=>openProduct({id:String(row.id),title:row.name,kind:"dlc",url:"https://store.steampowered.com/app/"+row.id+"/",image:row.header_image}));
        btn.className="edition";
        extras.append(btn);
      }
    }
  }catch{if(panel.isConnected)panel.append(localNode("p","Store information unavailable."))}
}
