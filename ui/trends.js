// Public audience data is keyed by game, never by Steam account.
const audienceRequests=new Map();
function audienceData(key,load,ttl=300000){
  const found=audienceRequests.get(key);
  if(found && found.expires>Date.now())return found.promise;
  const promise=load().catch(error=>{audienceRequests.delete(key);throw error});
  audienceRequests.set(key,{promise,expires:Date.now()+ttl});
  return promise;
}
function chartDay(time){
  const date=new Date(time);
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;
}
function activityEvents(t,achievements){
  const launches=localPrefs[t.key]?.launches || (t.launched?[t.launched]:[]);
  const events=[...launches,...achievements.filter(a=>a.achieved && a.unlocktime>0).map(a=>a.unlocktime*1000)];
  const days=Array(14).fill(0);
  const today=chartDay(Date.now());
  for(const time of events){
    const i=13+chartDay(time)-today;
    if(i>=0 && i<14)days[i]++;
  }
  return days;
}
function drawPersonalTrend(t,awards=[]){
  const chart=$("#personalTrend");
  if(!chart || selected?.key!==t.key)return;
  const days=activityEvents(t,awards);
  const total=days.reduce((a,b)=>a+b,0);
  chart.innerHTML=activityLine(days,n=>n+" events","Nexus launches and Steam achievements");
  chart.prepend(localNode("small",total+" events in 14 days · Nexus launches and Steam unlocks"));
}
function personalTrend(panel,t){
  const activity=localNode("div","");
  activity.className="trend";
  const body=localNode("div","");
  body.id="personalTrend";
  activity.append(body);
  panel.append(activity);
  drawPersonalTrend(t);
}
function playerTrend(players,product){
  const live=localNode("strong","Checking Steam player count…");
  const chart=localNode("div","Loading 14-day history…");
  chart.className="trend";
  const link=localNode("a","");
  followCatalogLink(link,"https://steamcharts.com/app/"+product.id,"Steam Charts ↗");
  players.append(live,chart,link);
  audienceData("players:"+product.id,async()=>{
    const url=new URL("https://steamcharts.com/app/"+product.id+"/chart-data.json");
    const rows=await catalogRequest(url,AbortSignal.timeout(12000));
    if(!Array.isArray(rows))throw Error();
    return rows;
  },1800000).then(rows=>{
    if(!chart.isConnected)return;
    const days=Array(14).fill(null);
    const today=chartDay(Date.now());
    for(const row of rows){
      if(!Array.isArray(row))continue;
      const [time,n]=row;
      if(!Number.isFinite(time)||!Number.isInteger(n)||n<0)continue;
      const i=13+chartDay(time)-today;
      if(i>=0 && i<14)days[i]=Math.max(days[i]??0,n);
    }
    if(!days.some(Number.isFinite))throw Error();
    chart.innerHTML=days.includes(null)?dayBars(days,n=>n==null?"No observation":fmt(n)+" players"):
      activityLine(days,n=>fmt(n)+" players","Steam players by day");
    chart.prepend(localNode("small","Daily peak observed · last 14 days"));
  }).catch(()=>chart.textContent="14-day player history unavailable.");
  return live;
}
function twitchSlug(name){
  return name.normalize("NFKD").toLowerCase().replace(/[™®©'’]/g,"").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
}
async function twitchReport(slug){
  const signal=AbortSignal.timeout(15000);
  const category=await catalogRequest(new URL("https://www.twitch.tv/directory/category/"+slug),signal,"text");
  const id=category.match(/static-cdn\.jtvnw\.net\/ttv-boxart\/(\d+)(?:_IGDB)?-\d+x\d+\.jpg/i)?.[1];
  if(!id)throw Error();
  const url="https://twitchtracker.com/games/"+id;
  try{
    const html=await catalogRequest(new URL(url),signal,"text");
    const stats={};
    const pairs=/<div class="g-x-s-value to-number">([\d,]+)<\/div>\s*<div class="g-x-s-label [^"]+">([^<]+)<\/div>/g;
    for(const [,value,label] of html.matchAll(pairs))stats[label]=Number(value.replaceAll(",",""));
    if(!Number.isFinite(stats["Live viewers"])||!Number.isFinite(stats["Live channels"]))throw Error();
    return {viewers:stats["Live viewers"],channels:stats["Live channels"],avg:stats["Avg viewers"],avgChannels:stats["Avg channels"],url,source:"TwitchTracker",time:Date.now()};
  }catch{
    const fallback="https://www.twitchmetrics.net/g/"+id+"-"+slug;
    const html=await catalogRequest(new URL(fallback),signal,"text");
    const read=pattern=>Number(html.match(pattern)?.[1].replaceAll(",",""));
    const viewers=read(/>([\d,]+) current viewers</i),channels=read(/>([\d,]+) live channels</i);
    if(!Number.isFinite(viewers)||!Number.isFinite(channels))throw Error();
    return {viewers,channels,url:fallback,source:"TwitchMetrics",time:Date.now()};
  }
}
// Adds the Twitch audience to the Players panel. A game without one leaves no empty text behind.
function twitchAudience(players,t){
  const slug=twitchSlug(t.name.replace(/[™®©]/g,""));
  const panel=localNode("section","");
  panel.className="twitchAudience";
  players.append(panel);
  const link=localNode("a","");
  followCatalogLink(link,"https://www.twitch.tv/directory/category/"+slug,"Watch on Twitch ↗");
  const data=localNode("div","Checking Twitch audience…");
  data.className="trend twitch";
  panel.append(localNode("h4","Twitch"),data,link);
  audienceData("twitch:"+slug,()=>twitchReport(slug)).then(report=>{
    if(!panel.isConnected)return;
    const summary=localNode("div","");
    summary.className="chartHead";
    summary.append(localNode("strong",fmt(report.viewers)+" viewers"),localNode("span",fmt(report.channels)+" channels"));
    data.replaceChildren(summary);
    if(Number.isFinite(report.avg)&&Number.isFinite(report.avgChannels))
      data.append(localNode("small","7-day average · "+fmt(report.avg)+" viewers · "+fmt(report.avgChannels)+" channels"));
    const source=localNode("a","");
    followCatalogLink(source,report.url,report.source+" ↗");
    const stamp=localNode("small","Checked "+new Date(report.time).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})+" · ");
    stamp.append(source);
    data.append(stamp);
  }).catch(()=>{
    panel.remove();
    if(players.children.length===1)players.remove();
  });
}
