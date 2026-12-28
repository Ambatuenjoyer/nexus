// Moves games between categories from the sidebar and the library: right-click for one game, Ctrl or Shift for several.
const movable=".rail [data-game-key], #localResults [data-game-key]";
const pickedGames=new Set();
let picking=false, lastPicked=null, moveMenu=null, moveBar=null, moveBarTimer;

// Draws the list again without shifting it under the pointer: the first visible game that stays keeps its place.
function keepListPlaces(moved,redraw){
  const places=[[()=>$(".rail"),".rail [data-game-key]"],[()=>pageScroll(),"#localResults [data-game-key]"]].map(([scroller,cards])=>{
    const box=scroller();
    if(!box || !$(cards))return null;
    const edge=box===document.scrollingElement?0:box.getBoundingClientRect().top;
    const visible=[...document.querySelectorAll(cards)].filter(card=>!moved.includes(card.dataset.gameKey) && card.offsetParent && card.getBoundingClientRect().bottom>edge);
    return {scroller,cards,scroll:box.scrollTop,key:visible[0]?.dataset.gameKey,top:visible[0]?.getBoundingClientRect().top};
  });
  redraw();
  for(const place of places){
    const box=place?.scroller();
    if(!box)continue;
    box.scrollTop=place.scroll;
    const same=[...document.querySelectorAll(place.cards)].find(card=>card.dataset.gameKey===place.key && card.offsetParent);
    if(same)box.scrollTop+=same.getBoundingClientRect().top-place.top;
  }
}
function paintPicked(){
  for(const card of document.querySelectorAll(movable)){
    const on=pickedGames.has(card.dataset.gameKey);
    card.classList.toggle("picked",on);
    if(picking || on)card.setAttribute("aria-pressed",on);else card.removeAttribute("aria-pressed");
  }
}
function pickCard(card,range){
  const key=card.dataset.gameKey, list=card.closest(".rail,#localResults");
  const keys=[...list.querySelectorAll("[data-game-key]")].filter(node=>node.offsetParent).map(node=>node.dataset.gameKey);
  const from=range?keys.indexOf(lastPicked):-1, to=keys.indexOf(key);
  if(from>=0)for(const each of keys.slice(Math.min(from,to),Math.max(from,to)+1))pickedGames.add(each);
  else if(!pickedGames.delete(key))pickedGames.add(key);
  lastPicked=key;
  picking=picking || pickedGames.size>0;
  paintPicked();
  paintMoveBar();
}
function startPicking(){
  picking=true;
  paintPicked();
  paintMoveBar();
}
function stopPicking(){
  picking=false;
  lastPicked=null;
  pickedGames.clear();
  paintPicked();
  paintMoveBar();
}
const gameCount=count=>count+(count===1?" game":" games");
function showMoveBar(text,...actions){
  clearTimeout(moveBarTimer);
  if(!moveBar){
    moveBar=localNode("div","");
    moveBar.id="moveBar";
    document.body.append(moveBar);
  }
  const label=localNode("span",text);
  label.setAttribute("role","status");
  moveBar.replaceChildren(label,...actions);
  moveBar.hidden=false;
}
function paintMoveBar(){
  if(!picking){if(moveBar)moveBar.hidden=true;return}
  const move=buttonNode("Move to…",()=>openMoveMenu([...pickedGames],move));
  move.className="primary";
  move.disabled=!pickedGames.size;
  showMoveBar(pickedGames.size?gameCount(pickedGames.size)+" selected":"Click the games you want to move",move,buttonNode("Cancel",stopPicking));
}
function closeMoveMenu(){
  if(!moveMenu)return;
  const {node,opener}=moveMenu;
  moveMenu=null;
  node.remove();
  if(opener.isConnected)opener.focus({preventScroll:true});
}
function openMoveMenu(keys,opener,point){
  closeMoveMenu();
  const chosen=realGames().filter(game=>keys.includes(game.key));
  if(!chosen.length)return;
  const node=localNode("div","");
  node.id="moveMenu";
  node.setAttribute("role","menu");
  node.setAttribute("aria-label","Move to category");
  node.append(localNode("small",chosen.length===1?chosen[0].name:gameCount(chosen.length)));
  // The game page has the same rule.
  const tooShort=chosen.some(belowPlayingMinimum);
  const item=(label,value)=>{
    const entry=buttonNode(label,()=>{closeMoveMenu();moveGames(chosen.map(game=>game.key),value)});
    const on=chosen.every(game=>manualStatus(game)===value);
    entry.setAttribute("role","menuitemradio");
    entry.setAttribute("aria-checked",on);
    if(value==="Playing" && tooShort){entry.disabled=true;entry.textContent="Playing (requires 2 hours)"}
    node.append(entry);
  };
  item("Automatic","");
  for(const name of statuses)item(name,name);
  document.body.append(node);
  const at=point||{x:opener.getBoundingClientRect().left,y:opener.getBoundingClientRect().top-node.offsetHeight-8};
  node.style.left=Math.max(8,Math.min(at.x,innerWidth-node.offsetWidth-8))+"px";
  node.style.top=Math.max(8,Math.min(at.y,innerHeight-node.offsetHeight-8))+"px";
  moveMenu={node,opener};
  node.querySelector("button").focus({preventScroll:true});
}
function moveGames(keys,value){
  const before=keys.map(key=>[key,localPrefs[key]?.status]);
  applyStatuses(keys.map(key=>[key,value]));
  picking=false;
  pickedGames.clear();
  paintPicked();
  showMoveBar((keys.length===1?realGames().find(game=>game.key===keys[0])?.name||"1 game":gameCount(keys.length))+
    (value?" moved to "+value:" set to Automatic"),buttonNode("Undo",()=>{applyStatuses(before);stopPicking()}));
  moveBarTimer=setTimeout(()=>{if(!picking)moveBar.hidden=true},8000);
}
function applyStatuses(entries){
  const keys=entries.map(([key])=>key);
  // The next game in the list takes the focus, so the keyboard stays where the sorting happens.
  const focused=document.activeElement?.closest(movable), list=focused?.closest(".rail")?".rail":"#localResults";
  const order=focused?[...focused.closest(".rail,#localResults").querySelectorAll("[data-game-key]")]:[];
  const next=order.slice(order.indexOf(focused)).find(card=>!keys.includes(card.dataset.gameKey))?.dataset.gameKey;
  for(const [key,value] of entries)saveLocal(key,"status",value);
  if(selected && keys.includes(selected.key)){
    const select=$(".game .command select");
    select.value=manualStatus(selected);
    paintSortedGame(selected);
  }
  keepListPlaces(keys,()=>{
    if(selected || !inLibrary())return nav();
    const tabs=$("#page .tabs");
    if(tabs)tabs.outerHTML=statusTabs();
    refreshLibraryFilters();
  });
  paintPicked();
  if(next)[...document.querySelectorAll(list+" [data-game-key]")].find(card=>card.dataset.gameKey===next)?.focus({preventScroll:true});
}
document.addEventListener("click",event=>{
  if(moveMenu && !moveMenu.node.contains(event.target))closeMoveMenu();
  const card=event.target.closest?.(movable);
  if(!card || !(picking || event.ctrlKey || event.metaKey || event.shiftKey))return;
  event.preventDefault();
  event.stopPropagation();
  pickCard(card,event.shiftKey);
},true);
document.addEventListener("contextmenu",event=>{
  const card=event.target.closest?.(movable);
  if(!card)return;
  event.preventDefault();
  const key=card.dataset.gameKey, box=card.getBoundingClientRect();
  // The menu key on the keyboard sends no pointer position.
  const point=event.clientX || event.clientY?{x:event.clientX,y:event.clientY}:{x:box.left+20,y:box.bottom};
  openMoveMenu(pickedGames.has(key)?[...pickedGames]:[key],card,point);
});
document.addEventListener("keydown",event=>{
  if(moveMenu){
    const entries=[...moveMenu.node.querySelectorAll("button:enabled")], at=entries.indexOf(document.activeElement);
    const to={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:-1}[event.key];
    if(event.key==="Escape" || event.key==="Tab")closeMoveMenu();
    else if(to!==undefined)entries.at(to%entries.length).focus();
    else return;
  }else if(event.key==="Escape" && picking && !modal.open)stopPicking();
  else return;
  event.preventDefault();
  event.stopPropagation();
},true);
addEventListener("resize",closeMoveMenu);
// A list that is still rolling out sends scroll events too, and must not close a menu that just opened.
document.addEventListener("wheel",event=>{if(moveMenu && !moveMenu.node.contains(event.target))closeMoveMenu()},{capture:true,passive:true});
