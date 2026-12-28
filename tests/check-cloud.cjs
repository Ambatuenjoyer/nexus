// Checks the automatic backup of game saves in the launcher page, with Windows and the server simulated.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const endpoint="https://backup.example";

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const page=await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    let files={maxFile:32*1024*1024,files:[]};
    await page.route("https://**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==endpoint)return route.abort();
      const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, PUT, PATCH","access-control-allow-headers":"authorization, content-type"};
      const json=url.pathname==="/v1/files"?files:url.pathname.startsWith("/v1/files/")?{name:"slot.dat",content:"c2F2ZQ=="}:
        url.pathname==="/v1/library"?{games:{},collections:{}}:{sessions:0};
      return route.request().method()==="OPTIONS"?route.fulfill({status:204,headers}):route.fulfill({json,headers});
    });
    await page.route("http://localhost/**",route=>route.fulfill({path:path.join("ui",new URL(route.request().url()).pathname)}));
    await page.goto("http://localhost/browser.html");
    await page.evaluate(async endpoint=>{
      window.jobs=[];window.answers={};window.restored=[];
      window.nexusPickFolder=async()=>({json:async()=>({path:"D:\\My saves"})});
      window.nexusFindSaves=async id=>window.findAnswer?.(id)??{ok:true,status:200,json:async()=>({files:2,bytes:3*1048576,folders:["C:\\Users\\x\\Documents\\Saved Games\\Hades"]})};
      window.nexusUploadFolders=async(url,token,job)=>{
        window.jobs.push(job);
        const status=window.answers[job.key]||200;
        return {ok:status===200,status,json:async()=>({uploaded:2,skipped:1,found:2})};
      };
      window.nexusRestoreFile=async item=>{window.restored.push(item);return {ok:true,status:200}};
      startLauncher(()=>{});
      launcherMessage({installedGames:[{id:7,key:"steam:1",steamId:"1",name:"Hades",platform:"Steam",cover:""},{id:8,key:"steam:2",steamId:"2",name:"Second",platform:"Steam",cover:""}]});
      await connectAccount(endpoint,{token:"fixture-token",username:"fixture"});
      clearInterval(syncInterval);clearTimeout(syncTimer);
      await syncNexus();
      window.close_=async(key,name,start)=>{
        queueCloudFolders({id:key,name,start});
        clearTimeout(syncTimer);
        await syncNexus();
        clearTimeout(syncTimer);
        return nexusAccount.status;
      };
    },endpoint);
    const close=(key,name,start)=>page.evaluate(([key,name,start])=>close_(key,name,start),[key,name,start]);
    const jobs=()=>page.evaluate(()=>window.jobs.splice(0));
    const queued=()=>page.evaluate(()=>storedAccountData("cloudJobs",[]).map(job=>job.key));

    // Without any setup: everything the first time, then only what changed since the start.
    assert.equal(await close("steam:1","Hades",50000),"Up to date");
    assert.deepEqual(await jobs(),[{key:"steam:1",game:"Hades",since:0,automatic:true,maxFile:32*1024*1024,folders:{}}]);
    await close("steam:1","Hades",90000);
    assert.equal((await jobs())[0].since,88000);

    // A failure stays queued, waits, and holds up neither the next game nor the sync.
    await page.evaluate(()=>{answers["steam:1"]=413});
    assert.match(await close("steam:1","Hades",100000),/storage limit/);
    assert.match(await close("steam:2","Second",100000),/storage limit/);
    assert.deepEqual((await jobs()).map(job=>job.key),["steam:1","steam:2"]);
    assert.deepEqual(await queued(),["steam:1"]);
    await page.evaluate(()=>{answers={};cloudRetries.clear()});
    await page.evaluate(()=>syncNexus());
    assert.deepEqual(await queued(),[]);
    await jobs();

    // Not installed right now: wait. Turned off for a game or everywhere: nothing. A chosen folder wins and an earlier server takes 5 MiB.
    await close("steam:3","Gone",1);
    assert.deepEqual(await jobs(),[]);
    assert.deepEqual(await queued(),["steam:3"]);
    await page.evaluate(()=>{storeAccountData("cloudJobs",[]);saveLocal("steam:1","cloudSaveOff",true)});
    await close("steam:1","Hades",2);
    await page.evaluate(()=>{saveLocal("steam:1","cloudSaveOff",false);setPreference("autoSaves",false)});
    await close("steam:1","Hades",3);
    assert.deepEqual(await jobs(),[]);
    files={files:[]};
    await page.evaluate(()=>{setPreference("autoSaves",true);saveLocal("steam:1","cloudSaveFolder","D:\\Mine")});
    await close("steam:1","Hades",100000);
    const [chosen]=await jobs();
    assert.deepEqual([chosen.automatic,chosen.folders,chosen.maxFile],[false,{save:"D:\\Mine"},5*1024*1024]);
    await page.evaluate(()=>saveLocal("steam:1","cloudSaveFolder",""));

    // Properties show what was found.
    await page.evaluate(()=>localDetails(localTitles[0],"Properties"));
    const found=page.locator(".foundSaves");
    await page.getByText("Found 2 files, 3.0 MB, in:").waitFor();
    assert.match(await found.textContent(),/Saved Games\\Hades/);
    if(process.env.SHOT)await found.evaluate(node=>node.previousElementSibling.previousElementSibling.previousElementSibling.scrollIntoView()),await page.screenshot({path:process.env.SHOT});
    await page.getByRole("button",{name:"Back up now"}).click();
    assert.equal(await page.evaluate(()=>storedAccountData("cloudJobs",[])[0].since),0);
    await page.getByRole("button",{name:"Choose save folder"}).click();
    await page.getByText("Nexus uses the save folder you chose below.").waitFor();
    await page.getByRole("button",{name:"Clear save folder"}).click();
    await page.getByText("Found 2 files, 3.0 MB, in:").waitFor();
    await page.getByLabel("Find the save folder automatically").uncheck();
    await page.getByText("Off for this game.").waitFor();
    await page.evaluate(()=>{window.findAnswer=()=>({ok:false,status:424})});
    await page.getByLabel("Find the save folder automatically").check();
    await page.getByText(/could not be downloaded/).waitFor();
    await page.evaluate(()=>{window.findAnswer=()=>({ok:true,status:200,json:async()=>({files:0,bytes:0,folders:[]})})});
    await page.evaluate(()=>localDetails(localTitles[0],"Properties"));
    await page.getByText(/No saves found/).waitFor();
    assert(await page.getByRole("button",{name:/Back up now/}).isHidden());

    // Two slots with the same file name stay apart, and a restore starts in the right folder.
    files={maxFile:32*1024*1024,files:[["a","one"],["b","two"]].map(([id,slot])=>({id:id.repeat(32),kind:"save",name:"slot.dat",game:"Hades",created:1,size:2048,folder:"<winDocuments>/Saves/"+slot}))};
    await page.evaluate(()=>openCloudFiles());
    await page.getByText(/Saves\/two\/slot\.dat/).getByRole("button",{name:"Restore save…"}).click();
    await page.getByText("Game save restored.").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.restored),[{name:"slot.dat",content:"c2F2ZQ==",folder:"<winDocuments>/Saves/two",installed:7}]);
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT.replace(".","-files.")});
    await page.evaluate(()=>settings("Library"));
    await page.getByLabel(/Back up game saves automatically/).waitFor();
    assert.deepEqual(errors,[]);
    console.log("Automatic save backup, Properties and restore passed");
  }finally{await browser.close()}
})();
