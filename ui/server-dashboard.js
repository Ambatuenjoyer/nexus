function setupServerDashboard(frame, refreshButton){
  const node=(tag,text)=>{
    const element=document.createElement(tag);
    if(text!==undefined)element.textContent=text;
    return element;
  };
  const card=(title,wide=false)=>{
    const section=node("section");
    section.className=wide?"serverCard serverWide":"serverCard";
    const content=node("div");
    section.append(node("h2",title),content);
    frame.append(section);
    return content;
  };
  const pinned=card("Pinned controls",true);
  const dream=card("DreamView");
  const unraid=card("Unraid");
  const devices=card("Devices");
  const scenes=card("Scenes");
  const integrations=card("Home Assistant integrations");
  const archive=card("Steam archive");
  const docker=card("Docker containers",true);
  const message=(element,text)=>element.replaceChildren(node("p",text));
  const stateLabel=state=>state==="on"?"On":state==="off"?"Off":state||"Unknown";
  const bytes=value=>{
    if(!Number.isFinite(value)||value<0)return "Unknown";
    const units=["B","KiB","MiB","GiB","TiB","PiB"];
    const power=value?Math.min(units.length-1,Math.floor(Math.log(value)/Math.log(1024))):0;
    return (value/1024**power).toLocaleString(undefined,{maximumFractionDigits:1})+" "+units[power];
  };
  const item=(name,detail)=>{
    const row=node("div");
    row.className="serverDevice";
    const title=node("div");
    title.append(node("strong",name));
    if(detail)title.append(node("p",detail));
    row.append(title);
    return row;
  };
  const button=(label,action)=>{
    const control=node("button",label);
    control.type="button";
    control.onclick=action;
    return control;
  };
  let dreamState, entityData, refreshing=false;
  const pending=new Set();
  const pins=()=>accountScope?storedAccountData("serverPins",[]):[];
  function togglePin(id){
    if(!nexusAccount || !accountScope)return;
    const saved=pins();
    storeAccountData("serverPins",saved.includes(id)?saved.filter(key=>key!==id):[...saved,id]);
    controls();
  }
  const note=node("p");
  note.setAttribute("role","status");
  const dreamRow=item("Ambient lighting","");
  const dreamControls=node("div");
  dreamControls.className="serverActions";
  dreamRow.append(dreamControls);
  dream.append(dreamRow,note);
  function pinControl(id,name,saved,origin){
    const selected=saved.includes(id);
    const pin=button(selected?"Unpin":"Pin",()=>{
      togglePin(id);
      const target=[origin,devices,scenes,dream].flatMap(section=>[...section.querySelectorAll("[data-pin]")])
        .find(el=>el.dataset.pin===id);
      target?.focus();
    });
    pin.dataset.pin=id;
    pin.setAttribute("aria-label","Pin "+name);
    pin.setAttribute("aria-pressed",String(selected));
    return pin;
  }
  function entityRow(entity,saved,origin,scene=false){
    const computer=entity.id.startsWith("binary_sensor.") && /(?:^|[_. ])pc(?:[_. ]|$)/i.test(entity.id);
    const detail=computer && ["on","off"].includes(entity.state)?(entity.state==="on"?"Online":"Offline"):stateLabel(entity.state);
    const row=item(entity.name||entity.id,scene?"Scene":detail);
    const actions=node("div");
    actions.className="serverActions";
    const allowed=entity.controllable!==false && (scene || ["on","off"].includes(entity.state));
    if(allowed){
      const action=button(scene?"Activate":entity.state==="on"?"Turn off":"Turn on",
        ()=>activateEntity(entity,scene?"activate":entity.state==="on"?"off":"on",origin));
      action.dataset.entity=entity.id;
      action.disabled=pending.has(entity.id);
      actions.append(action);
    }
    actions.append(pinControl(entity.id,entity.name||entity.id,saved,origin));
    row.append(actions);
    return row;
  }
  function controls(){
    const saved=pins();
    const deviceItems=entityData?.devices||[];
    const sceneItems=entityData?.scenes||[];
    const known=dreamState==="on"||dreamState==="off";
    const dreamButton=button(known?stateLabel(dreamState):"Unavailable",()=>setDream(dreamState==="on"?"off":"on"));
    dreamButton.id="dreamviewSwitch";
    dreamButton.setAttribute("role","switch");
    dreamButton.setAttribute("aria-label","DreamView");
    dreamButton.setAttribute("aria-checked",String(dreamState==="on"));
    dreamButton.disabled=!known||pending.has("dreamview");
    dreamControls.replaceChildren(dreamButton,pinControl("dreamview","DreamView",saved,dream));
    message(pinned,"Pin a device or scene for quick access.");
    const rows=[];
    for(const id of saved){
      if(id==="dreamview"){
        const row=item("DreamView",stateLabel(dreamState));
        const action=button(known?(dreamState==="on"?"Turn off":"Turn on"):"Unavailable",()=>setDream(dreamState==="on"?"off":"on"));
        action.disabled=!known||pending.has("dreamview");
        row.append(action,pinControl(id,"DreamView",saved,pinned));
        rows.push(row);
        continue;
      }
      const device=deviceItems.find(value=>value.id===id);
      const scene=sceneItems.find(value=>value.id===id);
      if(device||scene)rows.push(entityRow(device||scene,saved,pinned,!!scene));
      else if(entityData){
        const row=item(id,"Unavailable");
        row.append(pinControl(id,id,saved,pinned));
        rows.push(row);
      }
    }
    if(rows.length)pinned.replaceChildren(...rows);
    if(entityData){
      if(deviceItems.length)devices.replaceChildren(...deviceItems.map(entity=>entityRow(entity,saved,devices)));
      else message(devices,"No Home Assistant devices are available.");
      if(sceneItems.length)scenes.replaceChildren(...sceneItems.map(scene=>entityRow(scene,saved,scenes,true)));
      else message(scenes,"No Home Assistant scenes are available.");
    }
  }
  const haStatus=node("p");
  haStatus.setAttribute("role","status");
  frame.before(haStatus);
  haStatus.className="serverFeedback";
  async function activateEntity(entity,state,origin){
    pending.add(entity.id);
    controls();
    try{
      await accountRequest("/v1/server/home-assistant",{method:"POST",body:{id:entity.id,state}});
      await readEntities();
      haStatus.textContent=state==="activate"?"Activated "+(entity.name||entity.id)+".":"Updated "+(entity.name||entity.id)+".";
    }catch(error){haStatus.textContent=error.message}
    finally{
      pending.delete(entity.id);
      controls();
      [...origin.querySelectorAll("[data-entity]")].find(el=>el.dataset.entity===entity.id)?.focus();
    }
  }
  async function setDream(desired){
    pending.add("dreamview");
    if(desired)controls();
    note.textContent=desired?"Waiting for Home Assistant…":"Checking Home Assistant…";
    try{
      const reply=await accountRequest("/v1/server/dreamview",desired?{method:"POST",body:{state:desired}}:{});
      dreamState=reply.state;
      note.textContent=!(dreamState==="on"||dreamState==="off")?"The switch is unavailable.":
        desired && dreamState!==desired?"Home Assistant has yet to confirm the new state.":"Connected to Home Assistant";
    }catch(error){
      dreamState=null;
      note.textContent=error.status===503?"DreamView needs to be configured on the Nexus backend.":error.message;
    }finally{
      pending.delete("dreamview");
      controls();
      if(desired)dreamControls.querySelector("button")?.focus();
    }
  }
  async function readEntities(){
    try{
      entityData=await accountRequest("/v1/server/home-assistant");
      const rows=(entityData.integrations||[]).map(entry=>item(entry.name||entry.id,entry.status));
      if(rows.length)integrations.replaceChildren(...rows);
      else message(integrations,"No integrations were reported by Home Assistant.");
    }catch(error){
      entityData=null;
      for(const section of [devices,scenes,integrations])message(section,error.message);
    }
    controls();
  }
  async function readStatus(){
    try{
      const status=await accountRequest("/v1/server/status");
      if(status.unraid){
        const data=status.unraid;
        const storage=(data.storage||[]).map(disk=>{
          const row=item(disk.name,bytes(disk.used)+" used · "+bytes(disk.free)+" free");
          if(Number.isFinite(disk.total)&&disk.total>0&&Number.isFinite(disk.used)){
            const meter=node("progress");
            meter.value=disk.used;
            meter.max=disk.total;
            meter.setAttribute("aria-label",disk.name+" storage usage");
            row.append(meter);
          }
          return row;
        });
        const updated=Number.isFinite(status.updatedAt) && node("p","Updated "+new Date(status.updatedAt).toLocaleString());
        const metrics=node("section");
        metrics.className="serverTelemetry";
        const readings=Array.isArray(data.history)?data.history.slice(-60):[];
        const svgNS="http://www.w3.org/2000/svg";
        if(readings.length>1){
          const graph=document.createElementNS(svgNS,"svg");
          graph.setAttribute("viewBox","0 0 300 100");
          graph.setAttribute("role","img");
          graph.setAttribute("aria-label","Server CPU and memory usage over recent samples");
          for(const [metric,color] of [["cpu","var(--accent)"],["ram","var(--dim)"]]){
            const line=document.createElementNS(svgNS,"polyline");
            line.setAttribute("points",readings.flatMap((reading,index)=>Number.isFinite(reading[metric])?
              [(index*300/(readings.length-1))+","+(100-Math.max(0,Math.min(100,reading[metric])))]:[]).join(" "));
            line.setAttribute("fill","none");
            line.setAttribute("stroke",color);
            line.setAttribute("stroke-width","2");
            graph.append(line);
          }
          const recent=readings[readings.length-1];
          metrics.append(graph,node("p","CPU "+(recent.cpu??"—")+"% · Memory "+(recent.ram??"—")+"%"));
        }else metrics.append(node("p","Waiting for server usage samples."));
        const split=node("div"), disks=node("div");
        split.className="serverStorageSplit";
        disks.append(...storage);
        split.append(metrics,disks);
        unraid.replaceChildren(item(data.name||"Unraid",[data.version,data.array&&"Array "+data.array].filter(Boolean).join(" · ")),split,...(updated?[updated]:[]));
      }else message(unraid,"Unraid status is unavailable.");
      const containers=status.docker?.containers||[];
      if(containers.length){
        const label=node("label","Find a container");
        label.className="serverFilter";
        const filter=node("input");
        filter.type="search";
        label.append(filter);
        const list=node("div");
        const showContainers=()=>{
          const term=filter.value.trim().toLowerCase();
          const matches=containers.filter(container=>[container.name,container.image,container.state,container.health]
            .some(value=>String(value||"").toLowerCase().includes(term)));
          if(!matches.length){message(list,"No matching containers.");return}
          list.replaceChildren(...matches.map(container=>item(container.name,
            [container.image,container.status||container.state,container.health].filter(Boolean).join(" · "))));
        };
        filter.oninput=showContainers;
        docker.replaceChildren(label,list);
        showContainers();
      }else message(docker,status.docker?.available?"No containers found.":"Docker status is unavailable.");
      const games=status.archive?.games||[];
      if(games.length)archive.replaceChildren(...games.map(game=>item(game.name||"Steam app "+game.appId,
        [bytes(game.bytes),Number.isFinite(game.modifiedAt)&&new Date(game.modifiedAt).toLocaleDateString()].filter(Boolean).join(" · "))));
      else message(archive,status.archive?.available?"No Steam game backups found.":"Steam archive inventory is unavailable.");
    }catch(error){
      for(const section of [unraid,docker,archive])message(section,error.message);
    }
  }
  controls();
  async function refresh(){
    if(refreshing)return;
    if(!nexusAccount){
      for(const section of [devices,scenes,integrations,unraid,docker,archive])message(section,"Sign in to Nexus to view live server status.");
      note.textContent="Sign in to Nexus to use server controls.";
      return;
    }
    refreshing=refreshButton.disabled=true;
    try{await Promise.all([setDream(),readEntities(),readStatus()])}
    finally{refreshing=refreshButton.disabled=false}
  }
  refreshButton.onclick=refresh;
  return refresh;
}
