const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const {pathToFileURL} = require("node:url");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,
    args:["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"]});
  try {
    const p = await browser.newPage({reducedMotion:"reduce"});
    p.setDefaultTimeout(3000);
    await p.route("https://shared.fastly.steamstatic.com/**",route=>route.fulfill({path:"ui/orbit.svg",contentType:"image/svg+xml"}));
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(pathToFileURL(process.argv[2] || "ui/index.html").href);
    const cards = p.locator(".card");
    assert.equal(await cards.count(),25);
    await p.evaluate(()=>{
      window.previousCatalogRequest=catalogRequest;
      catalogRequest=async url=>url.pathname.includes("GetMostPlayedGames") ?
        {response:{ranks:[{rank:2,appid:570},{rank:1,appid:730}]}} :
        {[url.searchParams.get("appids")]:{data:{type:"game",name:"Live <game>"}}};
    });
    const popular=p.getByRole("button",{name:"Popular on Steam"});
    await popular.focus();
    await p.keyboard.press("Enter");
    const topGame=p.locator(".mostPlayed .popularGame").first();
    await topGame.waitFor();
    assert.equal(await topGame.innerText(),"Live <game>\nSteam rank 1");
    assert.equal(await topGame.getAttribute("href"),"https://store.steampowered.com/app/730/");
    assert(await popular.evaluate(el=>el===document.activeElement));
    await p.getByRole("button",{name:"Continue playing"}).first().click();
    assert(await p.locator("#continueShelf").isVisible());
    await p.evaluate(()=>{catalogRequest=previousCatalogRequest});
    if (await p.evaluate(()=>typeof startLauncher==="function")) {
      await p.evaluate(()=>{
        window.loginRequests=0;
        window.launcher=action=>{if(action==="login")window.loginRequests++};
        connections();
      });
      assert.equal(await p.getByRole("button",{name:/^Sign in/}).count(),0);
      const connect=p.getByRole("button",{name:"Connect Steam"});
      await connect.focus();
      await p.keyboard.press("Enter");
      assert.match(await p.locator("#steamLoginStatus").innerText(),/Waiting for Steam/);
      await p.keyboard.press("Enter");
      assert.equal(await p.evaluate(()=>window.loginRequests),1);
      await p.evaluate(()=>launcherMessage({steamLoginError:"Steam sign-in was cancelled."}));
      assert.match(await p.locator("#steamLoginStatus").innerText(),/cancelled/);
      assert(await connect.evaluate(e=>e===document.activeElement));
      await p.keyboard.press("Enter");
      assert.equal(await p.evaluate(()=>window.loginRequests),2);
      await p.evaluate(()=>{
        launcherMessage({platforms:[],steamIdentity:"76561198000000000",canSync:false});
        delete window.launcher;
        render();
      });
      assert.match(await p.innerText(".steamConnect"),/Verified SteamID/);
      await p.keyboard.press("Escape");
      await p.evaluate(() => {
        window.opened = [];
        window.open = (...args) => window.opened.push(args);
      });
      await p.click(".hero");
      await p.fill(".journal textarea","Try <stealth> & hacking");
      await p.keyboard.press("Escape");
      await p.click(".hero");
      assert.equal(await p.inputValue(".journal textarea"),"Try <stealth> & hacking");
      assert.equal(await p.locator(".twitch .dayBars i").count(),7);
      assert(await p.locator("#curve").isVisible());
      assert.equal(await p.getByRole("link",{name:/View game news/}).getAttribute("href"),"https://store.steampowered.com/news/app/1091500");
      await p.click("nav button:first-child");
      await p.click(".hero");
      await p.keyboard.press("Escape");
      await p.evaluate(()=>{
        go("Activity");
        meterEvent({record:1091500});
        for(let i=1;i<=125;i++) meterEvent({sample:[i/2,1200,24,8,72,null,4100,140],elapsed:i*5});
        meterEvent({finished:627});
      });
      assert.equal(await p.locator(".pcGrid button").count(),8);
      assert.match(await p.innerText(".pcGrid"),/—/);
      await p.reload();
      await p.evaluate(()=>go("Activity"));
      await p.click('[data-metric="0"]');
      assert.match(await p.innerText("#readings"),/Latest 120 samples/);
      assert.match(await p.innerText(".pcSummary"),/Peak 62.5 %/);
      await p.evaluate(()=>{
        const now=Date.now();
        const day=86400000;
        const seed=(id,name,start,elapsed)=>({
          id,name,start,elapsed,done:true,points:[[20]],
          values:meters.map((_,i)=>i?{n:0,sum:0,peak:0}:{n:1,sum:20,peak:20}),
        });
        historyPC[0].start=now-day;
        historyPC.push(
          ...Array.from({length:29},(_,i)=>seed("manual:a","<em>Local & game</em>",now-2*day-i*1000,1)),
          seed("manual:boundary","Boundary game",now-30*day-120000,305),
          seed("manual:outside","Outside window",now-31*day,7200)
        );
        meterEvent({record:10,recordKey:"manual:a",recordName:"<em>Local & game</em>"});
        currentPC.start=now-3600000;
        meterEvent({sample:[50,null,null,null,null,null,null,null],elapsed:5});
        meterEvent({finished:660});
      });
      await p.reload();
      await p.evaluate(()=>go("Activity"));
      const ranked=p.locator(".activityGames summary");
      assert.equal(await ranked.count(),3);
      assert(await p.locator(".stackedDay").evaluateAll(days=>days.every(day=>!day.children.length ||
        Math.abs([...day.children].reduce((sum,part)=>sum+parseFloat(part.style.height),0)-100)<.01)));
      assert.deepEqual(await ranked.locator("strong").allTextContents(),["<em>Local & game</em>","Cyberpunk 2077","Boundary game"]);
      assert.deepEqual(await ranked.locator("b").allTextContents(),["11m","10m","3m"]);
      assert.match(await ranked.first().innerText(),/30 sessions/);
      await ranked.first().focus();
      await p.keyboard.press("Enter");
      const metrics=p.locator(".activityGames details[open] table");
      assert.match(await metrics.getByRole("row",{name:/^Game CPU/}).innerText(),/21\.0 %\s+50\.0 %/);
      const daily=p.getByRole("region",{name:"Daily recorded playtime"});
      assert(await daily.getByRole("img").count()>=30);
      const timeline=p.getByRole("region",{name:"PC usage timeline"});
      await timeline.getByLabel("Timeline metric",{exact:true}).selectOption("0");
      assert(await timeline.locator(".timelineSession").count()>2);
      assert(await timeline.locator(".timelineSeries").count()>1);
      assert.match(await timeline.innerText(),/Gaps show time without a recording/);
      assert.match(await timeline.innerText(),/Older reading times are estimated/);
      await timeline.getByLabel("Timeline range",{exact:true}).selectOption("1");
      assert.equal(await timeline.locator(".timelineSession").count(),2);
      assert.equal(await p.evaluate(()=>historyPC[0].sampleTimes[0]),5000);
      await p.getByRole("button",{name:"View latest session graph"}).press("Enter");
      assert.match(await p.getByLabel("Recorded session").locator("option:checked").innerText(),/Local & game/);
      assert.equal(await p.getByRole("img",{name:"Game CPU over the latest 1 sample"}).locator("circle").count(),1);
      assert.equal(await p.locator(".activityGames em").count(),0);
      await p.setViewportSize({width:360,height:900});
      assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
      await p.setViewportSize({width:1280,height:900});
      await p.evaluate(()=>go("Library"));
    }
    if (await p.locator("#continueShelf .feature").count()) {
      await p.click("#continueShelf .resume .primary");
      assert.match(await p.innerText("dialog"),/Preview only/);
      await p.keyboard.press("Escape");
      await p.click(".hero");
      assert.match(await p.innerText(".title"), /Cyberpunk/);
      await p.keyboard.press("Escape");
      await p.click(".base button");
      const density = p.getByLabel("Library density");
      const width = (await cards.first().boundingBox()).width;
      await density.selectOption("Compact");
      assert((await cards.first().boundingBox()).width < width);
      await density.selectOption("Balanced");
      await p.keyboard.press("Escape");
      for (const w of [360,390,768,851,1024,1440]) {
        await p.setViewportSize({width:w,height:900});
        assert(await p.evaluate(()=>document.body.scrollWidth <= innerWidth));
      }
    }
    await p.selectOption('[aria-label="Sort by"]',"Player count");
    assert.match(await cards.first().innerText(),/Dota/);
    await p.selectOption('[aria-label="Sort by"]',"Recent");
    assert.match(await cards.first().innerText(),/Cyberpunk/);
    await cards.last().scrollIntoViewIfNeeded();
    await cards.last().focus();
    const y = await p.evaluate(()=>pageScroll().scrollTop);
    await p.keyboard.press("Enter");
    await p.keyboard.press("Escape");
    assert(await cards.last().evaluate(e=>e===document.activeElement));
    assert.equal(await p.evaluate(()=>pageScroll().scrollTop),y);
    await p.selectOption('[aria-label="Collections"]',"Never played");
    await p.fill("#query","cp2077");
    assert.equal(await cards.count(),0);
    await p.getByText(/Search all games/).click();
    assert.equal(await cards.count(),1);
    await p.keyboard.press("Enter");
    await p.getByText("Performance",{exact:true}).first().click();
    assert.match(await p.innerText(".panels"),/104/);
    await p.keyboard.press("Escape");
    assert(await p.locator("#query").evaluate(e=>e===document.activeElement));
    await p.fill("#query","cybrpnk");
    assert.equal(await cards.count(),1);
    await p.setViewportSize({width:390,height:844});
    assert.equal(await p.evaluate(()=>prefs.adaptive),false);
    for(let i=0;i<25;i++){
      await p.evaluate(i=>detail(i),i);
      await p.locator(".gameLogo").waitFor();
      await p.evaluate(()=>document.querySelector(".gameHeader img").decode());
      assert(await p.locator(".title h1").isVisible());
      assert.equal(await p.locator("#wall").getAttribute("src"),null);
      assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    }
    await p.evaluate(()=>{prefs.adaptive=true;detail(0)});
    assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--tone")),"217");
    await p.evaluate(()=>{prefs.adaptive=false;nav()});
    if (await p.evaluate(()=>typeof startLauncher==="function")) {
      await p.setViewportSize({width:1280,height:900});
      await p.evaluate(()=>{
        window.launcherRequests=[];
        startLauncher((op,args)=>launcherRequests.push({op,args}));
        changeLibrary(false);
        launcherMessage({platforms:["Steam","Epic"],steamIdentity:"123",canSync:false});
        launcherMessage({installedGames:[
          {key:"steam:1091500",id:9,steamId:"1091500",name:"Cyberpunk 2077",platform:"Steam"},
          {key:"manual:a",id:10,name:"<em>Local & game</em>",platform:"Manual"},
        ]});
        launcherMessage({steamOwned:[{appid:1091500,name:"Cyberpunk 2077",playtime_forever:125,rtime_last_played:Math.floor(Date.now()/1000)},
          {appid:5,name:"Owned & uninstalled",playtime_forever:0}],identity:"123"});
      });
      assert.equal(await p.locator(".localCard").count(),3);
      assert.equal(await p.locator(".feature .hero").count(),1);
      await p.getByRole("button",{name:"list view"}).click();
      assert.equal(await p.locator(".list .localCard").count(),3);
      await p.getByLabel("Collections").selectOption("Installed");
      assert.equal(await p.locator(".localCard").count(),2);
      const manual=p.locator(".localCard").filter({hasText:"<em>Local & game</em>"});
      await manual.focus();
      await p.keyboard.press("Enter");
      assert.equal(await p.locator(".game h1").textContent(),"<em>Local & game</em>");
      assert.equal(await p.locator(".game em").count(),0);
      await p.keyboard.press("Escape");
      assert(await manual.evaluate(e=>e===document.activeElement));
      await p.getByLabel("Collections").selectOption("All games");
      await p.fill("#query","cp2077");
      assert.equal(await p.locator(".localCard").count(),1);
      await p.locator("#query").press("Enter");
      assert.equal(await p.evaluate(()=>selected?.name),"Cyberpunk 2077");
      assert.deepEqual(errors,[]);
      assert.equal(await p.locator(".steamTime").textContent(),"2h 5m");
      assert.equal(await p.locator(".sampleNotice").count(),0);
      await p.getByRole("button",{name:"Favorite"}).click();
      await p.getByLabel("Game status").selectOption("Playing");
      await p.getByLabel("Next session notes").fill("Real <note>");
      await p.getByRole("button",{name:"Play",exact:true}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"launch",args:{id:9}});
      await p.evaluate(()=>launcherMessage({launchedGame:"steam:1091500"}));
      assert.equal(await p.locator("dialog[open]").count(),0);
      const properties=p.getByRole("button",{name:"Properties",exact:true});
      await properties.click();
      const options=p.getByLabel("Launch options",{exact:true});
      await options.fill("-window-mode borderless");
      await p.getByLabel("Minimize Nexus after launch").check();
      await p.getByRole("button",{name:"Overview",exact:true}).click();
      await properties.click();
      assert.equal(await options.inputValue(),"-window-mode borderless");
      await p.getByRole("button",{name:"Play",exact:true}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"launch",args:{id:9,launchOptions:"-window-mode borderless",minimizeAfterLaunch:true}});
      await p.getByRole("button",{name:"Browse installed files"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"gameFolder",args:{id:9}});
      await p.setViewportSize({width:390,height:900});
      assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
      await p.setViewportSize({width:1280,height:900});
      await p.getByRole("button",{name:"Clear",exact:true}).click();
      assert.equal(await options.inputValue(),"");
      await p.getByLabel("Minimize Nexus after launch").uncheck();
      assert.equal(await p.locator(".steamLast").textContent(),"Today");
      await p.getByRole("button",{name:"Performance",exact:true}).click();
      await p.evaluate(()=>{
        meterEvent({record:9,recordKey:"steam:1091500",recordName:"Cyberpunk 2077"});
        meterEvent({sample:[2,12,30,6,null,null,null,null],elapsed:5});
        meterEvent({finished:5});
      });
      assert.match(await p.locator("#sessionPC").innerText(),/Cyberpunk/);
      await p.getByRole("button",{name:"Overview",exact:true}).click();
      assert.equal(await p.getByLabel("Next session notes").inputValue(),"Real <note>");
      for (const width of [360,390,768,851,1280]) {
        await p.setViewportSize({width,height:900});
        assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
      }
      await p.evaluate(()=>go("Library"));
      await p.getByLabel("Collections").selectOption("Not installed");
      assert.equal(await p.locator(".localCard").count(),1);
      await p.locator(".localCard").filter({hasText:"Owned & uninstalled"}).click();
      assert.match(await p.locator(".title small").textContent(),/Owned · Not installed/);
      await p.getByRole("button",{name:"Install via Steam"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"installSteam",args:{id:5}});
      await p.evaluate(()=>{
        launcherMessage({platforms:["Steam"],steamIdentity:"456",canSync:false});
        launcherMessage({steamOwned:[{appid:5,name:"Other account"}],identity:"123",cached:true});
      });
      assert.equal(await p.locator(".localCard").count(),0);
      await p.evaluate(()=>launcherMessage({installedGames:[
        {id:11,key:"epic:installed",platform:"Epic",name:"Already installed"}
      ]}));
      await p.getByRole("button",{name:"Connections",exact:true}).click();
      await p.getByRole("button",{name:"Import Epic and GOG games"}).click();
      await p.getByLabel("Epic Games owned games").fill("Already installed\nEpic title\nepic title");
      await p.getByLabel("GOG Galaxy owned games").fill("<em>GOG title</em>");
      await p.getByRole("button",{name:"Save owned games"}).click();
      assert.deepEqual(await p.locator(".localCard b").allTextContents(),["<em>GOG title</em>","Epic title"]);
      assert.equal(await p.locator(".localCard em").count(),0);
      await p.locator(".localCard").filter({hasText:"GOG title"}).click();
      await p.getByRole("button",{name:"Open GOG Galaxy"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"client",args:{draft:"GOG"}});
      await p.evaluate(()=>go("Library"));
      await p.getByLabel("Collections").selectOption("Not installed");
      await p.getByRole("button",{name:"Connections",exact:true}).click();
      const epicAccount=p.getByRole("region",{name:"Epic Games account"});
      const gogAccount=p.getByRole("region",{name:"GOG account"});
      const connectEpic=epicAccount.getByRole("button",{name:"Connect Epic Games"});
      await connectEpic.focus();
      await p.keyboard.press("Enter");
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"storeLogin",args:{draft:"Epic"}});
      await p.evaluate(()=>launcherMessage({storeConnection:"Epic",connected:false,busy:true,status:"Waiting for sign-in…"}));
      assert.equal(await connectEpic.getAttribute("aria-disabled"),"true");
      assert(await connectEpic.evaluate(button=>button===document.activeElement));
      await gogAccount.getByRole("button",{name:"Connect GOG"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"storeLogin",args:{draft:"GOG"}});
      await p.evaluate(()=>{
        launcherMessage({storeConnection:"Epic",connected:true,games:[
          {key:"epic:installed",name:"Installed under a different title"},
          {key:"epic:owned",name:"Epic title"}
        ]});
        launcherMessage({storeConnection:"GOG",connected:true,cached:true,games:[{key:"gog:9",name:"<b>Synced GOG</b>"}]});
      });
      assert.match(await gogAccount.innerText(),/1 owned game \(saved locally\)/);
      await epicAccount.getByRole("button",{name:"Sync games"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"storeSync",args:{draft:"Epic"}});
      await p.setViewportSize({width:390,height:900});
      assert(await p.locator("#modal").evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth));
      await p.keyboard.press("Escape");
      assert.deepEqual(await p.locator(".localCard b").allTextContents(),["<b>Synced GOG</b>","<em>GOG title</em>","Epic title"]);
      assert.equal(await p.locator(".localCard b b").count(),0);
      await p.getByRole("button",{name:"Connections",exact:true}).click();
      await gogAccount.getByRole("button",{name:"Disconnect"}).click();
      assert.deepEqual(await p.evaluate(()=>launcherRequests.at(-1)),{op:"storeDisconnect",args:{draft:"GOG"}});
      await p.evaluate(()=>launcherMessage({storeConnection:"GOG",connected:false,games:[]}));
      await p.keyboard.press("Escape");
      assert.deepEqual(await p.locator(".localCard b").allTextContents(),["<em>GOG title</em>","Epic title"]);
      await p.setViewportSize({width:1280,height:900});
      await p.evaluate(()=>changeLibrary(true));
      assert.equal(await p.locator(".card").count(),25);
      await p.evaluate(()=>detail(6));
      assert.equal(await p.locator(".journal textarea").inputValue(),"Try <stealth> & hacking");
    }
    await p.setViewportSize({width:390,height:844});
    await p.evaluate(()=>go("Library"));
    assert.deepEqual(await p.locator("header nav button").allTextContents(),await p.evaluate(()=>hybrid)?["Library","Activity","My stats"]:["Library","Activity"]);
    await p.click("#toggle");
    await p.locator(".mobileNav").getByRole("button",{name:"Activity",exact:true}).press("Enter");
    assert.equal(await p.locator("#page h1").first().textContent(),"Activity");
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log("Library and 25 detail pages passed");
  } finally { await browser.close(); }
})();
