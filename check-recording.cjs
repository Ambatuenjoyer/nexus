// Checks active play, per-session backup confirmation, full storage and restore in the launcher page with a mocked server.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");

const endpoint="https://backup.example";
const scope="nexusAccount:"+JSON.stringify([endpoint,"fixture"])+":";
const day=86400000;
const values=()=>Array.from({length:8},()=>({n:0,sum:0,peak:0}));
const recording=(start,more={})=>({id:"steam:123",name:"Fixture game",start,elapsed:600,done:true,points:[],values:values(),...more});

async function open(browser,{sessions=[],lastBackup,signedIn=true}={}){
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  page.errors=[];
  page.on("pageerror",error=>page.errors.push(error.message));
  page.uploads=[];
  page.restorable=[];
  page.beforeUpload=async()=>{};
  await page.route("https://**/*",async route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin!==endpoint)return route.abort();
    const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, PUT, PATCH",
      "access-control-allow-headers":"authorization, content-type"};
    if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
    let json={ok:true};
    if(url.pathname==="/v1/library")json={games:{},collections:{}};
    if(url.pathname==="/v1/devices")json={devices:[{id:"other-pc",name:"Other PC",activity:page.restorable.length}]};
    if(url.pathname.endsWith("/activity")){
      if(request.method()==="GET")json={sessions:page.restorable};
      else{
        const {sessions}=request.postDataJSON();
        page.uploads.push({sessions,bytes:request.postDataBuffer().length});
        const answer=await page.beforeUpload(sessions);
        if(answer)return route.fulfill({...answer,headers});
        json={sessions:sessions.length};
      }
    }
    await route.fulfill({json,headers});
  });
  // Chromium can drop storage when a file page reloads, so the page gets a real origin. No server runs.
  await page.route("http://localhost/**",route=>route.fulfill({path:path.join("ui",new URL(route.request().url()).pathname)}));
  await page.addInitScript(({scope,sessions,lastBackup,endpoint,signedIn})=>{
    if(sessionStorage.seeded)return;
    sessionStorage.seeded="1";
    if(!signedIn)return localStorage.setItem("nexusSessions",JSON.stringify(sessions));
    const store=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
    store("nexusHybrid",{nexusMigrationOwner:JSON.stringify([endpoint,"fixture"]),nexusUsername:"fixture",activityBackupEndpoint:endpoint});
    store(scope+"activity",sessions);
    if(lastBackup!==undefined)store(scope+"lastBackup",lastBackup);
  },{scope,sessions,lastBackup,endpoint,signedIn});
  await page.goto("http://localhost/browser.html");
  if(signedIn)await page.evaluate(()=>openSavedAccountData());
  return page;
}
const signIn=page=>page.evaluate(async endpoint=>{
  await connectAccount(endpoint,{token:"fixture-token",username:"fixture"});
  clearInterval(syncInterval);clearTimeout(syncTimer);
  await syncNexus();
  clearTimeout(syncTimer);
},endpoint);
const sync=page=>page.evaluate(async()=>{clearTimeout(syncTimer);await syncNexus();clearTimeout(syncTimer);return nexusAccount.status});
const unconfirmed=page=>page.evaluate(()=>historyPC.filter(s=>!sessionBackedUp(s)).length);

const checks={
  async "active play"(browser){
    const now=Date.now();
    const page=await open(browser,{sessions:[recording(now-3*day),recording(now-4*day,{elapsed:1200,active:300})]});
    await page.evaluate(()=>{
      go("Activity");
      meterEvent({record:1,recordKey:"steam:123",recordName:"Fixture game"});
      meterEvent({sample:[1,2,3,4,null,null,null,null],elapsed:5,active:4});
    });
    assert.match(await page.locator(".pcCaption").innerText(),/^Recording · 0m 5s open · 0m 4s active play/);
    await page.evaluate(()=>{currentPC.start-=2*86400000;meterEvent({finished:120,active:500})});
    // Active play is never longer than the session.
    assert.equal(await page.evaluate(()=>historyPC[0].active),120);
    assert.equal(await page.getByText("Server statistics").count(),0);
    assert(await page.evaluate(()=>!!($(".activityTimeline").compareDocumentPosition($("#pcBody")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const summary=page.locator("#activitySummary");
    const text=(await summary.innerText()).replace(/\s+/g," ");
    // Open: 2 + 10 + 20 minutes. Active: 2 + 5 minutes, unknown for the ten-minute session.
    const cell=label=>page.evaluate(label=>[...document.querySelectorAll("#activityFacts *,#activitySummary *")]
      .find(node=>!node.children.length && node.textContent.trim()===label)?.parentElement.textContent,label);
    assert.match(await cell("Time open"),/32m/);
    assert.match(await cell("Active play"),/7m/);
    assert.match(text,/Active play covers 2 of 3 sessions\. It is unknown for the rest\./);
    assert.match(text,/7m active play in 2 of 3 sessions/);
    await page.reload();
    await page.evaluate(()=>{openSavedAccountData();go("Activity")});
    assert.deepEqual(await page.evaluate(()=>historyPC.map(s=>s.active)),[120,undefined,300]);
    assert.deepEqual(page.errors,[]);
  },
  async "old sessions only"(browser){
    const page=await open(browser,{signedIn:false,sessions:[recording(Date.now()-day)]});
    await page.evaluate(()=>go("Activity"));
    assert.match(await page.locator("#activityFacts").innerText(),/Not recorded/);
    const text=(await page.locator("#activitySummary").innerText()).replace(/\s+/g," ");
    assert.match(text,/Active play not recorded/);
    assert.doesNotMatch(text,/0s active play/);
    assert.match(await page.locator(".pcCaption").innerText(),/10m 0s open · Active play not recorded/);
    assert.deepEqual(page.errors,[]);
  },
  async "session finishing during an upload"(browser){
    const page=await open(browser);
    await page.evaluate(()=>{
      meterEvent({record:1,recordKey:"steam:123",recordName:"Fixture game"});
      meterEvent({sample:[1,2,3,4,null,null,null,null],elapsed:5,active:5});
    });
    // The recording ends while its unfinished copy is on the way.
    page.beforeUpload=()=>page.evaluate(()=>{meterEvent({finished:9,active:8});clearTimeout(syncTimer)});
    await signIn(page);
    assert.deepEqual(page.uploads.map(u=>u.sessions.map(s=>[s.elapsed,s.active,s.done??false])),[[[5,5,false]]]);
    assert.equal(await unconfirmed(page),1);
    page.beforeUpload=async()=>{};
    await sync(page);
    assert.deepEqual(page.uploads[1].sessions.map(s=>[s.elapsed,s.active,s.done]),[[9,8,true]]);
    assert.equal(page.uploads[1].sessions[0].backedUp,undefined);
    assert.equal(await unconfirmed(page),0);
    await sync(page);
    assert.equal(page.uploads.length,2);
    // Confirmations survive a restart.
    await page.reload();
    await page.evaluate(()=>openSavedAccountData());
    assert.equal(await unconfirmed(page),0);
    assert.deepEqual(page.errors,[]);
  },
  async "failed upload"(browser){
    const old=Date.now()-60*day;
    // Forty old sessions, the oldest interrupted, and a clock reading that claims a newer backup.
    const sessions=Array.from({length:40},(_,i)=>recording(old-i*day,{backedUp:{elapsed:i<35?600:300,done:true},done:i!==39}));
    const page=await open(browser,{sessions,lastBackup:Date.now()});
    page.beforeUpload=async()=>({status:503,json:{}});
    await signIn(page);
    assert.match(await page.evaluate(()=>nexusAccount.status),/503/);
    await page.evaluate(()=>{meterEvent({record:1,recordKey:"steam:123",recordName:"Fixture game"});meterEvent({finished:9,active:8})});
    // Past the newest thirty, only the five sessions the server does not have in full remain.
    assert.equal(await page.evaluate(()=>historyPC.length),35);
    assert.equal(await unconfirmed(page),6);
    page.beforeUpload=async()=>{};
    await sync(page);
    assert.equal(await unconfirmed(page),0);
    assert.deepEqual(page.errors,[]);
  },
  async "interrupted session from an earlier version"(browser){
    const old=Date.now()-60*day;
    const sessions=Array.from({length:40},(_,i)=>recording(old-i*day,{done:i<38}));
    const page=await open(browser,{sessions,lastBackup:Date.now()});
    await page.evaluate(()=>{meterEvent({record:1,recordKey:"steam:123",recordName:"Fixture game"});meterEvent({finished:9})});
    assert.deepEqual(await page.evaluate(()=>[historyPC.length,historyPC.filter(s=>!s.done).length]),[32,2]);
  },
  async "upload limits"(browser){
    const page=await open(browser);
    await page.evaluate(()=>{
      const values=meters.map(()=>({n:0,sum:0,peak:0}));
      historyPC=Array.from({length:5200},(_,i)=>({id:"steam:123",start:Date.now()-i*1000000,elapsed:60,done:true,points:[],values}));
    });
    await signIn(page);
    assert.deepEqual(page.uploads.map(u=>u.sessions.length),[5000,200]);
    page.uploads.length=0;
    await page.evaluate(()=>{
      const values=meters.map(()=>({n:0,sum:0,peak:0}));
      const points=Array.from({length:720},()=>Array(8).fill(1234.5));
      historyPC=Array.from({length:300},(_,i)=>({id:"steam:123",name:"Spiel für é",start:Date.now()-i*1000000,elapsed:60,done:true,points,values}));
      saveHistory=()=>{};
    });
    await sync(page);
    assert(page.uploads.length>1);
    assert.equal(page.uploads.reduce((sum,u)=>sum+u.sessions.length,0),300);
    for(const upload of page.uploads)assert(upload.bytes<=8*1024*1024,"Upload of "+upload.bytes+" bytes");
    assert.deepEqual(page.errors,[]);
  },
  async "full storage"(browser){
    const now=Date.now();
    const points=Array.from({length:120},()=>Array(8).fill(1234.5));
    const page=await open(browser,{sessions:Array.from({length:20},(_,i)=>recording(now-(i+1)*day,{points,sampleTimes:points.map((_,j)=>j*5000)}))});
    const result=await page.evaluate(()=>{
      // Leave room for about half of the graphs.
      const free=JSON.stringify(historyPC).length/2;
      localStorage.removeItem(accountScope+"activity");
      let filler="x".repeat(1<<20), key=0;
      for(let size=1<<20;size>=1024;){
        try{localStorage.setItem("filler"+key,"x".repeat(size));key++}catch{size=size>>1}
      }
      let freed=0;
      for(let i=key-1;i>=0 && freed<free;i--){freed+=localStorage["filler"+i].length;localStorage.removeItem("filler"+i)}
      localStorage.setItem("rest","x".repeat(Math.max(0,Math.floor(freed-free))));
      meterEvent({record:1,recordKey:"steam:123",recordName:"Fixture game"});
      meterEvent({sample:[1,2,3,4,null,null,null,null],elapsed:5,active:5});
      meterEvent({finished:9,active:8});
      const saved=JSON.parse(localStorage[accountScope+"activity"]);
      return {saveFailed,count:saved.length,graphs:saved.map(s=>s.points.length>0),last:saved[0],times:saved.map(s=>!!s.sampleTimes)};
    });
    assert.equal(result.saveFailed,false);
    assert.equal(result.count,21);
    assert.deepEqual([result.last.elapsed,result.last.active,result.last.done],[9,8,true]);
    const kept=result.graphs.filter(Boolean).length;
    assert(kept>3 && kept<20,"Kept "+kept+" graphs");
    // The newest graphs stay and the oldest go.
    assert.deepEqual(result.graphs,result.graphs.map((_,i)=>i<kept));
    assert.deepEqual(result.times,result.graphs);
    // With no graph left to drop, the page says so and keeps every session in memory.
    const full=await page.evaluate(()=>{
      const setItem=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException("Full","QuotaExceededError")};
      persistPC();
      const failed=[saveFailed,historyPC.length];
      Storage.prototype.setItem=setItem;
      persistPC();
      return [...failed,saveFailed];
    });
    assert.deepEqual(full,[true,21,false]);
    assert.deepEqual(page.errors,[]);
  },
  async "restore"(browser){
    const page=await open(browser);
    const start=Date.now()-day;
    page.restorable=[recording(start,{active:120,backedUp:{elapsed:1,done:true}}),recording(start-day),
      recording(start-2*day,{active:9999}),recording(start-3*day,{active:-1}),recording(start-4*day,{active:"60"})];
    await signIn(page);
    await page.evaluate(()=>openActivityBackup());
    await page.getByRole("button",{name:"Browse sessions"}).click();
    await page.getByText(/10m open · 2m active play/).waitFor();
    await page.getByRole("button",{name:"Restore 5 sessions to this PC"}).click();
    await page.getByText("5 sessions restored.").waitFor();
    assert.deepEqual(await page.evaluate(()=>historyPC.map(s=>s.active)),[120,undefined,600,undefined,undefined]);
    assert.equal(await page.evaluate(()=>historyPC.some(s=>s.backedUp)),false);
    assert.equal(await unconfirmed(page),0);
    await sync(page);
    assert.equal(page.uploads.length,0);
    assert.deepEqual(page.errors,[]);
  },
};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const results=await Promise.allSettled(Object.entries(checks).map(async([name,check])=>{
      const context=await browser.newContext();
      try{await check(context)}catch(error){throw new Error(name+": "+error.stack)}
    }));
    const failed=results.filter(result=>result.status==="rejected");
    for(const result of failed)console.error(result.reason.message);
    assert.equal(failed.length,0);
    console.log("Active play, backup confirmation, upload limits, full storage and restore passed");
  }finally{await browser.close()}
})().catch(error=>{console.error(error.message);process.exit(1)});
