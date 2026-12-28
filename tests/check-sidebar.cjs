const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const p=await browser.newPage({viewport:{width:1160,height:800},reducedMotion:"reduce"});
    p.setDefaultTimeout(2500);
    await p.clock.install();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("https://**",r=>r.abort());
    const hero="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/702/library_hero.jpg";
    // Steam has pictures for that game and for the sample games.
    for(const picture of [hero,/\/apps\/(105600|1085660|1086940|1091500|1145360|1151640|1172470|1174180|1240440|1245620|1466860|1593500|275850|292030|367520|39210|413150|489830|570|578080|588650|620|632360|753640|814380)\//])
      await p.route(picture,route=>route.fulfill({path:"ui/orbit.svg",contentType:"image/svg+xml"}));
    await p.goto(pathToFileURL(process.argv[2]||"ui/browser.html").href);
    await p.evaluate(()=>{
      startLauncher(()=>{});
      prefs.libraryRotation=false;
      prefs.restartDays=30;
      changeLibrary(false);
      saveLocal("a","status","Playing");
      launcherMessage({installedGames:[
        {key:"a",id:1,name:"Aurora",platform:"Steam",steamId:"1001",steamMinutes:120},
        {key:"b",id:2,name:"Cascade",platform:"Steam",steamId:"1002",steamMinutes:0}
      ]});
      catalogRequest=async url=>{
        const id=url.searchParams.get("appids");
        return {[id]:{data:{name:"Example",categories:[{description:id==="1001"?"Single-player":"Multi-player"}]}}};
      };
      window.stable=[".localShelf",".libraryHead",".rail"].map(s=>document.querySelector(s));
    });
    for(const [tab,count] of [["Playing",1],["Paused",0],["All games",2]]){
      await p.locator("#page .tabs").getByText(tab,{exact:true}).click();
      assert.equal(await p.locator(".localCard").count(),count);
      assert(await p.evaluate(()=>stable.every(el=>el.isConnected)));
      assert.equal(await p.locator(".rail [data-game-key]").count(),2);
    }
    assert.equal(await p.getByText("Preview library",{exact:true}).count(),0);
    await p.fill(".railSearch input","cas");
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    await p.fill(".railSearch input","");
    assert.deepEqual(await p.locator(".libraryStatusGroup h2").allTextContents(),["Playing","Backlog"]);
    await p.getByRole("button",{name:"Filters",exact:true}).click();
    await p.getByLabel("Single-player",{exact:true}).check();
    await p.waitForFunction(()=>document.querySelector("#railCoverage")?.textContent.includes("2 of 2"));
    assert.equal(await p.locator(".railFooter strong").textContent(),"1 game");
    await p.click("#railFilters .primary");
    assert.deepEqual(await p.locator(".localCard b").allTextContents(),["Aurora"]);
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    await p.getByLabel("Sidebar filters").click();
    await p.getByRole("button",{name:"Reset filters",exact:true}).click();
    assert.equal(await p.locator(".localCard").count(),2);
    await p.click(".railSearch button");
    await p.getByLabel("Played",{exact:true}).check();
    await p.click("#railFilters .primary");
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    assert.equal(await p.locator(".localCard").count(),1);
    await p.click(".railGroup");
    assert.equal(await p.locator(".rail [data-game-key]:visible").count(),0);
    await p.getByLabel("Sidebar filters").click();
    await p.getByLabel("Group by status").uncheck();
    await p.click("#railFilters .primary");
    assert.equal(await p.locator(".railGroup").count(),0);
    assert.equal(await p.locator(".libraryStatusGroup").count(),0);
    assert.deepEqual(await p.locator(".rail [data-game-key]").evaluateAll(nodes=>nodes.map(node=>node.dataset.gameKey)),["a"]);
    await p.evaluate(()=>{saveLocal("a","fav",true);nav()});
    await p.getByLabel("Collections",{exact:true}).selectOption("Favorites");
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    await p.getByLabel("Sidebar filters").click();
    await p.getByRole("button",{name:"Reset filters",exact:true}).click();
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    await p.getByLabel("Collections",{exact:true}).selectOption("All games");
    assert.equal(await p.locator(".rail [data-game-key]").count(),2);
    await p.evaluate(()=>{
      prefs.railCollections=[{name:"Favorites only",rules:{favorite:["Favorites"]}}];
      nav();
    });
    await p.getByLabel("Dynamic collection").selectOption("Favorites only");
    assert.equal(await p.locator(".rail [data-game-key]").count(),1);
    await p.getByLabel("Sidebar filters").click();
    await p.getByLabel("Show saved collections").uncheck();
    await p.click("#railFilters .primary");
    assert.equal(await p.getByLabel("Dynamic collection").count(),0);
    assert.equal(await p.locator(".rail [data-game-key]").count(),2);
    await p.evaluate(()=>{
      go("Library");
      const now=Date.now();
      const daysAgo=days=>Math.floor((now-days*86400000)/1000);
      saveLocal("short","status","Playing");
      launcherMessage({installedGames:[
        {key:"recent",id:3,name:"Cyberpunk 2077",platform:"GOG",steamLast:daysAgo(13),steamMinutes:120},
        {key:"short",id:8,name:"Short session",platform:"Steam",steamId:"9994",steamLast:daysAgo(1),steamMinutes:119},
        {key:"paused",id:4,name:"Paused game",platform:"Steam",steamId:"9991",steamLast:daysAgo(14)},
        {key:"restart",id:5,name:"Restart game",platform:"Steam",steamId:"9992",steamLast:daysAgo(30)},
        {key:"sixty",id:6,name:"Long inactive",platform:"Steam",steamId:"9993",steamLast:daysAgo(60)},
        {key:"unknown",id:7,name:"<em>Unknown</em>",platform:"Manual"},
      ]});
    });
    const libraryTab=name=>p.locator("#page .tabs").getByRole("button",{name,exact:true});
    assert.deepEqual(await p.locator("#continueShelf [data-game-key]").evaluateAll(nodes=>[...new Set(nodes.map(node=>node.dataset.gameKey))]),
      ["recent","paused","restart","sixty"]);
    await libraryTab("Playing").click();
    assert.deepEqual(await p.locator(".localCard b").allTextContents(),["Cyberpunk 2077"]);
    await libraryTab("All games").click();
    await p.locator('.localCard[data-game-key="recent"]').scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>document.querySelector('.localCard[data-game-key="recent"] img')?.naturalWidth>0);
    await p.locator('.localCard[data-game-key="paused"] .localPoster').scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>!document.querySelector('.localCard[data-game-key="paused"] img'));
    assert.equal(await p.locator('.localCard[data-game-key="unknown"] em').count(),0);
    await libraryTab("Paused").click();
    assert.deepEqual(await p.locator(".localCard b").allTextContents(),["Paused game"]);
    await libraryTab("On hold").click();
    assert.equal(await p.locator(".localCard").count(),2);
    await p.getByRole("button",{name:"Settings",exact:true}).click();
    await p.locator(".settingsTabs").getByRole("button",{name:"Library"}).click();
    await p.getByLabel("Move inactive games to On hold").selectOption("60");
    await p.keyboard.press("Escape");
    assert.deepEqual(await p.locator(".localCard b").allTextContents(),["Long inactive"]);
    await p.locator(".localCard").click();
    await p.getByLabel("Game status").selectOption("Completed");
    await p.evaluate(()=>launcherMessage({launchedGame:"sixty"}));
    assert.equal(await p.getByLabel("Game status").inputValue(),"Completed");
    await p.getByLabel("Game status").selectOption("");
    assert.equal(await p.getByLabel("Game status").locator("option:checked").textContent(),"Automatic (Playing)");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".localCard").count(),0);
    assert.deepEqual(await p.evaluate(()=>realGames().filter(game=>game.status==="Paused").map(game=>game.key)),["paused","restart"]);
    assert.equal(await p.evaluate(()=>realGames().find(game=>game.key==="unknown").status),"Backlog");
    await p.evaluate(()=>{
      catalogRequest=async url=>{
        if(url.pathname.includes("GetMostPlayedGames"))return {response:{ranks:[{appid:570,rank:1},{appid:9999,rank:2}]}};
        if(url.searchParams.get("filter")==="popularnew")return {
          total_count:1,results_html:'<a class="search_result_row" href="https://store.steampowered.com/app/1234/" data-ds-appid="1234"><span class="title">New game</span></a>'
        };
        const id=url.searchParams.get("appids");
        return {[id]:{data:{type:"game",name:id==="570"?"Dota 2":"<em>Missing</em>",header_image:"https://cdn.steamstatic.com/missing.jpg"}}};
      };
    });
    await p.evaluate(()=>{prefs.libraryRotation=true;startLibraryHome();pageScroll().scrollTop=0});
    const nextBlock=p.locator("#page .bar").filter({has:p.locator("h1")});
    await p.waitForFunction(()=>document.getAnimations().length===0);
    const continuePosition=(await nextBlock.boundingBox()).y;
    const nextShelf=p.getByRole("button",{name:"Popular on Steam",exact:true});
    await nextShelf.click();
    const popular=p.locator(".mostPlayed .popularGame");
    await p.waitForFunction(()=>document.querySelector(".steamHighlights .sideGame")?.style.backgroundImage.includes("url("));
    assert.equal(await popular.count(),3);
    assert.equal(await popular.last().locator("strong").textContent(),"<em>Missing</em>");
    assert.equal(await popular.locator("em").count(),0);
    await p.locator(".steamHighlights .hero").getByText("New game").waitFor();
    assert.equal((await nextBlock.boundingBox()).y,continuePosition);
    await p.mouse.move(1155,10);
    await p.clock.runFor(5000);
    const fill=p.locator(".shelfTab.active .libraryProgress");
    const progress=await fill.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
    assert(progress>0.45 && progress<0.65,"Unexpected rotation progress "+progress);
    await p.clock.runFor(5250);
    assert(await p.locator("#continueShelf").isVisible());
    await p.setViewportSize({width:390,height:800});
    const narrowPosition=(await nextBlock.boundingBox()).y;
    await nextShelf.click();
    assert.equal((await nextBlock.boundingBox()).y,narrowPosition);
    await p.getByRole("button",{name:"Pause rotation"}).click();
    await p.clock.fastForward(10001);
    assert(await p.locator("#popularShelf").isVisible());
    await p.setViewportSize({width:1160,height:800});
    await p.click("#toggle");
    assert(await p.locator("aside").isHidden());
    assert(await p.getByRole("img",{name:"Nexus",exact:true}).isVisible());
    await p.click("#toggle");
    const metadata=await p.evaluate(async()=>{
      const now=Math.floor(Date.now()/1000);
      launcherMessage({platforms:["Steam","Epic","GOG"],steamIdentity:"test",canSync:false});
      launcherMessage({steamOwned:[{appid:701,name:"The Same Game",playtime_forever:300,rtime_last_played:now}],identity:"test"});
      launcherMessage({installedGames:[{key:"gog:901",id:9,name:"The Same Game™",platform:"GOG"},
        {key:"epic:game",id:10,name:"Cross-Store Test",platform:"Epic"},
        {key:"epic:ambiguous",id:11,name:"Two Matches",platform:"Epic"},
        {key:"epic:dlc",id:12,name:"A Tagged Add-on",platform:"Epic"}]});
      const requests=[];
      catalogRequest=async url=>{
        requests.push(url.pathname);
        const app=url.pathname.match(/^\/app\/(\d+)\/$/);
        if(app)return '<div class="popular_tags" data-appid="'+app[1]+'"><a class="app_tag">Precision Platformer</a></div>'+
            '<div class="popular_tags" data-appid="999"><a class="app_tag">Wrong Listing</a></div>';
        if(url.pathname==="/api/appdetails"){
          const id=url.searchParams.get("appids");
          return {[id]:{data:{type:id==="705"?"dlc":"game",name:{"701":"The Same Game","702":"Cross-Store Test","705":"A Tagged Add-on"}[id],
            short_description:"Official game information",
            header_image:"https://cdn.akamai.steamstatic.com/header-art.jpg",
            screenshots:[{path_full:"https://cdn.akamai.steamstatic.com/in-game-screenshot.jpg"}],
            genres:[{description:"Action"}],categories:[{description:"Online Co-op"}]}}};
        }
        const title=url.searchParams.get("term");
        const rows={
          "The Same Game":[["701","The Same Game"],["999","The Same Game Deluxe"]],
          "Cross-Store Test":[["702","Cross-Store Test"]],
          "Two Matches":[["703","Two Matches"],["704","Two Matches"]],
          "A Tagged Add-on":[["705","A Tagged Add-on"]]
        }[title]||[];
        return {total_count:rows.length,results_html:rows.map(([id,name])=>
          '<a class="search_result_row" href="https://store.steampowered.com/app/'+id+'/" data-ds-tagids="[12345]"><span class="title">'+name+'</span></a>').join("")};
      };
      await loadRailFacts(realGames());
      const saved=localStorage.nexusRailFacts;
      const rows=realGames();
      return {mapped:rows.map(g=>[g.key,g.metadataSteamId??null,g.status]),
        filtered:rows.filter(g=>railMatches(g,{tag:"Precision Platformer",players:["Co-op"]},"")).map(g=>g.key),
        gogMinutes:rows.find(g=>g.platform==="GOG").minutes ?? null,
        tagRequests:requests.filter(path=>path.startsWith("/app/")).sort(),
        saved:Array.isArray(JSON.parse(saved)) && saved.includes('"steamAppId":"702"')};
    });
    assert.deepEqual(metadata,{mapped:[["gog:901","701","Playing"],["epic:game","702","Backlog"],
      ["epic:ambiguous",null,"Backlog"],["epic:dlc",null,"Backlog"],["steam:701","701","Playing"]],
      filtered:["gog:901","epic:game"],gogMinutes:300,tagRequests:["/app/701/","/app/702/"],saved:true});
    const linkedPages=await p.evaluate(async()=>{
      const commands=[];
      window.launcher=(op,args)=>commands.push({op,args});
      const copies=realGames().filter(game=>["gog:901","epic:game"].includes(game.key));
      const pages=[];
      for(const game of copies){
        await localDetails(game);
        $("#localLaunch").click();
        pages.push({platform:game.platform,appId:libraryProduct(game).id,
          steamNews:$(".newsBanner a")?.href || $(".newsBanner").href,
          score:!!$("#realScore"),playtime:$(".steamTime").textContent});
      }
      return {pages,launched:commands.filter(command=>command.op==="launch").map(command=>command.args.id)};
    });
    assert.deepEqual(linkedPages,{pages:[
      {platform:"GOG",appId:"701",steamNews:"https://store.steampowered.com/news/app/701",score:true,playtime:"5h 0m"},
      {platform:"Epic",appId:"702",steamNews:"https://store.steampowered.com/news/app/702",score:true,playtime:"Unavailable"}],
      launched:[9,10]});
    const recorded=await p.evaluate(()=>{
      saveLocal("epic:game","lastRecorded",Date.now()-60*dayMs);
      const titles=realGames();
      const gog=titles.find(g=>g.platform==="GOG");
      const epic=titles.find(g=>g.key==="epic:game");
      localDetails(gog,"Properties");
      const gogAccent=getComputedStyle(document.body).getPropertyValue("--accent");
      localDetails(epic,"Properties");
      const staticAccent=gogAccent===getComputedStyle(document.body).getPropertyValue("--accent");
      prefs.adaptive=true;
      nav();
      const epicAccent=getComputedStyle(document.body).getPropertyValue("--accent");
      localDetails(gog,"Properties");
      const distinctAccent=epicAccent!==getComputedStyle(document.body).getPropertyValue("--accent");
      prefs.adaptive=false;
      return {status:epic.status,staticAccent,distinctAccent};
    });
    assert.deepEqual(recorded,{status:"On hold",staticAccent:true,distinctAccent:true});
    await p.evaluate(()=>localDetails(realGames().find(g=>g.key==="epic:game")));
    await p.getByText("Official game information",{exact:true}).waitFor();
    await p.waitForFunction(url=>document.querySelector(".gameHeader img")?.src===url,hero);
    assert.equal(await p.locator("#wall").getAttribute("src"),null);
    await p.locator(".game .tabs").getByRole("button",{name:"Properties",exact:true}).click();
    assert.equal(await p.locator(".gameHeader img").getAttribute("src"),hero);
    await p.evaluate(()=>{prefs.backdrop=false;nav()});
    assert.equal(await p.locator("#wall").getAttribute("src"),null);
    await p.evaluate(()=>{prefs.backdrop=true;nav()});
    assert.equal(await p.locator("#wall").getAttribute("src"),null);
    await p.evaluate(()=>{window.opened=[];window.open=url=>opened.push(url);go("Library")});
    await p.getByRole("searchbox",{name:"Search games"}).fill("unmatched title & xyz");
    await p.getByRole("button",{name:"Search GOG ↗"}).click();
    assert.deepEqual(await p.evaluate(()=>opened),["https://www.gog.com/en/games?query=unmatched%20title%20%26%20xyz"]);
    await p.getByRole("button",{name:"Search Steam ↗"}).press("Enter");
    assert.deepEqual(await p.evaluate(()=>[area,opened.length]),["Store",1]);
    assert.deepEqual(errors,[]);
    console.log("Independent library controls passed");
  }finally{await browser.close()}
})();
