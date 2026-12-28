// Opens the launcher page against a simulated Windows host while the Nexus server is down, then brings it back.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const origin="https://launcher.nexus.example/";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".jpg":"image/jpeg",".png":"image/png"};
const endpoint="http://127.0.0.1:18086";
const scope="nexusAccount:"+JSON.stringify([endpoint,"fixture"])+":";
const day=86400000;

async function open(browser,{storage={},session=null,server="down"}={}){
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  page.errors=[];
  page.on("pageerror",error=>page.errors.push(error.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    const file=path.join("ui",decodeURIComponent(url.pathname));
    if(url.href.startsWith(origin) && fs.existsSync(file))
      return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||"application/octet-stream"});
    return route.abort();
  });
  await page.addInitScript(({storage,session,server})=>{
    if(!sessionStorage.seeded){
      sessionStorage.seeded="1";
      for(const [key,value] of Object.entries(storage))localStorage.setItem(key,JSON.stringify(value));
    }
    const listeners=[];
    const host=window.fakeHost={ops:[],api:[],session:sessionStorage.signedOut?null:session,server,library:{games:{"steam:123":{note:"Saved note"}},collections:{}},
      say:data=>listeners.forEach(listener=>listener({data}))};
    const api=m=>{
      const at=new URL(m.url).pathname, body=m.payload&&JSON.parse(m.payload);
      host.api.push({path:at,method:m.method,body});
      if(host.server==="down")return {status:0,body:null};
      if(host.server==="expired")return {status:401,body:null};
      if(at==="/v1/library" && m.method==="PATCH")
        for(const [key,value] of Object.entries(body.games))host.library.games[key]={...host.library.games[key],...value};
      return {status:200,body:JSON.stringify(at==="/v1/library"?host.library:at.endsWith("/activity")?{sessions:body.sessions.length}:{ok:true})};
    };
    const webview={
      addEventListener:(type,listener)=>listeners.push(listener),
      postMessage:m=>{
        host.ops.push(m.op);
        if(m.op==="launch")host.launched=m.id;
        setTimeout(()=>{
          if(m.op==="nexusApi")host.say({nexusReply:m.pid,...api(m)});
          if(m.op==="nexusSession"){
            if(m.payload)host.session=m.payload==="{}"?null:JSON.parse(m.payload);
            if(m.payload==="{}")sessionStorage.signedOut="1";
            host.say({nexusReply:m.pid,status:200,body:JSON.stringify(host.session)});
          }
          if(m.op==="scan")host.say({platforms:["Steam"],installedGames:[{id:7,key:"steam:123",name:"Offline Game",platform:"Steam"}]});
        });
      }
    };
    window.chrome={...window.chrome,webview};
    addEventListener("load",()=>host.say({frame:true,launcher:true,backendRequired:true,maximized:false,deviceName:"PC"}));
  },{storage,session,server});
  await page.goto(origin+"browser.html");
  return page;
}

const values=Array.from({length:8},()=>({n:0,sum:0,peak:0}));
const now=Date.now();
const recordings=Array.from({length:40},(_,i)=>({id:"steam:123",name:"Offline Game",start:now-(40+i)*day,elapsed:60,done:true,points:[],values}));
const account={
  nexusHybrid:{nexusMigrationOwner:JSON.stringify([endpoint,"fixture"]),nexusUsername:"fixture",activityBackupEndpoint:endpoint},
  [scope+"games"]:{"steam:123":{note:"Saved note"}},
  [scope+"mirror"]:{games:{"steam:123":{note:"Saved note"}},collections:{}},
  [scope+"device"]:"254ca210-5087-47a2-abcf-930273f2519f",
  [scope+"activity"]:recordings,
  // Recordings 0 to 34 finished after this backup.
  [scope+"lastBackup"]:now-74.5*day,
};
const session={endpoint,username:"fixture",token:"fixture-token"};

const checks={
  async "server offline"(browser){
    const page=await open(browser,{storage:account,session});
    await page.getByText("Offline Game").first().waitFor();
    assert(!await page.evaluate(()=>document.body.classList.contains("nexusLocked") || modal.open));
    const ops=await page.evaluate(()=>fakeHost.ops);
    assert(ops.indexOf("nexusReady")>=0 && ops.indexOf("nexusReady")<ops.indexOf("scan") && ops.includes("autoRecord"));
    await page.waitForFunction(()=>nexusOffline.startsWith("Server offline"));
    assert(await page.evaluate(()=>fakeHost.ops.includes("nexusTunnel")));
    assert.equal(await page.evaluate(()=>localPrefs["steam:123"].note),"Saved note");
    // Launch from the game page.
    await page.evaluate(()=>localDetails(realGames().find(game=>game.key==="steam:123")));
    await page.getByRole("button",{name:/^Play/}).first().click();
    await page.waitForFunction(()=>fakeHost.launched===7);
    // Edits and recordings made offline survive a restart, including old ones the server has not confirmed.
    await page.evaluate(()=>{
      saveLocal("steam:123","note","Offline note");
      meterEvent({record:7,recordKey:"steam:123",recordName:"Offline Game"});
      meterEvent({finished:90});
    });
    const kept=await page.evaluate(()=>historyPC.length);
    assert.equal(kept,36);
    await page.reload();
    await page.getByText("Offline Game").first().waitFor();
    assert.deepEqual(await page.evaluate(()=>[localPrefs["steam:123"].note,historyPC.length]),["Offline note",36]);
    // Bring the server back.
    await page.evaluate(()=>{fakeHost.session={endpoint:"http://127.0.0.1:18086",username:"fixture",token:"fixture-token"};fakeHost.server="up";resumeNexusSession()});
    await page.waitForFunction(()=>nexusAccount?.status==="Up to date");
    const sent=await page.evaluate(()=>({note:fakeHost.library.games["steam:123"].note,
      sessions:fakeHost.api.find(call=>call.path.endsWith("/activity"))?.body.sessions.length}));
    assert.deepEqual(sent,{note:"Offline note",sessions:36});
    assert.deepEqual(page.errors,[]);
  },
  async "expired session"(browser){
    const page=await open(browser,{storage:account,session,server:"expired"});
    await page.getByText("Offline Game").first().waitFor();
    await page.waitForFunction(()=>nexusOffline.startsWith("Your session expired"));
    assert.equal(await page.evaluate(()=>fakeHost.session),null);
    assert(!await page.evaluate(()=>modal.open));
    await page.evaluate(()=>connections());
    assert.match(await page.locator("#nexusConnectionStatus").innerText(),/expired/);
    await page.getByRole("button",{name:"Sign in to Nexus"}).press("Enter");
    await page.locator("#nexusLogin").waitFor();
    await page.keyboard.press("Escape");
    assert(!await page.evaluate(()=>modal.open));
    assert.deepEqual(page.errors,[]);
  },
  async "signing out from the profile menu"(browser){
    const page=await open(browser,{storage:account,session,server:"up"});
    await page.waitForFunction(()=>nexusAccount?.status==="Up to date");
    const avatar=page.getByRole("button",{name:"Profile",exact:true}), menu=page.locator("#profileMenu");
    assert.equal(await avatar.innerText(),"F");
    await avatar.click();
    assert.match(await menu.innerText(),/fixture\s+Up to date/);
    await menu.getByRole("button",{name:"Settings"}).click();
    for(const name of ["Library","Accounts","Server","Updates","Appearance"]){
      await page.locator(".settingsTabs").getByRole("button",{name}).click();
      assert(await page.locator(".settingsPane").getByRole("heading",{name,exact:true}).isVisible());
    }
    await page.getByLabel("Theme").selectOption("Dark");
    assert(await page.getByLabel("Floating particles").isVisible());
    await page.getByLabel("Theme").selectOption("Luma");
    assert.equal(await page.getByLabel("Floating particles").count(),0);
    await page.keyboard.press("Escape");
    await avatar.click();
    await menu.getByRole("button",{name:"Sign out"}).click();
    await page.waitForFunction(()=>fakeHost.session===null);
    assert(!await page.evaluate(()=>nexusAccount || nexusRemembered || modal.open));
    const calls=await page.evaluate(()=>{saveLocal("steam:123","note","After sign-out");return fakeHost.api.length});
    await page.waitForTimeout(2200);
    assert.equal(await page.evaluate(()=>fakeHost.api.length),calls);
    await page.reload();
    await page.getByText("Offline Game").first().waitFor();
    assert.equal(await page.evaluate(()=>localPrefs["steam:123"].note),"After sign-out");
    await avatar.click();
    assert.equal(await menu.getByRole("button",{name:"Sign out"}).count(),0);
    await menu.getByRole("button",{name:"Sign in to Nexus"}).click();
    await page.locator("#nexusLogin").waitFor();
    assert.deepEqual(page.errors,[]);
  },
  async "signing out while the server is away"(browser){
    const page=await open(browser,{storage:account,session});
    await page.waitForFunction(()=>nexusOffline.startsWith("Server offline"));
    await page.evaluate(()=>{profile();fakeHost.server="up"});
    await page.getByRole("button",{name:"Sign out"}).click();
    await page.waitForTimeout(3500);
    assert.deepEqual(await page.evaluate(()=>[fakeHost.session,nexusAccount]),[null,null]);
    assert.deepEqual(page.errors,[]);
  },
  async "session expiring while signed in"(browser){
    const page=await open(browser,{storage:account,session,server:"up"});
    await page.waitForFunction(()=>nexusAccount?.status==="Up to date");
    await page.evaluate(()=>{fakeHost.server="expired";syncNexus()});
    await page.waitForFunction(()=>!nexusAccount);
    assert(await page.getByText("Offline Game").first().isVisible());
    assert.equal(await page.evaluate(()=>localPrefs["steam:123"].note),"Saved note");
    assert.deepEqual(page.errors,[]);
  },
  async "no account"(browser){
    const page=await open(browser,{storage:{nexusRealGames:{"steam:123":{note:"Local note"}}}});
    await page.getByText("Offline Game").first().waitFor();
    assert.equal(await page.evaluate(()=>accountScope),undefined);
    assert.equal(await page.evaluate(()=>localPrefs["steam:123"].note),"Local note");
    assert(!await page.evaluate(()=>fakeHost.ops.includes("nexusApi")));
    assert.deepEqual(page.errors,[]);
  },
};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const contexts=await Promise.allSettled(Object.entries(checks).map(async([name,check])=>{
      const context=await browser.newContext();
      try{await check(context)}catch(error){throw new Error(name+": "+error.stack)}
    }));
    const failed=contexts.filter(result=>result.status==="rejected");
    for(const result of failed)console.error(result.reason.message);
    assert.equal(failed.length,0);
    console.log("Offline library, launching, recording and later sync passed");
  }finally{await browser.close()}
})().catch(error=>{console.error(error.message);process.exit(1)});
