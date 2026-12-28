// The My stats page: the gaming profile that the Nexus server builds. It only draws what the server sent.
let statsProfile=null, statsProblem="", statsLoading=false, statsAsked=0;
function statsNode(tag,name,...children){
  const node=document.createElement(tag);
  if(name)node.className=name;
  node.append(...children.filter(child=>child!==null && child!==undefined && child!==""));
  return node;
}
const statsTime=seconds=>seconds>=36000?fmt(Math.round(seconds/3600))+"h":formatPlaytime(seconds||0);
const statsAppId=id=>/^steam:(\d+)$/.exec(id)?.[1];
function sampleStatsProfile(){
  const pick=(name,extra)=>{const game=games.find(g=>g.name===name)||games[0];return {id:"steam:"+game.id,name:game.name,...extra}};
  const hour=3600,now=Date.now(),year=new Date().getFullYear();
  return {sample:true,generatedAt:now,since:now-200*864e5,
    person:{username:"player",steam:{name:"Sample player",avatar:null,since:1300000000,level:24}},
    tracking:{steamId:"sample",enabled:true,keyReady:true,lastCheck:now,error:null,games:games.length,factsReady:games.length},
    totals:{week:11*hour,month:46*hour,year:388*hour,lifetime:1240*hour,gamesPlayed:18,sessions:212,activeSeconds:300*hour,activeSessions:190},
    days:Array.from({length:30},(_,i)=>i%7===2?0:(1+(i*5)%4)*2700),
    habits:{hours:Array.from({length:24},(_,i)=>i>8?((i-8)**2)*900:i<2?60000:0),weekdays:[4,3,4,5,9,14,11].map(n=>n*8*hour),typicalSession:5100,longestSession:6.5*hour},
    streak:{current:6,best:19},
    taste:{lifetime:[["RPG",.41],["Action",.27],["Adventure",.18],["Indie",.14]].map(([genre,share])=>({genre,share})),
      month:[["Action",.52],["RPG",.3],["Indie",.18]].map(([genre,share])=>({genre,share}))},
    games:{most:[pick("Baldur’s Gate 3",{seconds:162*hour}),pick("Elden Ring",{seconds:124*hour}),pick("Hades",{seconds:87*hour})],
      month:[pick("Cyberpunk 2077",{seconds:24*hour}),pick("Hades",{seconds:12*hour})],
      close:[pick("Hollow Knight",{unlocked:52,achievements:63})],dropped:[pick("Terraria",{seconds:5*hour,last:now/1000-200*86400})],unplayed:6},
    achievements:{unlocked:412,year:96,recent:[pick("Hades",{title:"Sample achievement",at:now-864e5})]},
    year:{year,months:[30,22,41,35,18,27,40,38,31,29,44,33].map((n,i)=>i<=new Date().getMonth()?n*hour:0),days:171,games:14,
      top:[pick("Baldur’s Gate 3",{seconds:98*hour}),pick("Cyberpunk 2077",{seconds:71*hour})],bestDay:{day:year+"-01-04",seconds:8*hour}},
    playNext:[pick("Outer Wilds",{reason:"You play a lot of Adventure, and you haven't started it",seconds:0}),
      pick("Dead Cells",{reason:"You marked it Want to play, and you haven't started it",seconds:0}),
      pick("Horizon Zero Dawn",{reason:"You play a lot of Action and RPG, and you haven't started it",seconds:0}),
      pick("Risk of Rain 2",{reason:"You play a lot of Action and Indie, and you haven't started it",seconds:0}),
      pick("Portal 2",{reason:"You play a lot of Adventure, and you already started it",seconds:0}),
      pick("Halo Infinite",{reason:"You play a lot of Action, and you haven't started it",seconds:0})]};
}
// Saves the settings the server needs, then keeps a copy so the page also opens while the server is away.
async function loadStatsProfile(change){
  if(!nexusAccount || statsLoading)return;
  statsLoading=true;
  const account=nexusAccount;
  try{
    let profile=await (change?accountRequest("/v1/profile",{method:"PUT",body:change}):accountRequest("/v1/profile"));
    const setup={};
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(zone && profile.timezone!==zone)setup.timezone=zone;
    // Starts by itself once. After Stop, the server remembers the Steam profile, so it stays stopped.
    if(!profile.tracking.steamId && linkedSteam)setup.steamId=linkedSteam;
    if(Object.keys(setup).length)profile=await accountRequest("/v1/profile",{method:"PUT",body:setup});
    if(account!==nexusAccount)return;
    statsProfile=profile;
    statsProblem="";
    try{storeAccountData("gamingProfile",profile)}catch{}
  }catch(error){
    statsProblem=error.status===404?"update":error.status===409?"Another Nexus account on your server already tracks this Steam profile.":error.message;
  }finally{
    statsLoading=false;
    statsAsked=Date.now();
    if(area==="My stats" && !selected)drawStats();
  }
}
// Runs after each sync, so tracking starts even if nobody opens the page.
function refreshStatsProfile(){
  if(Date.now()-statsAsked>(statsProfile && !statsProfile.tracking.steamId && linkedSteam && !statsProblem?0:600000))return loadStatsProfile();
}
function resetStatsProfile(){statsProfile=null;statsProblem="";statsAsked=0}
function statsPage(){
  watchBar(null);
  if(window.launcher){
    if(!statsProfile && accountScope)statsProfile=storedAccountData("gamingProfile",null);
    loadStatsProfile();
  }
  drawStats();
}
function statsNotice(title,text,...actions){
  return statsNode("section","meCard meNotice",localNode("h2",title),localNode("p",text),actions.length?statsNode("div","meActions",...actions):null);
}
function openStatsGame(id){
  const game=window.launcher && realGames().find(game=>game.key===id);
  if(game)localDetails(game);
  else if(!window.launcher){const index=games.findIndex(game=>"steam:"+game.id===id);if(index>=0)detail(index)}
}
function statsCover(game,wide=false){
  const app=statsAppId(game.id), box=statsNode("span",wide?"meThumb":"meCover");
  box.textContent=wide?"":game.name;
  const fixture=games.find(item=>String(item.id)===app);
  const urls=fixture?[art(fixture,wide)]:app?(wide?["header"]:["library_600x900","header"]).map(name=>"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"+app+"/"+name+".jpg"):[];
  if(!urls.length)return box;
  const image=new Image();
  image.alt="";
  image.loading="lazy";
  image.onerror=()=>{const next=urls.shift();if(next)image.src=next;else image.remove()};
  image.src=urls.shift();
  box.append(image);
  return box;
}
function statsGameRow(game,note,share){
  const row=statsNode("button","meGame",statsCover(game,true),statsNode("span","meGameText",localNode("strong",game.name),localNode("small",note)));
  if(share!==undefined){
    const bar=statsNode("i","meShare");
    bar.style.setProperty("--share",Math.round(share*100)+"%");
    row.append(bar);
  }
  row.onclick=()=>openStatsGame(game.id);
  return statsNode("li","",row);
}
const statsList=rows=>statsNode("ol","meGames",...rows);
function statsCard(title,name,...children){
  return statsNode("section","meCard "+name,localNode("h2",title),...children);
}
function statsBars(values,labels,format,ticks){
  const peak=Math.max(1,...values), bars=statsNode("div","meBars");
  values.forEach((value,i)=>{
    const bar=statsNode("span","");
    const label=labels[i]+" · "+format(value);
    bar.style.setProperty("--value",(value/peak).toFixed(4));
    bar.tabIndex=0;
    bar.setAttribute("role","img");
    bar.setAttribute("aria-label",label);
    bar.dataset.tip=label;
    bars.append(bar);
  });
  return statsNode("div","meChart",bars,statsNode("div",ticks.length===values.length?"meTicks each":"meTicks",...ticks.map(text=>localNode("span",text))));
}
function statsGenres(rows){
  return statsNode("ul","meGenres",...rows.slice(0,6).map(({genre,share})=>{
    const bar=statsNode("i","meShare");
    bar.style.setProperty("--share",Math.round(share*100)+"%");
    return statsNode("li","",localNode("span",genre),localNode("b",Math.round(share*100)+"%"),bar);
  }));
}
function statsFacts(rows){
  return statsNode("div","meFacts",...rows.map(([label,value])=>statsNode("div","",localNode("small",label),localNode("strong",value))));
}
const statsHour=hour=>new Date(2026,0,1,hour).toLocaleTimeString([],{hour:"numeric"});
// 2024-01-01 was a Monday, and the server counts from Monday.
const statsWeekday=(day,weekday="long")=>new Date(2024,0,1+day).toLocaleDateString("en-GB",{weekday});
const statsPeak=values=>values.indexOf(Math.max(...values));
function statsSentence(p){
  const top=p.games.month[0];
  if(top){
    const taste=p.taste.month[0]?.genre || p.taste.lifetime[0]?.genre;
    const share=p.totals.month?Math.round(100*top.seconds/p.totals.month):0;
    return (share<100?`${top.name} took ${share}% of your last 30 days`:`You only played ${top.name} in the last 30 days`)+(taste?`, and ${taste} is what you play most.`:".");
  }
  const most=p.games.most[0];
  return most?`${most.name} is your most played game, with ${statsTime(most.seconds)}.`:"Your profile fills in as you play.";
}
function statsTracking(p){
  const t=p.tracking;
  const text=p.sample?"Sample data. In the Windows launcher this page shows your own profile from your server.":
    !t.steamId?(linkedSteam?"Steam tracking has not started yet.":"Connect Steam in Nexus, and your server also counts play from other PCs and a Steam Deck."):
    !t.enabled?"Steam tracking is stopped. Your history is kept.":
    !t.keyReady?"Your server has no Steam Web API key yet, so it can't check Steam. The server update asks for it.":
    t.error?t.error+" "+(t.lastCheck?"Last successful check: "+new Date(t.lastCheck).toLocaleString()+".":""):
    t.lastCheck?"Your server checks Steam every three hours. Last check: "+new Date(t.lastCheck).toLocaleString()+"."+
      (t.factsReady<t.games?` Genres known for ${fmt(t.factsReady)} of ${fmt(t.games)} games so far.`:""):
    "Your server checks Steam for the first time within a few minutes.";
  const actions=[];
  if(!p.sample){
    if(t.steamId && t.enabled)actions.push(buttonNode("Stop Steam tracking",()=>loadStatsProfile({tracking:false})));
    if(t.steamId && !t.enabled)actions.push(buttonNode("Start Steam tracking",()=>loadStatsProfile({tracking:true})));
    if(!t.steamId && !linkedSteam)actions.push(buttonNode("Connections",connections));
    if(t.steamId && linkedSteam && t.steamId!==linkedSteam){
      actions.push(buttonNode("Track the Steam account connected here",()=>{
        show("<h2>Switch Steam account?</h2><p>Your server deletes the Steam history of the account it tracks now and starts again with this one. Recorded sessions stay.</p>");
        const confirm=buttonNode("Switch account",()=>{modal.close();loadStatsProfile({steamId:linkedSteam})});
        confirm.className="primary";
        modal.append(confirm);
      }));
    }
    if(!nexusAccount)actions.push(buttonNode("Sign in",openNexusLogin));
  }
  for(const action of actions)action.disabled ||= !nexusAccount && !["Sign in","Connections"].includes(action.textContent);
  const status=localNode("p",text);
  status.setAttribute("role","status");
  const notes=[status];
  if(statsProblem && statsProblem!=="update")notes.push(localNode("p",(nexusAccount?"":"Offline. ")+statsProblem+" This is the last copy from your server."));
  else if(!p.sample && !nexusAccount)notes.push(localNode("p","Offline. This is the copy from "+new Date(p.generatedAt).toLocaleString()+"."));
  return statsNode("section","meCard meTracking",localNode("h2","Where this comes from"),...notes,actions.length?statsNode("div","meActions",...actions):null);
}
function drawStats(){
  const profile=window.launcher?statsProfile:sampleStatsProfile();
  const focused=page.contains(document.activeElement)?document.activeElement.dataset.focus:null;
  if(!profile || (statsProblem==="update" && window.launcher)){
    page.replaceChildren(statsNode("div","meEmpty",
      statsProblem==="update"?statsNotice("Your server needs an update","My stats is built on your Unraid server, and the version there can't do it yet. Run the Nexus server update on this PC, then try again.",buttonNode("Try again",()=>loadStatsProfile())):
      !nexusAccount?statsNotice("Sign in to see your stats","Your server puts this page together from your sessions and your Steam playtime.",buttonNode("Sign in",openNexusLogin)):
      statsProblem?statsNotice("Your stats didn't load",statsProblem,buttonNode("Try again",()=>loadStatsProfile())):
      statsNotice("Loading your stats…","Your server is putting them together.")));
    return;
  }
  const p=profile, steam=p.person.steam, name=steam?.name || p.person.username;
  const lead=p.games.month[0] || p.games.most[0];
  const art=statsNode("div","stageArt");
  const app=lead && statsAppId(lead.id);
  if(app){
    art.style.backgroundImage=activityArt(app).map(url=>`url("${url}")`).join(",");
    art.classList.add("shown");
  }
  const face=statsNode("span","meFace",name.slice(0,1).toUpperCase());
  if(steam?.avatar){
    const image=new Image();
    image.alt="";
    image.onerror=()=>image.remove();
    image.src=steam.avatar;
    face.append(image);
  }
  const about=[steam?.level!=null?"Steam level "+steam.level:"",steam?.since?"On Steam since "+new Date(steam.since*1000).getFullYear():"",
    p.since?"History since "+new Date(p.since).toLocaleDateString():""].filter(Boolean).join(" · ");
  const stage=statsNode("div","stage activityStage meStage",art,
    statsNode("div","mePerson",face,statsNode("div","",localNode("h1",name),localNode("small",about))),
    p.sample?localNode("span","Sample data"):null,
    statsNode("div","activityLead",localNode("h2","My stats"),localNode("p",statsSentence(p))),
    statsNode("div","stageStrip",...[["Last 7 days",statsTime(p.totals.week)],["Last 30 days",statsTime(p.totals.month)],
      ["Day streak",p.streak.current+(p.streak.best>p.streak.current?" (best "+p.streak.best+")":"")],["All time",statsTime(p.totals.lifetime)],
      ["Achievements",fmt(p.achievements.unlocked)]].map(([label,value])=>statsNode("div","",localNode("small",label),localNode("strong",value)))));
  const cards=[];
  if(p.playNext.length)cards.push(statsCard("Play next","meWide",statsNode("div","meNext",...p.playNext.map(game=>{
    const open=statsNode("button","meNextGame",statsCover(game),localNode("strong",game.name),localNode("small",game.reason+"."));
    open.onclick=()=>openStatsGame(game.id);
    const item=statsNode("div","",open);
    if(!p.sample){
      const dismiss=buttonNode("Not for me",()=>loadStatsProfile({dismiss:game.id}));
      dismiss.className="meDismiss";
      dismiss.disabled=!nexusAccount;
      dismiss.setAttribute("aria-label","Don't suggest "+game.name);
      item.append(dismiss);
    }
    return item;
  }))));
  const dayLabels=p.days.map((_,i)=>new Date(p.generatedAt-(29-i)*864e5).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}));
  cards.push(statsCard("Last 30 days","",statsBars(p.days,dayLabels,statsTime,["30 days ago","Today"]),
    p.games.month.length?statsList(p.games.month.slice(0,3).map(game=>statsGameRow(game,statsTime(game.seconds),game.seconds/p.totals.month))):null));
  const month=p.taste.month.length>0;
  cards.push(statsCard("Your taste","",p.taste.lifetime.length?statsNode("div","meTaste",
    statsNode("div","",localNode("h3","All time"),statsGenres(p.taste.lifetime)),
    month?statsNode("div","",localNode("h3","Last 30 days"),statsGenres(p.taste.month)):null):
    localNode("p","Your server looks up genres a few games at a time, so this appears a while after tracking starts.")));
  const {hours,weekdays,typicalSession,longestSession}=p.habits, hoursKnown=hours.some(Boolean);
  const facts=[];
  if(hoursKnown)facts.push(["Favorite hour",statsHour(statsPeak(hours))]);
  if(weekdays.some(Boolean))facts.push(["Favorite day",statsWeekday(statsPeak(weekdays))]);
  if(typicalSession)facts.push(["Typical session",statsTime(typicalSession)],["Longest session",statsTime(longestSession)]);
  cards.push(statsCard("Your habits","",facts.length?statsFacts(facts):localNode("p","Play a game with Nexus open to see when you play."),
    hoursKnown?statsBars(hours,hours.map((_,i)=>statsHour(i)),statsTime,[0,6,12,18].map(statsHour).concat(statsHour(23))):null,
    weekdays.some(Boolean)?statsBars(weekdays,weekdays.map((_,i)=>statsWeekday(i)),statsTime,weekdays.map((_,i)=>statsWeekday(i,"short"))):null,
    hoursKnown?localNode("small","Hours come from sessions Nexus recorded. Steam only shares totals."):null));
  const y=p.year, months=y.months.map((_,i)=>new Date(2026,i,1).toLocaleDateString("en-GB",{month:"short"}));
  cards.push(statsCard("Your "+y.year,"",statsFacts([["Played",statsTime(p.totals.year)],["Days",y.days],["Games",y.games],["Achievements",fmt(p.achievements.year)],
      ...(y.bestDay?[["Biggest day",new Date(y.bestDay.day+"T12:00").toLocaleDateString("en-GB",{day:"numeric",month:"short"})+" · "+statsTime(y.bestDay.seconds)]]:[])]),
    statsBars(y.months,months,statsTime,months.map(label=>label.slice(0,1))),
    y.top.length?statsList(y.top.slice(0,3).map(game=>statsGameRow(game,statsTime(game.seconds),game.seconds/p.totals.year))):null,
    p.since && new Date(p.since).getFullYear()===y.year?localNode("small","Playtime counts from "+new Date(p.since).toLocaleDateString()+", when recording began."):null));
  if(p.games.most.length)cards.push(statsCard("Most played","",statsList(p.games.most.map(game=>
    statsGameRow(game,statsTime(game.seconds)+(game.achievements?" · "+game.unlocked+" of "+game.achievements+" achievements":""),game.seconds/p.games.most[0].seconds)))));
  if(p.achievements.recent.length || p.games.close.length)cards.push(statsCard("Achievements","",
    p.games.close.length?statsNode("div","",localNode("h3","Close to 100%"),statsList(p.games.close.slice(0,3).map(game=>
      statsGameRow(game,game.unlocked+" of "+game.achievements,game.unlocked/game.achievements)))):null,
    p.achievements.recent.length?statsNode("div","",localNode("h3","Latest"),statsList(p.achievements.recent.slice(0,4).map(item=>
      statsGameRow(item,item.title+" · "+relativeDay(item.at))))):null));
  if(p.games.dropped.length || p.games.unplayed)cards.push(statsCard("Left behind","",
    p.games.unplayed?localNode("p",p.games.unplayed===1?"You own 1 game you've never started.":`You own ${fmt(p.games.unplayed)} games you've never started.`):null,
    p.games.dropped.length?statsList(p.games.dropped.map(game=>statsGameRow(game,statsTime(game.seconds)+(game.last?" · Last played "+relativeDay(game.last*1000):"")))):null));
  const tracking=statsTracking(p);
  // Fill the free half of the last row, or the whole width.
  if(cards.filter(card=>!card.classList.contains("meWide")).length%2===0)tracking.classList.add("meWide");
  cards.push(tracking);
  const scroll=pageScroll().scrollTop;
  page.replaceChildren(stage,statsNode("div","meCards",...cards));
  // Name repeated controls so a background refresh keeps keyboard focus in place.
  page.querySelectorAll("button,[tabindex]").forEach((node,i)=>{node.dataset.focus=i+":"+(node.getAttribute("aria-label")||node.textContent)});
  if(focused)[...page.querySelectorAll("[data-focus]")].find(node=>node.dataset.focus===focused)?.focus({preventScroll:true});
  pageScroll().scrollTop=scroll;
}
