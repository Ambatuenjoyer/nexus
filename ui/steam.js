// The Store and Community tabs. Windows lays Steam's own pages over #steamFrame (SteamPages.cs).
let steamNext=null, steamPlaced=""; // steamNext is a command for the page once it is in place.
const steamState={};
function steamCommand(draft,url){
  window.launcher?.("steamGo",{draft,url});
}
// Steam addresses open in their tab. Returns false for everything else.
function openSteamAddress(url){
  if(!window.launcher || !URL.canParse(url))return false;
  const {protocol,hostname}=new URL(url);
  const tab={"store.steampowered.com":"Store","steamcommunity.com":"Community"}[hostname];
  if(protocol!=="https:" || !tab)return false;
  steamNext=["open",url];
  if(modal.open)modal.close();
  go(tab);
  return true;
}
// Windows knows the linked account, or lets Steam pick the signed-in one.
function openSteamProfile(){
  steamNext=["profile"];
  go("Community");
}
function steamPage(){
  page.className="steamPage";
  const bar=document.createElement("div");
  bar.className="steamBar";
  for(const [command,label,symbol] of [["back","Back","arrow-left"],["forward","Forward","arrow-left"],["reload","Reload","rotate-cw"]]){
    const step=buttonNode("",()=>steamState[area]?.steamError?retrySteam():steamCommand(command));
    step.id="steam-"+command;
    step.title=label;
    step.setAttribute("aria-label",label);
    step.innerHTML=icon(symbol);
    bar.append(step);
  }
  if(area==="Store")bar.append(buttonNode("Store home",()=>steamCommand("home")));
  else bar.append(buttonNode("Community home",()=>steamCommand("home")),
    buttonNode("My profile",()=>steamCommand("profile")));
  const host=localNode("span","");
  host.id="steamHost";
  host.setAttribute("role","status");
  bar.append(host,buttonNode("Open in browser ↗",()=>steamCommand("browser")));
  const frame=localNode("div","");
  frame.id="steamFrame";
  page.replaceChildren(bar,frame);
  steamResize.disconnect();
  steamResize.observe(frame);
  paintSteamBar();
  placeSteam();
}
function retrySteam(){
  delete steamState[area];
  steamPlaced="";
  paintSteamBar();
  placeSteam();
}
function paintSteamBar(){
  if(!$("#steamHost"))return;
  const state=steamState[area] || {};
  $("#steam-back").disabled=!state.back;
  $("#steam-forward").disabled=!state.forward;
  $("#steamHost").textContent=state.blocked?(state.opened?"Opened "+state.blocked+" in your browser":"Steam tried to open "+state.blocked+". Nexus blocked it."):
    state.steamError?"":state.host || "Opening Steam…";
  $("#steamFrame").textContent=state.steamError || "";
}
function steamMessage(m){
  steamState[m.steamTab]=m;
  paintSteamBar();
}
// The Steam page covers everything below it, so it steps aside for dialogs and the narrow menu.
function placeSteam(){
  if(!window.launcher)return;
  const frame=$("#steamFrame");
  const covered=!frame || modal.open || document.body.classList.contains("open");
  const box=frame?.getBoundingClientRect();
  const args=covered?{}:{draft:area,bounds:[box.left,box.top,box.width,box.height].map(n=>Math.round(n*devicePixelRatio))};
  const placed=JSON.stringify(args);
  if(placed!==steamPlaced && (steamPlaced || !covered)){
    steamPlaced=placed;
    window.launcher("steamPlace",args);
  }
  if(!covered && steamNext){
    steamCommand(...steamNext);
    steamNext=null;
  }
}
const steamResize=new ResizeObserver(placeSteam);
new MutationObserver(placeSteam).observe(modal,{attributeFilter:["open"]});
new MutationObserver(placeSteam).observe(document.body,{attributeFilter:["class"]});
addEventListener("resize",placeSteam);
