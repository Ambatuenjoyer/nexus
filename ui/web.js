// Connects the page to the Windows launcher window.
(() => {
  const host = location.origin === "https://launcher.nexus.example" && window.chrome?.webview;
  const send = (op, args={}) => host && host.postMessage({op,...args});
  function frame(maximized){
    if(!$(".winButtons")){
      document.body.classList.add("nativeFrame");
      const bar=$("header");
      bar.insertAdjacentHTML("beforeend",'<div class="winButtons"></div>');
      const group=$(".winButtons");
      for(const [cmd,label,path] of [
        ["winMin","Minimize","M2 8H14"],
        ["winMax","Maximize","M2 2H14V14H2Z"],
        ["winClose","Close","M2 2L14 14M14 2L2 14"]
      ]){
        const b=document.createElement("button");
        b.title=label;
        b.onclick=()=>send(cmd);
        b.id=cmd;
        b.setAttribute("aria-label",label);
        b.innerHTML='<svg viewBox="0 0 16 16" stroke="currentColor" fill="none"><path d="'+path+'"/></svg>';
        group.append(b);
      }
      const edge=document.createElement("div");
      edge.className="topEdge";
      edge.onpointerdown=e=>{if(e.button===0)send("winSize")};
      document.body.append(edge);
      document.addEventListener("dblclick",e=>{
        if(e.target.closest("header,.brand") && !e.target.closest("button,input,label")) send("winMax");
      });
      document.addEventListener("pointerdown",e=>{
        if(e.button!==0 || !e.target.closest("header,.brand") || e.target.closest("button,input,label")) return;
        const x=e.screenX,y=e.screenY;
        const move=m=>{
          if(Math.hypot(m.screenX-x,m.screenY-y)<4) return;
          stop();
          if(m.buttons&1) send("winMove");
        };
        function stop(){window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",stop)}
        window.addEventListener("pointermove",move);
        window.addEventListener("pointerup",stop);
      });
    }
    $(".topEdge").hidden=maximized;
    const b=$("#winMax");
    b.title=maximized?"Restore":"Maximize";
    b.setAttribute("aria-label",b.title);
    $("#winMax path").setAttribute("d",maximized?"M2 5H11V14H2Z M5 5V2H14V11H11":"M2 2H14V14H2Z");
  }
  // Steam links open in their tab. The Windows host opens other new windows in the default browser.
  document.addEventListener("click",e=>{
    const link=e.target.closest("a[href]");
    if(host && link && !e.defaultPrevented && !e.ctrlKey && !e.shiftKey && openSteamAddress(link.href))return e.preventDefault();
    if(!host || !link || e.defaultPrevented || link.target==="_blank" || link.hasAttribute("download") ||
       link.origin===location.origin || !/^https?:$/.test(link.protocol))return;
    e.preventDefault();
    openDestination(link.href);
  });
  if(host) host.addEventListener("message",e=>{
    const m=e.data;
    if(m.gameArt){
      receiveLibraryBanner(m.gameArt,m.banner);
      return;
    }
    if(m.storeConnection || m.steamStats || m.installedGames || m.launchedGame || m.launchNotice || m.platforms || m.steamOwned || m.steamLoginError || m.recentGames || m.launchFromLuma) return launcherMessage(m);
    if(m.update)return updateMessage(m.update);
    if(m.steamTab)return steamMessage(m);
    if(m.nexusReply)return completeNexusRequest(m);
    if(m.frame){
      document.body.classList.toggle("glass",!!m.glass);
      if(!m.backendRequired)document.body.classList.remove("nexusLocked");
      if(m.deviceName)window.nexusDeviceName=m.deviceName;
      if(m.backendRequired){
        window.nexusTransport=(url,options)=>sendNexusNative(send,url,options);
        window.nexusRestoreFile=item=>sendNexusNative(send,null,null,item);
        window.nexusPickFolder=()=>sendNexusNative(send,null,{operation:"nexusPickFolder"});
        window.nexusFindSaves=id=>sendNexusNative(send,null,{operation:"nexusFindSaves",id});
        window.nexusUploadFolders=(url,token,body)=>sendNexusNative(send,url,{operation:"nexusUploadFolders",token,body});
        window.nexusSession=async body=>{
          const response=await sendNexusNative(send,null,{operation:"nexusSession",body});
          if(!response.ok)throw Error("Windows could not access your saved session.");
          return response.json();
        };
        window.nexusHomeServer=body=>sendNexusNative(send,null,{operation:"nexusHomeServer",body});
        window.nexusStartTunnel=()=>send("nexusTunnel");
      }
      if(m.launcher && !window.launcher){
        if(m.backendRequired){
          openSavedAccountData();
          send("nexusReady");
        }
        document.body.classList.remove("nexusLocked");
        startLauncher(send);
        if(m.backendRequired)resumeNexusSession();
      }
      return frame(m.maximized);
    }
    if(m.apps || m.record || m.sample || m.finished!==undefined || m.recordError) return meterEvent(m);
    if(m.baselinePC)return recordBaselinePC(m.at,m.baselinePC);
  });
})();
