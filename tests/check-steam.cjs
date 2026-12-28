// Checks the Store and Community tabs against a simulated Windows host. Steam itself is not loaded.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const origin="https://launcher.nexus.example/";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      const file=path.join("ui",decodeURIComponent(url.pathname));
      return url.href.startsWith(origin) && fs.existsSync(file)?
        route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||"application/octet-stream"}):route.abort();
    });
    await page.addInitScript(()=>{
      const listeners=[];
      const host=window.fakeHost={steam:[],say:data=>listeners.forEach(listener=>listener({data}))};
      window.chrome={...window.chrome,webview:{
        addEventListener:(type,listener)=>listeners.push(listener),
        postMessage:m=>{
          if(m.op.startsWith("steam"))host.steam.push(m);
          if(m.op==="scan")setTimeout(()=>host.say({platforms:["Steam"],installedGames:[{id:7,key:"steam:123",steamId:"123",name:"Local Game",platform:"Steam"}]}));
        }
      }};
      addEventListener("load",()=>host.say({frame:true,launcher:true,backendRequired:true,maximized:false,deviceName:"PC"}));
    });
    await page.goto(origin+"browser.html");
    await page.getByText("Local Game").first().waitFor();
    const last=()=>page.evaluate(()=>fakeHost.steam.at(-1));
    const placed=async test=>page.waitForFunction(test);
    const tab=name=>page.locator("header nav").getByRole("button",{name,exact:true});
    assert.deepEqual(await page.locator("header nav button").allTextContents(),["Library","Store","Community","Activity","My stats"]);
    assert.equal(await page.evaluate(()=>fakeHost.steam.length),0);

    await tab("Store").press("Enter");
    const spot=await last();
    assert.equal(spot.op+spot.draft,"steamPlaceStore");
    const box=await page.locator("#steamFrame").boundingBox();
    assert.deepEqual(spot.bounds,[box.x,box.y,box.width,box.height].map(Math.round));
    assert(box.width>900 && box.height>600 && box.y+box.height<=800);

    // The toolbar follows what Windows reports, as text.
    assert(await page.getByRole("button",{name:"Back",exact:true}).isDisabled());
    await page.evaluate(()=>fakeHost.say({steamTab:"Store",host:"<b>store.steampowered.com",back:true,forward:false}));
    assert.equal(await page.locator("#steamHost").textContent(),"<b>store.steampowered.com");
    await page.getByRole("button",{name:"Back",exact:true}).click();
    assert.deepEqual(await last(),{op:"steamGo",draft:"back",url:undefined});
    await page.evaluate(()=>fakeHost.say({steamTab:"Store",host:"store.steampowered.com",blocked:"example.com"}));
    assert.match(await page.locator("#steamHost").textContent(),/example\.com.*blocked/);
    await page.evaluate(()=>fakeHost.say({steamTab:"Store",host:"store.steampowered.com",blocked:"example.com",opened:true}));
    assert.equal(await page.locator("#steamHost").textContent(),"Opened example.com in your browser");

    // A failed page can be opened again.
    await page.evaluate(()=>fakeHost.say({steamTab:"Store",steamError:"Steam failed"}));
    assert.equal(await page.locator("#steamFrame").innerText(),"Steam failed");
    await page.getByRole("button",{name:"Reload"}).click();
    assert.deepEqual((await last()).bounds,spot.bounds);
    assert.equal(await page.locator("#steamFrame").innerText(),"");

    // Dialogs and the sidebar get their space back.
    await page.evaluate(()=>settings());
    await placed(()=>fakeHost.steam.at(-1).op==="steamPlace" && !fakeHost.steam.at(-1).bounds);
    await page.keyboard.press("Escape");
    await placed(()=>fakeHost.steam.at(-1).bounds);
    await page.locator("#toggle").click();
    await placed(()=>fakeHost.steam.at(-1).bounds?.[0]<100);
    await page.locator("#toggle").click();

    await tab("Community").click();
    assert.equal((await last()).draft,"Community");
    await page.getByRole("button",{name:"Community home",exact:true}).click();
    assert.equal((await last()).draft,"home");
    // The profile menu opens the profile in the Community tab, also while that tab is open.
    for(const from of ["Community","Library"]){
      await tab(from).click();
      await page.getByRole("button",{name:"Profile",exact:true}).click();
      await placed(()=>!fakeHost.steam.at(-1).bounds);
      await page.locator("#profileMenu").getByRole("button",{name:"Steam profile"}).click();
      const [place,open]=await page.evaluate(()=>fakeHost.steam.slice(-2));
      assert(place.draft==="Community" && place.bounds);
      assert.deepEqual([open.op,open.draft],["steamGo","profile"]);
      assert(await tab("Community").evaluate(button=>button.classList.contains("active")));
    }
    // A library update must not disturb the open page.
    const count=await page.evaluate(()=>{fakeHost.say({installedGames:[]});return fakeHost.steam.length});
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(()=>fakeHost.steam.length),count);

    // Leaving hides the page. Steam links come back to their tab, others do not.
    await tab("Library").click();
    await placed(()=>!fakeHost.steam.at(-1).bounds);
    await page.evaluate(()=>openDestination("https://store.steampowered.com/app/620/"));
    assert.deepEqual(await last(),{op:"steamGo",draft:"open",url:"https://store.steampowered.com/app/620/"});
    assert.equal(await page.evaluate(()=>area),"Store");
    for(const url of ["https://www.gog.com/","http://store.steampowered.com/","https://store.steampowered.com.example.com/","x"])
      assert.equal(await page.evaluate(url=>openSteamAddress(url),url),false);
    await page.locator("#query").fill("zz");
    assert.equal(await page.evaluate(()=>area),"Library");

    for(const width of [360,780,1024]){
      await page.setViewportSize({width,height:700});
      await page.evaluate(()=>go("Store"));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector(".steamBar").scrollWidth<=document.querySelector(".steamBar").clientWidth),"width "+width);
    }
    if(process.argv[2]){
      await page.setViewportSize({width:1280,height:800});
      await page.screenshot({path:process.argv[2]});
      await page.setViewportSize({width:780,height:520});
      await page.screenshot({path:process.argv[2].replace(".png","-small.png")});
    }
    assert.deepEqual(errors,[]);
    console.log("Store and Community tabs passed");
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
