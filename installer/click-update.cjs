// Uses the update buttons of the open Nexus through its browser's test port, for check-update.ps1.
const wait=ms=>new Promise(done=>setTimeout(done,ms));
(async()=>{
  const pages=await (await fetch("http://127.0.0.1:18991/json")).json();
  const page=pages.find(item=>item.url.startsWith("https://launcher.nexus.example/"));
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail;});
  let id=0;
  const run=expression=>new Promise((done,fail)=>{
    const mine=++id;
    const answer=event=>{
      const message=JSON.parse(event.data);
      if(message.id!==mine)return;
      socket.removeEventListener("message",answer);
      message.result.exceptionDetails?fail(new Error(JSON.stringify(message.result.exceptionDetails))):done(message.result.result.value);
    };
    socket.addEventListener("message",answer);
    socket.send(JSON.stringify({id:mine,method:"Runtime.evaluate",params:{expression}}));
  });
  const until=async(what,expression)=>{
    for(let i=0;i<40;i++){if(await run(expression))return console.log("  "+what);await wait(500);}
    throw new Error("Did not happen: "+what+" "+await run("JSON.stringify(updateState)"));
  };
  await until("the button is there","!!document.querySelector('#updateReady')");
  await run("document.querySelector('#updateReady').click()");
  await until("Nexus names the game","updateState.blocked==='updateInstall' && document.querySelector('#updates').textContent.includes('TestGame')");
  console.log("  "+await run("updateState.status"));
  await run("[...document.querySelectorAll('#updates button')].find(button=>button.textContent==='Update anyway').click()");
  await wait(500);
  process.exit(0);
})().catch(error=>{console.error(error);process.exit(1)});
