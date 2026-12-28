const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const page=await browser.newPage();
    const account={token:"fixture-token",username:"fixture"};
    const start=Date.now()-60000;
    const session={id:"steam:123",name:"Restored game",start,elapsed:45,done:true,points:[],
      values:Array.from({length:8},()=>({n:0,sum:0,peak:0}))};
    const library={games:{"steam:123":{fav:true}},collections:{}};
    const device="254ca210-5087-47a2-abcf-930273f2519f";
    const requests=[];
    await page.route("https://backup.example/**",async route=>{
      const request=route.request();
      const path=new URL(request.url()).pathname;
      const method=request.method();
      if(method==="OPTIONS")return route.fulfill({status:204,headers:{
        "access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, PUT, PATCH",
        "access-control-allow-headers":"authorization, content-type"
      }});
      requests.push({path,method,body:request.postDataJSON(),auth:request.headers().authorization});
      let json={ok:true};
      if(path==="/v1/auth/register")json=account;
      if(path==="/v1/library")json=library;
      if(path==="/v1/devices")json={devices:[{id:device,name:"Gaming PC",activity:1}]};
      if(path.endsWith("/activity"))json=method==="GET"?{sessions:[session]}:{sessions:1};
      await route.fulfill({json,headers:{"access-control-allow-origin":"*"}});
    });
    await page.goto(pathToFileURL("ui/browser.html").href);
    await page.evaluate(()=>{
      historyPC=[{...historyPC[0],id:"manual:C:\\Games\\Launcher.exe",start:1000,elapsed:20}];
      localPrefs["steam:321"]={note:"Shared note",launchOptions:"local-only",rating:"8 / 10"};
      window.nexusSession=async value=>value===undefined?window.remembered:window.remembered=value;
      openNexusLogin();
    });
    await page.keyboard.press("Escape");
    assert(!await page.locator("#nexusLogin").isVisible());
    await page.evaluate(()=>openActivityBackup());
    await page.locator("#nexusLogin").waitFor();
    await page.getByLabel("Server URL").fill("https://backup.example");
    await page.getByRole("button",{name:"Test connection"}).click();
    await page.getByText("Server reachable.",{exact:true}).waitFor();
    await page.getByLabel(/Remember me/).check();
    await page.getByLabel("Username").fill("fixture");
    await page.getByLabel("Password",{exact:true}).fill("fixture-password");
    await page.getByRole("button",{name:"Create account",exact:true}).click();
    await page.waitForFunction(()=>nexusAccount && !modal.open);
    assert.deepEqual(requests.find(request=>request.path==="/v1/auth/register").body,
      {username:"fixture",password:"fixture-password"});
    await page.waitForFunction(()=>nexusAccount.lastBackup);
    const patch=requests.find(request=>request.path==="/v1/library" && request.method==="PATCH");
    assert.deepEqual(patch.body.games["steam:321"],{note:"Shared note",rating:80});
    assert.equal(patch.auth,"Bearer fixture-token");
    const upload=requests.find(request=>request.path.endsWith("/activity") && request.method==="PUT");
    assert.match(upload.body.sessions[0].id,/^local:[a-f0-9]{64}$/);
    await page.evaluate(()=>openActivityBackup());
    await page.getByRole("button",{name:"Browse sessions"}).click();
    await page.getByText(/Restored game/).waitFor();
    await page.getByRole("button",{name:"Restore 1 session to this PC"}).click();
    await page.getByText("1 session restored.").waitFor();
    const persisted=await page.evaluate(()=>JSON.stringify({...localStorage}));
    assert(!persisted.includes(account.token) && !persisted.includes("fixture-password"));
    const saved=await page.evaluate(()=>window.remembered);
    assert.deepEqual(saved,{...account,endpoint:"https://backup.example"});
    await page.reload();
    await page.evaluate(saved=>{
      window.nexusSession=async()=>saved;
      openSavedAccountData();
      resumeNexusSession();
    },saved);
    await page.waitForFunction(()=>nexusAccount);
    assert.equal(requests.filter(r=>r.path.startsWith("/v1/auth/")).length,1);
    console.log("Account setup, automatic backup, library sync, and device restore passed");
  }finally{await browser.close()}
})();
