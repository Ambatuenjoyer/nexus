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
    await p.goto(pathToFileURL(process.argv[2]||"ui/browser.html").href);
    const statuses=()=>p.evaluate(()=>Object.fromEntries(realGames().map(game=>[game.name,game.status])));
    await p.evaluate(()=>{
      window.commands=[];
      const awards={1:[41,46],2:[3,40],9:[40,40]};
      catalogRequest=async url=>{
        const id=url.searchParams.get("appids");
        const features={4:["Multi-player","Online PvP"],5:["Multi-player","Online Co-op"]}[id]||["Single-player"];
        return {[id]:{data:{name:"Example",categories:features.map(description=>({description}))}}};
      };
      startLauncher((op,args)=>{
        commands.push({op,id:args?.id});
        if(op!=="steamStats")return;
        const [done,total]=awards[args.id]||[0,0];
        setTimeout(()=>launcherMessage({steamStats:args.id,identity:"76561198000000001",stats:[],
          achievements:Array.from({length:total},(_,i)=>({apiname:"a"+i,achieved:i<done?1:0}))}));
      });
      prefs.restartDays=60;
      changeLibrary(false);
      saveLocal("steam:8","status","On hold");
      const game=(appid,name,hours,days)=>({appid,name,playtime_forever:hours*60,rtime_last_played:Math.floor((Date.now()-days*dayMs)/1000)});
      launcherMessage({platforms:["Steam"],steamIdentity:"76561198000000001",canSync:true});
      launcherMessage({identity:"76561198000000001",steamOwned:[
        game(1,"Finished",50,100),game(2,"Waiting",20,100),game(3,"Barely tried",1,900),game(4,"Arena",300,900),game(5,"Duo story",12,900),
        game(6,"Given up",5,900),game(7,"Resting",20,20),game(8,"Chosen",5,900),game(9,"Old",80,0),
      ].map(g=>g.name==="Old"?{...g,rtime_last_played:86400}:g)});
    });
    // Before anything is looked up, playtime and dates already sort most games.
    assert.deepEqual(await statuses(),{Finished:"On hold",Waiting:"On hold","Barely tried":"Backlog",Arena:"Archived","Duo story":"Archived",
      "Given up":"Dropped",Resting:"Paused",Chosen:"On hold",Old:"Archived"});
    const reason=async name=>p.evaluate(name=>{
      localDetails(realGames().find(game=>game.name===name));
      return document.querySelector(".sortReason")?.textContent??null;
    },name);
    assert.equal(await reason("Old"),"Sorted into Archived: 80h 0m played, last played before Steam kept dates");
    // The page asked for the achievements, and shows the new category once they are there.
    await p.clock.runFor(10);
    assert.equal(await p.locator(".sortReason").textContent(),"Sorted into Completed: 40 of 40 achievements");
    assert.equal(await p.getByLabel("Game status").locator("option:checked").textContent(),"Automatic (Completed)");
    await p.evaluate(()=>{go("Library");commands.length=0});
    // One lookup every three seconds.
    await p.clock.runFor(3100);
    assert.equal((await p.evaluate(()=>commands.filter(command=>command.op==="steamStats").length)),1);
    for(let i=0;i<12;i++)await p.clock.runFor(3100);
    assert.deepEqual((await p.evaluate(()=>commands.filter(command=>command.op==="steamStats").map(command=>command.id))).sort(),[1,2,3,4,5,6]);
    const sorted={Finished:"Completed",Waiting:"On hold","Barely tried":"Backlog",Arena:"Endless","Duo story":"Archived",
      "Given up":"Dropped",Resting:"Paused",Chosen:"On hold",Old:"Completed"};
    assert.deepEqual(await statuses(),sorted);
    assert.deepEqual(await p.locator("#page .tabs button",{hasText:"On hold"}).locator("small").getAttribute("data-count"),"2");
    await p.locator("#page .tabs").getByRole("button",{name:"More"}).click();
    assert.equal(await p.getByRole("button",{name:"Dropped",exact:true}).locator("small").getAttribute("data-count"),"1");
    await p.keyboard.press("Escape");
    assert.equal(await reason("Finished"),"Sorted into Completed: 41 of 46 achievements");
    assert.equal(await reason("Given up"),"Sorted into Dropped: 5h 0m played, not played for over 2 years");
    assert.equal(await reason("Waiting"),"On hold: 20h 0m played, not played for 100 days");
    assert.equal(await reason("Resting"),null);
    assert.equal(await reason("Chosen"),null);
    // Choosing Automatic sorts the game, choosing a status keeps it.
    await p.getByLabel("Game status").selectOption("");
    assert.match(await p.locator(".sortReason").textContent(),/^Sorted into Dropped/);
    await p.getByLabel("Game status").selectOption("On hold");
    assert.equal(await p.locator(".sortReason").count(),0);
    // Nothing the sorting decides is saved, so nothing of it can reach the server.
    assert.deepEqual(await p.evaluate(()=>Object.entries(localSyncLibrary().games).filter(([,game])=>game.status).map(([key,game])=>[key,game.status])),[["steam:8","On hold"]]);
    // A lookup that comes back empty keeps the known achievements.
    await p.evaluate(()=>launcherMessage({steamStats:1,identity:"76561198000000001",stats:[],achievements:[],statsError:"Steam player progress is unavailable."}));
    assert.deepEqual(await statuses(),sorted);
    // Switching it off brings the earlier rule back.
    await p.evaluate(()=>{go("Library");settings("Library")});
    await p.getByLabel("Sort On hold games into categories").uncheck();
    assert.deepEqual([...new Set(Object.entries(await statuses()).filter(([name])=>name!=="Resting").map(([,status])=>status))],["On hold"]);
    await p.getByLabel("Sort On hold games into categories").check();
    assert.deepEqual(await statuses(),sorted);
    assert.deepEqual(errors,[]);
    console.log("Automatic sorting of On hold games passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
