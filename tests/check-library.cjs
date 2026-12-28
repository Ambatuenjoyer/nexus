
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,
   args:["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"]});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  p.on("pageerror",err=>errors.push(err.message));
  await p.route("https://launcher.nexus.example/**",r=>r.fulfill({path:path.join("ui",new URL(r.request().url()).pathname)}));
  await p.addInitScript(()=>{
    window.chrome??={};
    window.log=[];
    const listeners=new Set();
    window.chrome.webview={
      postMessage:m=>log.push(m),
      addEventListener:(name,fn)=>listeners.add(fn),
      removeEventListener:(name,fn)=>listeners.delete(fn)
    };
    window.receive=data=>[...listeners].forEach(fn=>fn({data}));
  });
  await p.goto("https://launcher.nexus.example/browser.html");
  await p.evaluate(()=>receive({frame:true}));
  await p.waitForFunction(()=>document.getAnimations().length===0);
  assert.equal(await p.evaluate(()=>typeof window.Hls),"undefined");
  await p.evaluate(()=>receive({storeConnection:"GOG",connected:true,status:"Library synced.",games:[{key:"gog:1",name:"GOG bridge fixture"}]}));
  assert.equal(await p.evaluate(()=>storeConnections.get("GOG").games[0].name),"GOG bridge fixture");
  await p.evaluate(()=>receive({storeConnection:"GOG",connected:false,games:[]}));
  for(const width of [1440,1280,1161,900,780,390]){
    await p.setViewportSize({width,height:900});
    const excess=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.equal(excess,0,"library overflow at "+width);
  }
  await p.setViewportSize({width:1440,height:900});
  await p.evaluate(()=>{
    receive({frame:true,launcher:true});
    receive({platforms:["Steam","Epic","Ubisoft","XIVLauncher"],steamIdentity:"",canSync:false});
    receive({installedGames:[
      {id:7,key:"steam:1091500",name:"Cyberpunk <Test>",steamId:"1091500",platform:"Steam",steamMinutes:125,steamLast:1700000000},
      {key:"gog:1",name:"GOG catalog-only game",platform:"GOG"},
      {key:"epic:2",name:"Epic catalog-only game",platform:"Epic"}
    ]});
  });
  assert.equal(await p.locator(".localCard").count(),1);
  assert.equal(await p.innerText(".rail button[data-game-key] small"),"2.1h");
  assert.deepEqual(await p.evaluate(()=>[0,1,30,60,95].map(sidebarHours)),["0h","<0.1h","0.5h","1h","1.6h"]);
  await p.click(".localCard");
  assert.equal(await p.innerText(".game .title h1"),"Cyberpunk <Test>");
  await reply("store.steampowered.com",{1091500:{data:{short_description:"From Steam"}}},"/api/appdetails");
  await reply("api.steampowered.com",{response:{player_count:753}});
  await reply("steamcharts.com",Array.from({length:14},(_,i)=>[Date.now()-(13-i)*86400000,400+i]));
  assert.match(await p.innerText(".game .panels"),/753 playing now/);
  assert.equal(await p.locator(".game [aria-label='Steam players by day']").count(),1);
  await reply("www.twitch.tv","https://static-cdn.jtvnw.net/ttv-boxart/65876-272x380.jpg");
  await reply("twitchtracker.com",'<div class="g-x-s-value to-number">1100</div><div class="g-x-s-label color-live">Live viewers</div><div class="g-x-s-value to-number">61</div><div class="g-x-s-label color-live">Live channels</div>');
  assert.match(await p.innerText(".trend.twitch"),/61 channels/);
  assert.match(await p.innerText(".game .panels"),/From Steam/);
  // Every game gets the same play time chart, with or without recordings, and one day label at a time.
  assert.match(await p.innerText(".recordedDays"),/No sessions recorded in the last 30 days/);
  await p.evaluate(async()=>{
    const now=Date.now();
    historyPC=[{id:"steam:1091500",name:"Cyberpunk <Test>",start:now-3*86400000,elapsed:3600,done:true,points:[],values:[]}];
    await localDetails(realGames().find(g=>g.key==="steam:1091500"));
  });
  assert.match((await p.innerText("#playDetails")).replace(/\s+/g," "),/Nexus, last 30 days 1h 0m Sessions 1$/);
  assert.equal(await p.locator(".unrecorded").count(),0);
  const day=p.locator(".recordedDays .dayBars > span");
  await day.nth(8).click();
  await day.nth(20).hover();
  assert.equal(await day.evaluateAll(days=>days.filter(d=>{
    const label=getComputedStyle(d,"::after");
    return label.content!=="none" && label.display!=="none";
  }).length),1);
  await p.evaluate(()=>{historyPC=[]});
  await p.locator(".game .tabs").getByRole("button",{name:"Activity",exact:true}).click();
  assert.equal(await p.locator("#personalTrend .dayBars span").count(),14);
  await p.locator(".game .tabs").getByRole("button",{name:"Overview",exact:true}).click();
  assert.equal(await p.innerText(".steamTime"),"2h 5m");
  await p.click("#localLaunch");
  assert(await p.evaluate(()=>log.some(m=>m.op==="launch"&&m.id===7)));
  await p.getByRole("button",{name:"Performance",exact:true}).click();
  await p.getByRole("button",{name:"Record session"}).click();
  await p.evaluate(()=>receive({apps:[{pid:42,name:"Test process"}]}));
  await p.getByRole("button",{name:"Start recording"}).click();
  assert(await p.evaluate(()=>log.some(m=>m.op==="record"&&m.id===7&&m.draft==="local"&&m.pid===42)));
  await p.evaluate(()=>{
    receive({record:7,recordKey:"steam:1091500",recordName:"Cyberpunk <Test>"});
    receive({finished:5});
  });
  assert.match(await p.locator("#sessionPC").innerText(),/Cyberpunk <Test>/);
  await p.evaluate(()=>{
    go("Activity");
    receive({record:7,recordKey:"steam:1091500",recordName:"Cyberpunk <Test>"});
    receive({sample:Array(8).fill(1),elapsed:5,active:5,fpsError:"Denied <b>access</b>"});
    refreshActivityTimeline();
  });
  assert.equal(await p.innerText("#fpsProblem"),"FPS was not recorded. Denied <b>access</b>");
  await p.evaluate(()=>{receive({finished:6,averageFPS:60});refreshActivityTimeline()});
  assert.equal(await p.locator("#fpsProblem").count(),0);
  await p.click(".avatar");
  await p.locator("#profileMenu").getByRole("button",{name:"Accounts"}).click();
  assert.equal(await p.locator(".integration").count(),5);
  await p.click(".steamConnect button");
  assert(await p.evaluate(()=>log.some(m=>m.op==="login")));
  await p.keyboard.press("Escape");
  async function reply(provider, body, pathname, appid) {
    if(!pathname && body && Object.hasOwn(body,"results_html"))pathname="/search/results/";
    await p.waitForFunction(({provider,pathname,appid})=>log.some(m=>m.op==="catalog" &&
      new URL(m.url).host===provider && (!pathname || new URL(m.url).pathname===pathname) &&
      (!appid || ["appid","appids"].some(key=>new URL(m.url).searchParams.get(key)===appid))),{provider,pathname,appid},{timeout:10000});
    return new URL(await p.evaluate(({provider,body,pathname,appid})=>{
      const matches=m=>m.op==="catalog" && new URL(m.url).host===provider &&
        (!pathname || new URL(m.url).pathname===pathname) &&
        (!appid || ["appid","appids"].some(key=>new URL(m.url).searchParams.get(key)===appid));
      const index=appid ? log.findLastIndex(matches) : log.findIndex(matches);
      const [m]=log.splice(index,1);
      receive({catalogId:m.id,catalogBody:typeof body==="string"?body:body && JSON.stringify(body)});
      return m.url;
    },{provider,body,pathname,appid}));
  }
  await p.locator("nav").getByRole("button",{name:"Library",exact:true}).click();
  await p.getByRole("button",{name:"Popular on Steam",exact:true}).click();
  const charts=p.getByRole("link",{name:/^Top played/});
  assert.equal(await charts.getAttribute("href"),"https://store.steampowered.com/charts/mostplayed/");
  await p.getByRole("button",{name:"Continue playing",exact:true}).click();
  await p.evaluate(()=>receive({installedGames:[1091500,570,1145360].map((id,i)=>({id:7+i,key:"steam:"+id,name:"Stage "+id,
    steamId:String(id),platform:"Steam",steamMinutes:300,steamLast:Math.floor(Date.now()/1000)-i*3600}))}));
  // Covers under the artwork preview their game, and the choice survives a background update.
  await p.locator(".recentGame").nth(1).hover();
  await p.waitForFunction(()=>document.querySelector(".feature .hero strong").textContent==="Stage 570");
  await p.evaluate(()=>render());
  assert.equal(await p.locator(".feature .hero strong").innerText(),"Stage 570");
  await p.locator(".feature").getByRole("button",{name:"Play",exact:true}).click();
  assert(await p.evaluate(()=>log.some(m=>m.op==="launch"&&m.id===8)));
  assert.equal(await p.innerText(".playState"),"Starting…");
  await p.evaluate(()=>receive({record:8,recordKey:"steam:570",recordName:"Stage 570"}));
  assert.equal(await p.innerText(".playState"),"Playing now");
  // Nothing may animate while a game runs.
  await p.locator(".recentGame").nth(2).click();
  assert.equal(await p.innerText(".game .title h1"),"Stage 1145360");
  assert.equal(await p.evaluate(()=>document.getAnimations().length),0);
  await p.evaluate(async()=>{receive({finished:5});await backToLibrary()});
  assert(!await p.evaluate(()=>document.body.classList.contains("still")));
  await p.locator('.localCard[data-game-key="steam:1145360"]').click();
  // The library fades into the game page as a whole: nothing in the new page starts out invisible.
  await p.locator(".game .title").waitFor();
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll(".game :is(.command,.stageStrip,.gameBar,.panels article)")]
    .filter(node=>getComputedStyle(node).opacity!=="1").length),0);
  await p.waitForFunction(()=>document.getAnimations().length===0);
  // Luma's Games menu gets keys and times only, and a start from there uses the same launch options.
  const fromLuma=await p.evaluate(()=>{
    log.length=0;
    saveLocal("steam:570","launchOptions","-novid");
    receive({recentGames:true});receive({launchFromLuma:"steam:570"});receive({launchFromLuma:"steam:999"});
    return log.filter(m=>["recentGames","launch"].includes(m.op));
  });
  assert.equal(fromLuma.length,2);
  const recent=JSON.parse(fromLuma[0].payload);
  assert.deepEqual(recent.map(g=>g.key),["steam:570","steam:1091500","steam:1145360"]);
  assert.deepEqual(Object.keys(recent[0]),["key","last"]);
  assert(Math.abs(recent[1].last-Date.now()/1000)<60);
  assert.deepEqual([fromLuma[1].id,fromLuma[1].launchOptions,fromLuma[1].fromLuma],[8,"-novid",true]);
  // The bar with the tabs stays in view and gains a Play button.
  assert(await p.locator(".barPlay").isHidden());
  await p.setViewportSize({width:1440,height:600});
  await p.evaluate(()=>{pageScroll().scrollTop=700});
  await p.locator(".gameBar.stuck .barPlay").waitFor();
  await p.setViewportSize({width:1440,height:900});
  await p.evaluate(()=>go("Library"));
  await p.evaluate(()=>{window.opened=[];window.open=url=>opened.push(url)});
  await p.evaluate(()=>{
    document.body.insertAdjacentHTML("beforeend",'<div id="linkTest"><a href="https://example.com/a?b=1">out</a><a href="javascript:void 0">script</a></div>');
    document.querySelectorAll("#linkTest a").forEach(link=>link.click());
  });
  assert.deepEqual(await p.evaluate(()=>opened),["https://example.com/a?b=1"]);
  assert.equal(new URL(p.url()).pathname,"/browser.html");
  assert(!await p.evaluate(()=>log.some(m=>["navigate","layout","plugins","storeTheme"].includes(m.op))));
  assert.deepEqual(errors,[]);
  console.log("Library, game page, recording and external links passed");
 }finally{await browser.close()}
})();
