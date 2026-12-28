const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const p=await browser.newPage({viewport:{width:1160,height:800}});
    p.setDefaultTimeout(2500);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("https://**",r=>r.abort());
    await p.goto(pathToFileURL(process.argv[2]||"ui/browser.html").href);
    await p.evaluate(()=>{
      prefs.effects=false;prefs.libraryRotation=false;prefs.sortOnHold=false;
      startLauncher(()=>{});
      changeLibrary(false);
      launcherMessage({installedGames:Array.from({length:80},(_,i)=>({key:"g"+i,id:i+1,name:"Game "+String(i).padStart(2,"0"),platform:"Manual",
        steamMinutes:i===70?30:600,steamLast:Math.floor(Date.now()/1000)-(100+i)*86400}))});
      window.manual=()=>Object.fromEntries(Object.entries(localPrefs).filter(([,game])=>game.status).map(([key,game])=>[key,game.status]));
    });
    const rail=key=>p.locator(`.rail [data-game-key="${key}"]`), top=async key=>(await rail(key).boundingBox()).y;
    const menu=name=>p.locator("#moveMenu").getByRole("menuitemradio",{name,exact:true});
    const near=(a,b)=>assert(Math.abs(a-b)<2,a+" is not near "+b);

    // Changing the category on the game page leaves the sidebar where it was. The games below close the gap.
    await rail("g50").scrollIntoViewIfNeeded();
    await rail("g50").click();
    await p.locator(".game .title h1").waitFor();
    let place=await top("g49");
    for(const name of ["Completed","Archived",""]){
      await p.getByLabel("Game status").selectOption(name);
      near(await top("g49"),place);
    }
    // A redraw in the background doesn't pull the sidebar back to the open game.
    await p.evaluate(()=>{document.querySelector(".rail").scrollTop=0;nav()});
    assert.equal(await p.evaluate(()=>document.querySelector(".rail").scrollTop),0);

    // Right-click moves a game without opening it.
    await p.evaluate(()=>go("Library"));
    await rail("g40").scrollIntoViewIfNeeded();
    place=await top("g39");
    await rail("g40").click({button:"right"});
    await menu("Completed").click();
    assert.deepEqual(await p.evaluate(()=>manual()),{g40:"Completed"});
    assert.equal(await p.evaluate(()=>selected?.key??null),null);
    near(await top("g39"),place);
    assert.equal(await p.locator("#moveBar span").textContent(),"Game 40 moved to Completed");
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.gameKey),"g41");
    await p.locator("#moveBar").getByRole("button",{name:"Undo"}).click();
    assert.deepEqual(await p.evaluate(()=>manual()),{});
    near(await top("g39"),place);

    // Ctrl and Shift pick several.
    await rail("g41").click({modifiers:["Control"]});
    await rail("g44").click({modifiers:["Shift"]});
    await rail("g42").click({modifiers:["Control"]});
    assert.equal(await p.locator("#moveBar span").textContent(),"3 games selected");
    assert.equal(await p.locator(".rail .picked").count(),3);
    place=await top("g40");
    await p.locator("#moveBar").getByRole("button",{name:"Move to…"}).click();
    await menu("Dropped").click();
    assert.deepEqual(await p.evaluate(()=>manual()),{g41:"Dropped",g43:"Dropped",g44:"Dropped"});
    assert.equal(await p.locator(".picked").count(),0);
    near(await top("g40"),place);

    // The keyboard opens the menu, walks through it and closes it.
    await rail("g45").focus();
    await p.keyboard.press("Shift+F10");
    await p.locator("#moveMenu").waitFor();
    await p.keyboard.press("ArrowDown");
    assert.equal(await p.evaluate(()=>document.activeElement.textContent),"Playing");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("#moveMenu").count(),0);
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.gameKey),"g45");

    // Select games works with plain clicks in the library, and the page stays in place too.
    await p.getByRole("button",{name:"Select games"}).click();
    const card=key=>p.locator(`#localResults [data-game-key="${key}"]`);
    await card("g60").scrollIntoViewIfNeeded();
    await card("g60").click();
    await card("g61").click();
    const y=(await card("g59").boundingBox()).y;
    await card("g60").click({button:"right"});
    await menu("Endless").click();
    assert.equal(await p.evaluate(()=>manual().g61),"Endless");
    near((await card("g59").boundingBox()).y,y);

    // Playing needs two hours, as on the game page.
    await rail("g70").click({button:"right"});
    assert(await p.locator("#moveMenu").getByText("Playing (requires 2 hours)").isDisabled());
    await p.keyboard.press("Escape");
    // Escape ends the selection, and clicks open games again.
    await rail("g70").click({modifiers:["Control"]});
    await p.keyboard.press("Escape");
    assert(await p.locator("#moveBar").isHidden());
    await rail("g70").click();
    await p.locator(".game .title h1").waitFor();
    // Moving the open game from the sidebar updates its page.
    await rail("g70").click({button:"right"});
    await menu("Completed").click();
    assert.equal(await p.getByLabel("Game status").inputValue(),"Completed");
    assert.deepEqual(errors,[]);
    console.log("Moving games between categories passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
