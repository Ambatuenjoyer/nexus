const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    const p=await browser.newPage({viewport:{width:390,height:800}});
    p.setDefaultTimeout(3000);
    await p.addInitScript(()=>{window.open=()=>{}});
    await p.goto(pathToFileURL("ui/browser.html").href);
    await p.evaluate(()=>{
      nexusAccount={endpoint:"https://nexus.test",token:"test-session"};
      accountScope="fixture:";
      let state="off";
      window.nexusTransport=async (url,{method,token,body})=>{
        if(token!=="test-session")throw new Error("Unexpected request");
        const path=new URL(url).pathname;
        if(path==="/v1/server/dreamview"){
          if(method==="POST")state=body.state;
          return {ok:true,json:async()=>({state})};
        }
        if(path==="/v1/server/home-assistant")return {ok:true,json:async()=>({
          devices:[{id:"binary_sensor.pc",name:"Gaming PC",state:"on",controllable:false}],
          scenes:[{id:"scene.game",name:"Game Night"}],
          integrations:[{id:"gmail",name:"Gmail",status:"Connected"}]
        })};
        if(path==="/v1/server/status")return {ok:true,json:async()=>({
          unraid:{name:"Tower",version:"Test OS",array:"Started",storage:[{name:"cache",total:1024,used:512,free:512}]},
          docker:{available:true,containers:[{name:"nexus-stats",image:"nexus",status:"Running",health:"Healthy"}]},
          archive:{available:true,games:[{appId:"123",name:"Archived Game",bytes:1024}]}
        })};
        throw new Error("Unexpected request");
      };
    });
    await p.evaluate(()=>go("Activity"));
    const dreamview=p.getByRole("switch",{name:"DreamView"});
    await p.getByRole("status").filter({hasText:"Connected"}).waitFor();
    assert.equal(await dreamview.getAttribute("aria-checked"),"false");
    await dreamview.click();
    await p.locator('#dreamviewSwitch[aria-checked="true"]').waitFor();
    await dreamview.click();
    await p.locator('#dreamviewSwitch[aria-checked="false"]').waitFor();
    await p.getByText("nexus-stats",{exact:true}).waitFor();
    await p.getByText("Archived Game",{exact:true}).waitFor();
    await p.getByText("Gmail",{exact:true}).waitFor();
    assert.equal(await p.getByRole("button",{name:"Turn off"}).count(),0);
    await p.getByRole("button",{name:"Pin Game Night"}).click();
    const pinned=p.locator(".serverCard").filter({has:p.getByRole("heading",{name:"Pinned controls"})});
    assert(await pinned.getByText("Game Night",{exact:true}).isVisible());
    await pinned.getByRole("button",{name:"Activate"}).click();
    await p.getByText("Activated Game Night.").waitFor();
    await pinned.getByRole("button",{name:"Pin Game Night"}).click();
    assert.equal(await pinned.getByText("Game Night",{exact:true}).count(),0);
    assert(await p.locator("#serverFrame").evaluate(el=>el.scrollWidth===el.clientWidth));
    assert.equal(await p.locator(".activityServer iframe").count(),0);
    console.log("Server dashboard passed");
  } finally {await browser.close()}
})();
