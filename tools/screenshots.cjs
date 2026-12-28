// Takes the pictures for the README: node tools/screenshots.cjs [name...]. Needs Playwright with Chromium.
// The launcher's own pages run against a simulated Windows host with the made-up games from sample-art.cjs.
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const art=require("./sample-art.cjs");

const root=path.join(__dirname,".."), folder=path.join(root,"docs/screenshots");
const origin="https://launcher.nexus.example/", server="https://nexus.example";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"};
const day=86400000, hour=3600;
// The same evening every time, so new pictures differ only where Nexus does.
const now=new Date(2026,5,18,20,30).getTime();
const game=name=>art.games.find(game=>game.name===name);
const random=(seed=>()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296})(11);

// One or two sessions on most evenings of the last 30 days.
const sessions=[];
const played=["Lantern Tide","Velvet Rally","The Quiet Reactor","Lantern Tide","Duskwarden","Lantern Tide","Velvet Rally"];
for(let back=0;back<30;back++)for(let turn=0;turn<2;turn++){
  if(random()<.32)continue;
  const {id,name}=game(played[(back*2+turn)%played.length]);
  const elapsed=Math.round((.5+random()*1.7)*hour), start=now-back*day-(turn?7.5:3)*hour*1000;
  const base=[38,6100,46,17.5,82,66,7400,214];
  const points=sessions.length<30?Array.from({length:120},(_,i)=>base.map((value,k)=>Math.round(value*(1+Math.sin(i/9+k)*.05+(random()-.5)*.08)*10)/10)):[];
  sessions.push({id:"steam:"+id,name,start,elapsed,active:Math.round(elapsed*(.82+random()*.15)),done:true,averageFPS:92+random()*46,points,
    sampleTimes:points.map((_,i)=>Math.round(i*elapsed*1000/120)),values:base.map(value=>({n:120,sum:value*120,peak:value*1.14}))});
}
const seconds=(name,from=30)=>sessions.filter(s=>s.name===name && s.start>now-from*day).reduce((sum,s)=>sum+s.elapsed,0);

const pick=(name,more)=>({id:"steam:"+game(name).id,name,...more});
const total=list=>list.reduce((sum,item)=>sum+item,0);
const days=Array.from({length:30},(_,i)=>total(sessions.filter(s=>Math.floor((now-s.start)/day)===29-i).map(s=>s.elapsed)));
const month=[...new Set(played)].map(name=>pick(name,{seconds:seconds(name)})).sort((a,b)=>b.seconds-a.seconds);
const months=[34,28,41,37,45,0,0,0,0,0,0,0].map(n=>n*hour);months[5]=total(days.slice(12));
const profile={generatedAt:now,since:now-200*day,timezone:"UTC",
  person:{username:"player",steam:{name:"Sample player",avatar:null,since:1300000000,level:24}},
  tracking:{steamId:"76561198000000001",enabled:true,keyReady:true,lastCheck:now,error:null,games:12,factsReady:12},
  totals:{week:total(days.slice(-7)),month:total(days),year:total(months),lifetime:total(art.games.map(g=>g.hours))*hour,gamesPlayed:10,sessions:212,activeSeconds:300*hour,activeSessions:190},
  days,habits:{hours:Array.from({length:24},(_,i)=>i>8?((i-8)**2)*900:i<2?60000:0),weekdays:[4,3,4,5,9,14,11].map(n=>n*8*hour),typicalSession:5100,longestSession:5.5*hour},
  streak:{current:6,best:19},
  taste:{lifetime:[["RPG",.37],["Adventure",.25],["Racing",.2],["Puzzle",.18]].map(([genre,share])=>({genre,share})),
    month:[["Adventure",.44],["Racing",.28],["RPG",.16],["Puzzle",.12]].map(([genre,share])=>({genre,share}))},
  games:{most:["Duskwarden","Lantern Tide","Neon Orchard"].map(name=>pick(name,{seconds:game(name).hours*hour})),month,
    close:[pick("The Quiet Reactor",{unlocked:31,achievements:36})],dropped:[pick("Paper Harbor",{seconds:9*hour,last:now/1000-190*86400})],unplayed:2},
  achievements:{unlocked:286,year:74,recent:[pick("Lantern Tide",{title:"Keep the light on",at:now-day}),pick("Velvet Rally",{title:"Sunset lap",at:now-2*day})]},
  year:{year:2026,months,days:118,games:9,top:[pick("Duskwarden",{seconds:58*hour}),pick("Lantern Tide",{seconds:46*hour})],bestDay:{day:"2026-01-04",seconds:6*hour}},
  playNext:[["Kite & Cinder","You play a lot of Action, and you haven't started it"],["Tiny Monsoon","You marked it Want to play, and you haven't started it"],
    ["Saltglass","You play a lot of Adventure, and you already started it"],["Paper Harbor","You play a lot of Puzzle, and you already started it"],
    ["Orbit Janitor","You stopped close to the end"],["Moss & Marrow","You play a lot of RPG, and you already started it"]].map(([name,reason])=>pick(name,{reason,seconds:game(name).hours*hour}))};

// Runs in the page. Stands in for the Windows part of Nexus and for the home server.
function host({games,sessions,now,profile}){
  localStorage.setItem("nexusSessions",JSON.stringify(sessions));
  localStorage.setItem("nexusRealGames",JSON.stringify({["steam:"+games[0].id]:{fav:true,note:"Ask the harbor master about the second lamp."}}));
  const listeners=new Set(), say=data=>[...listeners].forEach(listener=>listener({data})), steam="76561198000000001";
  const goals=["Keep the light on","First crossing","Storm watch","Every bell in the bay","Night shift"];
  const answer={
    scan:()=>{
      say({platforms:["Steam","Epic","GOG"],steamIdentity:steam,canSync:true});
      say({installedGames:games.filter(g=>g.days!==null && g.days<30).map((g,i)=>({id:i+1,key:"steam:"+g.id,steamId:String(g.id),name:g.name,platform:"Steam",historyOwner:steam}))});
    },
    sync:()=>say({identity:steam,steamOwned:games.map(g=>({appid:g.id,name:g.name,playtime_forever:g.hours*60,playtime_2weeks:g.days!==null && g.days<14?g.hours*15:0,
      rtime_last_played:g.days===null?0:Math.round(now/1000-g.days*86400-3600)}))}),
    steamStats:m=>say({steamStats:m.id,id:m.id,identity:steam,stats:[],achievements:Array.from({length:42},(_,i)=>({apiname:"a"+i,name:goals[i]||"Achievement "+i,
      description:"",achieved:i<27?1:0,unlocktime:i<27?Math.round(now/1000-(i+1)*86400*1.3):0}))}),
    catalog:m=>say({catalogId:m.id,catalogBody:m.url.startsWith("https://api.steampowered.com/")?JSON.stringify({response:{player_count:3174}}):null}),
    nexusApi:m=>{
      const at=new URL(m.url).pathname;
      const body=at==="/v1/profile"?profile:at==="/v1/library"?{games:{},collections:{}}:at==="/v1/devices"?{devices:[]}:at.endsWith("/activity")?{sessions:0}:{ok:true};
      say({nexusReply:m.pid,status:200,body:JSON.stringify(body)});
    },
    nexusSession:m=>say({nexusReply:m.pid,status:200,body:"null"}),
  };
  window.chrome={...window.chrome,webview:{addEventListener:(type,listener)=>listeners.add(listener),removeEventListener:(type,listener)=>listeners.delete(listener),postMessage:m=>setTimeout(()=>answer[m.op]?.(m))}};
  window.sampleHost={say};
  addEventListener("load",()=>say({frame:true,launcher:true,backendRequired:true,maximized:false,deviceName:"PC"}));
}

const shots={
  async library(page){
    await page.evaluate(id=>{stageChoice="steam:"+id;render()},game("Duskwarden").id);
    await page.locator(".hero",{hasText:"Duskwarden"}).waitFor();
  },
  async "game-page"(page){
    await page.locator(".localCard",{hasText:"Lantern Tide"}).first().click();
    await page.locator(".game .title h1").waitFor();
  },
  async activity(page){await page.locator("header nav").getByRole("button",{name:"Activity",exact:true}).click()},
  async "my-stats"(page){
    await page.evaluate(server=>connectAccount(server,{token:"sample",username:"player"}),server);
    await page.locator("header nav").getByRole("button",{name:"My stats",exact:true}).click();
    await page.locator(".meNextGame").first().waitFor();
  },
};
(async()=>{
  const names=process.argv.slice(2).length?process.argv.slice(2):Object.keys(shots);
  fs.mkdirSync(folder,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const drawn=new Map();
    const draw=async(kind,game)=>{
      const key=kind+game.id;
      if(!drawn.has(key))drawn.set(key,(async()=>{
        const {width,height,svg}=art[kind](game), page=await browser.newPage({viewport:{width,height}});
        await page.setContent(`<style>body{margin:0}svg{display:block}</style>`+svg);
        const image=await page.screenshot(kind==="logo"?{omitBackground:true}:{type:"jpeg",quality:92});
        await page.close();
        return image;
      })());
      return drawn.get(key);
    };
    await Promise.all(names.map(async name=>{
      const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2,reducedMotion:"reduce",timezoneId:"UTC",locale:"en-US"});
      page.setDefaultTimeout(20000);
      page.on("pageerror",error=>{throw error});
      await page.clock.setFixedTime(now);
      await page.route("**/*",async route=>{
        const url=new URL(route.request().url()), file=path.join(root,"ui",decodeURIComponent(url.pathname));
        if(url.href.startsWith(origin) && fs.existsSync(file))return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||"application/octet-stream"});
        const [,id,kind]=/\/apps\/(\d+)\/(\w+)\.(?:jpg|png)$/.exec(url.pathname)||[], sample=art.games.find(game=>String(game.id)===id);
        return sample && art[kind]?route.fulfill({body:await draw(kind,sample),contentType:kind==="logo"?"image/png":"image/jpeg"}):route.abort();
      });
      await page.addInitScript(host,{games:art.games,sessions,now,profile});
      await page.goto(origin+"browser.html");
      await page.locator(".localCard").first().waitFor();
      await shots[name](page);
      await page.mouse.move(0,0);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      await page.screenshot({path:path.join(folder,name+".jpg"),type:"jpeg",quality:88});
      console.log("docs/screenshots/"+name+".jpg");
    }));
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
