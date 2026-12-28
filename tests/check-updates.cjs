// Opens Settings > Updates and Settings > Server against a simulated Windows host.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const origin="https://launcher.nexus.example/";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".jpg":"image/jpeg",".png":"image/png"};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:Number(process.env.SCALE)||1});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),file=path.join("ui",decodeURIComponent(url.pathname));
    if(url.href.startsWith(origin) && fs.existsSync(file))
      return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||"application/octet-stream"});
    return route.abort();
  });
  await page.addInitScript(()=>{
    const listeners=[];
    const host=window.fakeHost={ops:[],address:"tower.local",update:{build:20,installed:true,busy:false,ready:0,previous:19,status:"Nexus is up to date."},
      say:data=>listeners.forEach(listener=>listener({data}))};
    window.chrome={...window.chrome,webview:{addEventListener:(type,listener)=>listeners.push(listener),postMessage:m=>{
      host.ops.push(m.op);host.last=m;
      setTimeout(()=>{
        if(m.op==="nexusSession")host.say({nexusReply:m.pid,status:200,body:"null"});
        if(m.op==="nexusHomeServer"){
          const wanted=m.payload&&JSON.parse(m.payload).address;
          if(wanted!==undefined && wanted!=="bad name")host.address=wanted;
          host.say({nexusReply:m.pid,status:wanted==="bad name"?400:200,body:JSON.stringify({address:host.address})});
        }
        if(m.op==="scan")host.say({platforms:["Steam"],installedGames:[]});
        if(m.op==="update")host.say({update:host.update});
      });
    }}};
    addEventListener("load",()=>host.say({frame:true,launcher:true,backendRequired:true,maximized:false,deviceName:"PC"}));
  });
  await page.goto(origin+"browser.html");
  await page.waitForFunction(()=>window.launcher && document.querySelector("header nav button"));
  await page.evaluate(()=>settings("Updates"));
  await page.getByText("Nexus is up to date.").waitFor();
  assert.equal(await page.locator("#updateReady").count(),0);
  await page.getByRole("button",{name:"Go back to build 19"}).waitFor();
  await page.evaluate(()=>fakeHost.say({update:{...fakeHost.update,ready:21,status:null}}));
  await page.getByText("Build 21 is downloaded.").waitFor();
  await page.locator("#updates").getByRole("button",{name:"Restart to update"}).click();
  assert.ok(await page.evaluate(()=>fakeHost.ops.includes("updateInstall")));
  await page.evaluate(()=>fakeHost.say({update:{...fakeHost.update,ready:21,blocked:"updateInstall",status:"Test game (TestGame) is running. Restarting Nexus does not close it."}}));
  await page.getByText("Test game (TestGame) is running.").waitFor();
  await page.locator("#updates").getByRole("button",{name:"Update anyway"}).click();
  assert.deepEqual(await page.evaluate(()=>[fakeHost.last.op,fakeHost.last.draft]),["updateInstall","anyway"]);
  if(process.env.PICTURE)await page.screenshot({path:process.env.PICTURE});
  // Release text comes from outside and must stay text.
  await page.evaluate(()=>fakeHost.say({update:{...fakeHost.update,status:"<img src=x onerror=alert(1)>"}}));
  assert.equal(await page.locator("#updates img").count(),0);
  assert.equal(await page.locator("#updateReady").count(),0);
  await page.evaluate(()=>settings("Server"));
  const address=page.getByLabel("Home server address");
  await page.waitForFunction(()=>document.querySelector("#homeServer input").value==="tower.local");
  await address.fill("bad name");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByText("Enter an IP address or a name").waitFor();
  await address.fill("tower.test");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByText("Saved. Nexus connects").waitFor();
  assert.equal(await page.evaluate(()=>fakeHost.address),"tower.test");
  assert.deepEqual(errors,[]);
  await browser.close();
  console.log("Updates and server settings passed");
})().catch(error=>{console.error(error);process.exit(1)});
