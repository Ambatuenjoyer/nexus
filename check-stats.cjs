// Checks the My stats page against a simulated Windows host and Nexus server.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");

const origin="https://launcher.nexus.example/";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".jpg":"image/jpeg"};
const steamId="76561198000000001";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const errors=[];
    const open=async()=>{
      const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
      page.setDefaultTimeout(8000);
      page.on("pageerror",error=>errors.push(error.message));
      return page;
    };
    const page=await open();
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      const file=path.join("ui",decodeURIComponent(url.pathname));
      return url.href.startsWith(origin) && fs.existsSync(file)?
        route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||"application/octet-stream"}):route.abort();
    });
    await page.addInitScript(steamId=>{
      const listeners=[];
      window.fakeServer={old:true,puts:[],profile:null};
      window.fakeHost={say:data=>listeners.forEach(listener=>listener({data}))};
      window.chrome={...window.chrome,webview:{
        addEventListener:(type,listener)=>listeners.push(listener),
        postMessage:m=>{
          if(m.op==="scan")setTimeout(()=>fakeHost.say({platforms:["Steam"],steamIdentity:steamId,canSync:false,
            installedGames:[{id:7,key:"steam:123",steamId:"123",name:"Local Game",platform:"Steam"}]}));
          if(m.op!=="nexusApi")return;
          const path=new URL(m.url).pathname, body=m.payload && JSON.parse(m.payload);
          let status=200, reply={ok:true};
          if(path==="/v1/library")reply={games:{},collections:{}};
          if(path.endsWith("/activity"))reply={sessions:0};
          if(path==="/v1/profile"){
            if(m.method==="PUT"){
              fakeServer.puts.push(body);
              if(body.steamId)Object.assign(fakeServer.profile.tracking,{steamId:body.steamId,enabled:true});
              if("tracking" in body)fakeServer.profile.tracking.enabled=body.tracking;
              if(body.timezone)fakeServer.profile.timezone=body.timezone;
              if(body.dismiss)fakeServer.profile.playNext=fakeServer.profile.playNext.filter(game=>game.id!==body.dismiss);
            }
            if(fakeServer.old)status=404;
            else reply=fakeServer.profile;
          }
          setTimeout(()=>fakeHost.say({nexusReply:m.pid,status,body:JSON.stringify(reply)}));
        }
      }};
      addEventListener("load",()=>fakeHost.say({frame:true,launcher:true,backendRequired:true,maximized:false,deviceName:"PC"}));
    },steamId);
    await page.goto(origin+"browser.html");
    await page.getByText("Local Game").first().waitFor();
    const tab=name=>page.locator("header nav").getByRole("button",{name,exact:true});
    await tab("My stats").click();
    await page.getByRole("heading",{name:"Sign in to see your stats"}).waitFor();

    // A server without the update keeps syncing, and the page says what to do.
    await page.evaluate(()=>connectAccount("https://nexus.test",{token:"t",username:"player"}));
    await page.getByRole("heading",{name:"Your server needs an update"}).waitFor();
    await page.waitForFunction(()=>nexusAccount.status==="Up to date");

    // An empty profile from an updated server: tracking starts by itself with the connected Steam account.
    await page.evaluate(()=>{
      const p=sampleStatsProfile();
      delete p.sample;
      Object.assign(p,{timezone:"UTC",since:null,days:Array(30).fill(0),taste:{lifetime:[],month:[]},playNext:[],streak:{current:0,best:0},
        habits:{hours:Array(24).fill(0),weekdays:Array(7).fill(0),typicalSession:null,longestSession:null},
        games:{most:[],month:[],close:[],dropped:[],unplayed:0},achievements:{unlocked:0,year:0,recent:[]}});
      p.person={username:"player",steam:null};
      p.year={year:2026,months:Array(12).fill(0),days:0,games:0,top:[],bestDay:null};
      p.tracking={steamId:null,enabled:false,keyReady:false,lastCheck:null,error:null,games:0,factsReady:0};
      Object.keys(p.totals).forEach(key=>p.totals[key]=0);
      fakeServer.profile=p;
      fakeServer.old=false;
    });
    await page.getByRole("button",{name:"Try again"}).click();
    await page.getByText("Your server has no Steam Web API key yet").waitFor();
    const first=await page.evaluate(()=>fakeServer.puts);
    assert.equal(first.length,1);
    assert.equal(first[0].steamId,steamId);
    assert.equal(await page.getByRole("heading",{level:1}).textContent(),"player");

    // Everything from the server is drawn as text.
    await page.evaluate(()=>{
      const p=sampleStatsProfile(), saved=fakeServer.profile;
      delete p.sample;
      p.timezone=saved.timezone;
      p.tracking=saved.tracking;
      p.tracking.keyReady=true;
      p.person.steam.name="<img src=x onerror=window.hacked=1>";
      p.playNext=[{id:"steam:123",name:"<b>Next</b>",reason:"You play a lot of <i>RPG</i>",seconds:0},{id:"steam:9",name:"Other",reason:"Fits",seconds:0}];
      fakeServer.profile=p;
      return loadStatsProfile();
    });
    assert.match(await page.getByRole("heading",{level:1}).textContent(),/^<img src=x/);
    assert.equal(await page.locator(".meNextGame strong").first().textContent(),"<b>Next</b>");
    assert.equal(await page.evaluate(()=>window.hacked),undefined);
    await page.getByRole("button",{name:"Don't suggest Other"}).press("Enter");
    await page.waitForFunction(()=>document.querySelectorAll(".meNextGame").length===1);
    assert.deepEqual(await page.evaluate(()=>fakeServer.puts.at(-1)),{dismiss:"steam:9"});
    for(const width of [1280,900,390]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && $("#page").scrollWidth<=$("#page").clientWidth),"overflow at "+width);
    }
    await page.setViewportSize({width:1280,height:800});

    // Stopping sticks: later refreshes don't start tracking again.
    await page.getByRole("button",{name:"Stop Steam tracking"}).click();
    await page.getByText("Steam tracking is stopped.").waitFor();
    await page.evaluate(()=>loadStatsProfile());
    assert.deepEqual(await page.evaluate(()=>fakeServer.puts.at(-1)),{tracking:false});

    // The last copy stays readable without the server, and a suggested game opens its page.
    await page.evaluate(()=>{nexusAccount=null;statsProfile=null;statsPage()});
    await page.getByText(/^Offline\. This is the copy from/).waitFor();
    assert(await page.getByRole("button",{name:"Start Steam tracking"}).isDisabled());
    await page.locator(".meNextGame").first().click();
    assert.equal(await page.locator(".game .title h1").textContent(),"Local Game");

    // The preview has no server, so it shows labelled samples.
    const preview=await open();
    await preview.goto(pathToFileURL("ui/browser.html").href);
    await preview.locator("header nav").getByRole("button",{name:"My stats"}).click();
    assert(await preview.getByText("Sample data",{exact:true}).first().isVisible());
    if(process.env.PICTURES){
      await preview.setViewportSize({width:1440,height:900});
      await preview.screenshot({path:process.env.PICTURES+"/top.png"});
      await preview.evaluate(()=>{$("#page").style.cssText="height:auto;max-height:none;overflow:visible"});
      await preview.setViewportSize({width:1440,height:2400});
      await preview.screenshot({path:process.env.PICTURES+"/full.png"});
      await preview.setViewportSize({width:390,height:1600});
      await preview.screenshot({path:process.env.PICTURES+"/narrow.png"});
    }
    assert.deepEqual(errors,[]);
    console.log("My stats passed");
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
