// The standalone preview stays offline. The Windows launcher works without the server and syncs when signed in.
let nexusAccount, accountScope, syncTimer, syncInterval, syncWork;
let nexusOffline="Sign in to sync.", resumeTimer, resumeWork, resumeAttempts=0, signingIn=false;
// True while Windows keeps a session for the next start, even if the server is away.
let nexusRemembered=false;
let libraryBaseline, archiveSent=false, inventorySnapshot;
// Limits of one upload in server/server.py, with room for the surrounding JSON.
const uploadLimit={sessions:5000,bytes:8*1024*1024-1024};
const nexusReplies=new Map();
let nexusRequestId=0;
function sendNexusNative(send,url,options,restore=null){
  return new Promise((resolve,reject)=>{
    const pid=++nexusRequestId;
    const timer=setTimeout(()=>{nexusReplies.delete(pid);reject(new Error("Request timed out"))},options?.operation==="nexusUploadFolders"?1800000:
      restore||options?.operation||url?.includes("/v1/files")?300000:17000);
    nexusReplies.set(pid,message=>{
      clearTimeout(timer);
      if(!message.status){reject(new Error("Backend unreachable"));return}
      resolve({status:message.status,ok:message.status>=200 && message.status<300,json:async()=>JSON.parse(message.body)});
    });
    if(restore)send("nexusSaveFile",{pid,draft:restore.name,payload:restore.content,url:restore.folder,id:restore.installed});
    else send(options.operation||"nexusApi",{pid,url,id:options.id,method:options.method,authorization:options.token,payload:options.body&&JSON.stringify(options.body)});
  });
}
function completeNexusRequest(message){
  const settle=nexusReplies.get(message.nexusReply);
  nexusReplies.delete(message.nexusReply);
  settle?.(message);
}
const syncFields=["fav","note","status","rating"];
const syncKey=key=>typeof key==="string" && !/[\\/]/.test(key) && !["__proto__","constructor","prototype"].includes(key);
const libraryGameKey=key=>typeof key==="string" && /^[a-zA-Z0-9_.: -]{1,256}$/.test(key) && syncKey(key);
const collectionKey=key=>typeof key==="string" && key.trim() && key.length<=120 && !["__proto__","constructor","prototype"].includes(key);
const storedAccountData=(suffix,fallback)=>{
  try{return JSON.parse(localStorage.getItem(accountScope+suffix))??fallback}catch{return fallback}
};
function storeAccountData(suffix,value){
  localStorage.setItem(accountScope+suffix,JSON.stringify(value));
}
async function nexusRequest(endpoint,path,{method="GET",token,body}={}){
  let response;
  try{
    response=window.nexusTransport ? await window.nexusTransport(endpoint+path,{method,token,body}) : await fetch(endpoint+path,{
      method,redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000),
      headers:{...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
  }catch{throw new Error("Cannot reach the server. Check the URL, HTTPS certificate, and network.")}
  if(!response.ok){
    const messages={400:"Check the values you entered.",401:"Credentials or setup token were rejected.",403:"The server denied access.",404:"The Nexus API was not found at this URL.",409:"That username or device is already registered.",413:"The backup exceeds the server limit.",429:"Too many attempts. Try again shortly."};
    const error=new Error(messages[response.status]||"The Nexus server returned HTTP "+response.status+".");
    error.status=response.status;
    throw error;
  }
  try{return await response.json()}catch{throw new Error("The URL did not return a Nexus API response.")}
}
const accountRequest=(path,options={})=>nexusRequest(nexusAccount.endpoint,path,{...options,token:nexusAccount.token});
// Finding saves is on unless it was turned off for this game or everywhere. A chosen folder replaces it.
const findsSaves=key=>prefs.autoSaves!==false && !localPrefs[key]?.cloudSaveOff && !localPrefs[key]?.cloudSaveFolder;
function queueCloudFolders(session,everything=false){
  if(!accountScope || typeof session.id!=="string")return;
  const game=localPrefs[session.id];
  if(!game?.cloudSaveFolder && !game?.cloudScreenshotFolder && !findsSaves(session.id))return;
  const jobs=storedAccountData("cloudJobs",[]);
  const previous=jobs.find(job=>job.key===session.id);
  const since=game?.cloudBackedUp && !everything?Math.max(0,session.start-2000):0;
  if(previous){previous.latest=session.start;previous.since=Math.min(previous.since,since)}
  else jobs.push({key:session.id,game:(session.name||"Game").slice(0,120),since,latest:session.start});
  storeAccountData("cloudJobs",jobs);
  cloudRetries.delete(session.id);
  scheduleNexusSync();
}
// A failed backup waits longer each time, up to an hour, and does not hold up other games.
const cloudRetries=new Map();
function retryCloudLater(key){
  const wait=Math.min(3600000,(cloudRetries.get(key)?.wait||30000)*2);
  cloudRetries.set(key,{wait,at:Date.now()+wait});
}
async function syncCloudFolders(account){
  if(!window.nexusUploadFolders)return;
  let problem, maxFile;
  for(const job of storedAccountData("cloudJobs",[])){
    if(cloudRetries.get(job.key)?.at>Date.now()){problem||=cloudRetries.get(job.key).problem;continue}
    const game=localPrefs[job.key];
    const folders={...(game?.cloudSaveFolder?{save:game.cloudSaveFolder}:{}),
      ...(game?.cloudScreenshotFolder?{screenshot:game.cloudScreenshotFolder}:{})};
    const automatic=findsSaves(job.key);
    if(automatic || Object.keys(folders).length){
      // Windows looks for the saves of installed games only. The scan may still be running.
      if(automatic && !localTitles.some(title=>title.key===job.key && title.id))continue;
      // Earlier servers take 5 MiB and do not say so.
      maxFile??=(await accountRequest("/v1/files")).maxFile||5*1024*1024;
      const response=await window.nexusUploadFolders(account.endpoint+"/v1/files",account.token,
        {key:job.key,game:job.game,since:job.since,automatic,maxFile,folders});
      if(response.status===401){
        const error=new Error("Your session expired.");
        error.status=401;
        throw error;
      }
      if(!response.ok){
        retryCloudLater(job.key);
        problem=cloudRetries.get(job.key).problem=response.status===413?"Automatic file backup paused. The account storage limit was reached.":
          response.status===424?"Automatic file backup is waiting for the list of save folders.":"Automatic file backup is queued for retry.";
        continue;
      }
      const {uploaded,skipped,found}=await response.json();
      cloudRetries.delete(job.key);
      if(uploaded || found){
        (localPrefs[job.key] ||= {}).cloudBackedUp=true;
        persistAccountLibrary();
      }
      storeAccountData("cloudLastRun",{game:job.game,uploaded,skipped,at:Date.now()});
    }
    storeAccountData("cloudJobs",storedAccountData("cloudJobs",[]).filter(saved=>saved.key!==job.key || saved.latest!==job.latest));
  }
  if(problem)throw new Error(problem);
}
async function openCloudFiles(){
  if(!nexusAccount)return openNexusLogin();
  show('<h2>Cloud files</h2><p>Back up a game save or upload a PNG or JPEG screenshot. For a restore, choose the game’s save folder.</p>'+
    '<form id="cloudUpload"><label class="setting">Game <input name="game" maxlength="120" required></label>'+
    '<label class="setting">Type <select name="kind"><option value="save">Game save</option><option value="screenshot">Screenshot</option></select></label>'+
    '<label class="setting">File <input name="file" type="file" required></label>'+
    '<button type="submit">Upload</button><p role="status"></p></form><p id="cloudAutomaticStatus"></p><div id="cloudFiles"></div>');
  const lastRun=storedAccountData("cloudLastRun",null);
  const queued=storedAccountData("cloudJobs",[]).length;
  $("#cloudAutomaticStatus").textContent=queued?queued+" game backup"+(queued===1?" is":"s are")+" queued.":
    lastRun?"Last automatic backup: "+(lastRun.game?lastRun.game+", ":"")+lastRun.uploaded+" files checked, "+lastRun.skipped+" skipped.":
    prefs.autoSaves===false?"Automatic save backup is off. Turn it on in Settings > Library, or choose folders under a game’s Properties.":
    "Saves are backed up when you close a game that Nexus recorded. See what it found under the game’s Properties.";
  const form=$("#cloudUpload"), list=$("#cloudFiles"), status=form.querySelector("[role=status]");
  let maxFile=5*1024*1024;
  const load=async()=>{
    const reply=await accountRequest("/v1/files"), {files}=reply;
    maxFile=reply.maxFile||maxFile;
    const games=new Map();
    for(const file of files)games.set(file.game,[...(games.get(file.game)||[]),file]);
    const row=file=>{
      const row=document.createElement("li"), button=document.createElement("button");
      // Two slots often hold files with the same name, so the folder and the time tell them apart.
      const folder=(file.folder||"").split("/").slice(1).slice(-2).join("/");
      row.textContent=(folder?folder+"/":"")+file.name+" · "+Math.ceil(file.size/1024)+" KiB"+
        (file.created?" · "+new Date(file.created*1000).toLocaleString():"")+" ";
      button.textContent=file.kind==="save" && window.nexusRestoreFile?"Restore save…":"Download";
      button.onclick=async()=>{
        button.disabled=true;
        try{
          const item=await accountRequest("/v1/files/"+encodeURIComponent(file.id));
          if(file.kind==="save" && window.nexusRestoreFile){
            const installed=localTitles.find(title=>title.id && title.name.slice(0,120)===file.game)?.id;
            const result=await window.nexusRestoreFile({...item,folder:file.folder||undefined,installed});
            if(!result.ok)throw new Error("Could not write the save to that folder.");
            status.textContent=result.status===204?"Restore cancelled.":"Game save restored.";
            return;
          }
          const bytes=Uint8Array.from(atob(item.content),char=>char.charCodeAt(0));
          const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));
          const link=document.createElement("a");
          link.href=url;
          link.download=item.name;
          link.click();
          setTimeout(()=>URL.revokeObjectURL(url),5000);
        }catch(error){status.textContent=error.message}
        finally{button.disabled=false}
      };
      row.append(button);
      return row;
    };
    list.replaceChildren(...[...games].map(([name,saved])=>{
      const group=document.createElement("details"), title=document.createElement("summary"), rows=document.createElement("ul");
      title.textContent=name+" · "+saved.length+(saved.length===1?" file":" files");
      rows.append(...saved.map(row));
      group.open=games.size===1;
      group.append(title,rows);
      return group;
    }));
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const file=form.elements.file.files[0], submit=form.querySelector("button");
    if(!file || !file.size || file.size>maxFile){status.textContent="Choose a file up to "+maxFile/1048576+" MiB.";return}
    submit.disabled=true;
    try{
      const content=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(",",2)[1]);
        reader.onerror=()=>reject(new Error("Could not read the file."));
        reader.readAsDataURL(file);
      });
      await accountRequest("/v1/files",{method:"POST",body:{
        kind:form.elements.kind.value,game:form.elements.game.value.trim(),name:file.name,content
      }});
      form.elements.file.value="";
      status.textContent="File saved on Unraid.";
      await load();
    }catch(error){status.textContent=error.message}
    finally{submit.disabled=false}
  };
  try{await load()}catch(error){status.textContent=error.message}
}
async function findNexusServer(form){
  const field=form.elements.endpoint, initial=field.value;
  const status=form.querySelector("[role=status]");
  const local="http://127.0.0.1:18086";
  status.textContent="Looking for your Nexus server…";
  for(const endpoint of [...new Set([local,initial].filter(Boolean))]){
    try{
      if((await nexusRequest(endpoint.replace(/\/$/,""),"/healthz")).ok){
        if(form.isConnected && field.value===initial){field.value=endpoint;status.textContent="Server found. Sign in to continue."}
        return;
      }
    }catch{}
  }
  window.nexusStartTunnel();
  for(let i=0;i<5 && form.isConnected && field.value===initial;i++){
    await new Promise(resolve=>setTimeout(resolve,700));
    try{
      if((await nexusRequest(local,"/healthz")).ok && field.value===initial){
        field.value=local;
        status.textContent="Unraid server found through SSH. Sign in to continue.";
        return;
      }
    }catch{}
  }
  if(form.isConnected && field.value===initial)status.textContent="No server found. Enter its HTTPS URL, or set your home server in Settings > Server.";
}
// The address is saved by the Windows launcher on this PC only.
function homeServerSettings(){
  setTimeout(async()=>{
    const form=$("#homeServer");
    if(!form)return;
    const field=form.elements.address, status=form.querySelector("[role=status]");
    const ask=async body=>{
      const reply=await window.nexusHomeServer(body);
      if(!reply.ok)throw new Error(reply.status===400?"Enter an IP address or a name, such as tower.local.":"Windows could not save the address.");
      return (await reply.json()).address||"";
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      try{
        field.value=await ask({address:field.value});
        status.textContent=field.value?"Saved. Nexus connects in the background.":"Removed.";
        resumeNexusSession();
      }catch(error){status.textContent=error.message}
    };
    try{field.value=await ask()}catch(error){status.textContent=error.message}
  });
  return '<form id="homeServer"><label class="setting">Home server address <input name="address" autocomplete="off" spellcheck="false" placeholder="IP address or name"></label>'+
    '<p>Nexus reaches your server at this address through SSH. It is saved on this PC only.</p><button class="primary">Save</button><p role="status"></p></form>';
}
// Opens the signed-in account's data on this PC. This never needs the server.
function openAccountData(endpoint,username){
  const scope=JSON.stringify([endpoint,username]);
  if(accountScope==="nexusAccount:"+scope+":")return;
  if(accountScope && currentPC)throw new Error("Stop the current recording before switching accounts.");
  const first=!prefs.nexusMigrationOwner;
  const sameEndpoint=prefs.activityBackupEndpoint?.replace(/\/$/,"")===endpoint;
  prefs.nexusMigrationOwner ||= scope;
  prefs.nexusUsername=username;
  prefs.activityBackupEndpoint=endpoint;
  accountScope="nexusAccount:"+scope+":";
  const accountDevice=storedAccountData("device",null) ||
    (first && sameEndpoint ? prefs.activityBackupId : null) || crypto.randomUUID();
  const gamesOnDevice=storedAccountData("games",first?localPrefs:{});
  historyPC=storedAccountData("activity",first?historyPC:[]);
  prefs.railCollections=storedAccountData("collections",first?(prefs.railCollections||[]):[]);
  if(gamesOnDevice!==localPrefs){
    for(const key of Object.keys(localPrefs))delete localPrefs[key];
    Object.assign(localPrefs,gamesOnDevice);
  }
  libraryBaseline=storedAccountData("mirror",null);
  archiveSent=false;
  inventorySnapshot="";
  storeAccountData("device",accountDevice);
  save();
  persistAccountLibrary();
  saveHistory();
}
function openSavedAccountData(){
  if(!prefs.nexusMigrationOwner || !prefs.nexusUsername || !prefs.activityBackupEndpoint)return;
  // A full or damaged browser store must not keep the library closed.
  try{openAccountData(prefs.activityBackupEndpoint,prefs.nexusUsername)}catch(error){console.error(error)}
}
function setNexusStatus(text){
  nexusOffline=text;
  for(const status of document.querySelectorAll("#nexusSyncStatus,#nexusConnectionStatus"))status.textContent=backupStatus();
  refreshAccountViews();
}
// Ends the session on this PC. The library and recordings stay and sync after the next sign-in.
async function signOutNexus(){
  nexusAccount=null;
  nexusRemembered=false;
  clearTimeout(resumeTimer);
  clearTimeout(syncTimer);
  clearInterval(syncInterval);
  setNexusStatus("Signed out. Your library stays on this PC.");
  try{await window.nexusSession?.({})}
  catch{setNexusStatus("Signed out, but Windows could not delete the saved session. Sign out again before you close Nexus.");nexusRemembered=true;refreshAccountViews()}
}
// Signs in with the remembered session in the background and keeps retrying while the server is away.
function resumeNexusSession(){
  clearTimeout(resumeTimer);
  if(nexusAccount || resumeWork || !window.nexusSession)return resumeWork;
  resumeWork=(async()=>{
    let saved;
    try{saved=await window.nexusSession()}
    catch(error){setNexusStatus(error.message+" Sign in to sync.");return}
    if(!saved || saved.username!==prefs.nexusUsername || saved.endpoint!==prefs.activityBackupEndpoint){
      setNexusStatus("Sign in to sync.");
      return;
    }
    nexusRemembered=true;
    try{
      await connectAccount(saved.endpoint,saved,true);
      if(nexusAccount && modal.open && $("#nexusLogin"))modal.close();
    }catch(error){
      if(!nexusRemembered)return;
      if(error.status===401){
        nexusRemembered=false;
        await window.nexusSession({}).catch(()=>{});
        setNexusStatus("Your session expired. Sign in to sync.");
        return;
      }
      setNexusStatus((error.status?error.message:"Server offline.")+" Changes stay on this PC and sync when it is back.");
      if(saved.endpoint.startsWith("http://127.0.0.1:"))window.nexusStartTunnel?.();
      resumeTimer=setTimeout(resumeNexusSession,resumeAttempts++?30000:3000);
    }
  })().finally(()=>{resumeWork=null});
  return resumeWork;
}
function openNexusLogin(){
  if(nexusAccount)return;
  show('<h2>Connect to Nexus</h2><p>Sign in to your Unraid backend to sync. Your library works without it.</p>'+
    '<form id="nexusLogin">'+
    '<label class="setting">Server URL <input name="endpoint" type="url" required placeholder="https://nexus.example.com"></label>'+
    '<label class="setting">Username <input name="username" required autocomplete="username"></label>'+
    '<label class="setting">Password <input name="password" type="password" required autocomplete="current-password"></label>'+
    '<label class="setting">Remember me on this PC <input type="checkbox" name="remember"></label>'+
    '<div class="storeConnectionActions"><button type="button" data-test-url>Test connection</button>'+
    '<button type="submit" class="primary" value="login">Sign in</button>'+
    '<button type="submit" value="register">Create account</button></div><p role="status"></p></form>');
  const form=$("#nexusLogin");
  form.elements.endpoint.value=prefs.activityBackupEndpoint||"";
  form.elements.username.value=prefs.nexusUsername||"";
  if(window.nexusStartTunnel)findNexusServer(form);
  const run=async action=>{
    const status=form.querySelector("[role=status]");
    const buttons=[...form.querySelectorAll("button")];
    buttons.forEach(button=>button.disabled=true);
    signingIn=action!=="test";
    try{
      status.textContent=action==="test"?"Testing connection…":"Connecting…";
      const url=new URL(form.elements.endpoint.value);
      const localTunnel=url.protocol==="http:" && url.hostname==="127.0.0.1" && !!url.port;
      if((url.protocol!=="https:" && !localTunnel) || url.username || url.password || url.search || url.hash)
        throw new Error("Enter an HTTPS server URL or a local SSH tunnel URL such as http://127.0.0.1:18086.");
      const endpoint=url.href.replace(/\/$/,"");
      if(action==="test"){
        const reply=await nexusRequest(endpoint,"/healthz");
        if(reply.ok!==true)throw new Error("This endpoint did not identify itself as the Nexus backend.");
        status.textContent="Server reachable.";
        return;
      }
      const reply=await nexusRequest(endpoint,"/v1/auth/"+action,{method:"POST",body:{
        username:form.elements.username.value.trim(),password:form.elements.password.value
      }});
      if(!reply.token || !reply.username)throw new Error("The backend did not return an account session.");
      await connectAccount(endpoint,reply);
      if(window.nexusSession){
        try{await window.nexusSession(form.elements.remember.checked?{endpoint,username:reply.username,token:reply.token}:{});nexusRemembered=form.elements.remember.checked}
        catch(error){alert(error.message)}
      }
      form.reset();
      if(form.isConnected){modal.close();modal.replaceChildren()}
    }catch(error){status.textContent=error instanceof TypeError?"Enter a valid HTTPS server URL.":error.message}
    finally{signingIn=false;buttons.forEach(button=>button.disabled=false)}
  };
  form.querySelector("[data-test-url]").onclick=()=>run("test");
  form.onsubmit=e=>{e.preventDefault();run(e.submitter?.value||"login")};
}
async function connectAccount(endpoint,reply,resuming=false){
  // Verify authentication before selecting any account-specific Windows data.
  await nexusRequest(endpoint,"/v1/library",{token:reply.token});
  // A manual sign-in takes priority over the background one.
  if(resuming && (nexusAccount || signingIn || !nexusRemembered)){
    if(!nexusAccount && nexusRemembered)resumeTimer=setTimeout(resumeNexusSession,30000);
    return;
  }
  const previousScope=accountScope;
  openAccountData(endpoint,reply.username);
  clearTimeout(resumeTimer);
  resumeAttempts=0;
  nexusAccount={endpoint,token:reply.token,device:storedAccountData("device",null),status:"Waiting for sync",
    lastBackup:storedAccountData("lastUpload",storedAccountData("lastBackup",null))};
  setNexusStatus("Sign in to sync.");
  clearInterval(syncInterval);
  syncInterval=setInterval(()=>syncNexus(),30000);
  scheduleNexusSync();
  if(window.launcher){
    if(previousScope && previousScope!==accountScope){resetStatsProfile();go("Library")}
    else if(area==="My stats" && !selected)statsPage();
    else if(area==="Activity" && !selected)secondary();
  }
}
function persistAccountLibrary(){
  if(!accountScope)return;
  try{
    storeAccountData("games",localPrefs);
    storeAccountData("collections",prefs.railCollections||[]);
    return true;
  }catch{return false}
}
function localSyncLibrary(){
  const games=Object.create(null),collections=Object.create(null);
  for(const [key,record] of Object.entries(localPrefs)){
    if(!libraryGameKey(key))continue;
    const fields=Object.fromEntries(syncFields.filter(field=>record[field]!==undefined).map(field=>[field,record[field]]));
    if(typeof fields.rating==="string")fields.rating=(parseInt(fields.rating,10)||0)*10;
    if(Object.keys(fields).length)games[key]=fields;
  }
  for(const collection of prefs.railCollections||[]){
    if(collectionKey(collection.name))collections[collection.name]=collection;
  }
  return {games,collections};
}
const sameSyncValue=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
function libraryChanges(before,after,remote){
  const games=Object.create(null),collections=Object.create(null);
  for(const key of new Set([...Object.keys(before?.games||{}),...Object.keys(after.games)])){
    for(const field of syncFields){
      const value=after.games[key]?.[field];
      if((!before && remote?.games?.[key]?.[field]!==undefined) || sameSyncValue(before?.games?.[key]?.[field],value))continue;
      (games[key] ||= Object.create(null))[field]=value??null;
    }
  }
  for(const name of new Set([...Object.keys(before?.collections||{}),...Object.keys(after.collections)])){
    const value=after.collections[name];
    if((!before && remote?.collections?.[name]!==undefined) || sameSyncValue(before?.collections?.[name],value))continue;
    collections[name]=value??null;
  }
  return {games,collections};
}
function applySyncedLibrary(remote,sent){
  const current=localSyncLibrary();
  for(const key of new Set([...Object.keys(sent.games),...Object.keys(remote.games)])){
    if(!libraryGameKey(key))continue;
    for(const field of syncFields){
      if(!sameSyncValue(current.games[key]?.[field],sent.games[key]?.[field]))continue;
      const value=remote.games[key]?.[field];
      if(value===undefined){if(localPrefs[key])delete localPrefs[key][field]}
      else (localPrefs[key] ||= {})[field]=field==="rating"?(value ? value/10+" / 10":"Unrated"):value;
    }
  }
  const collections=new Map(Object.entries(current.collections));
  for(const name of new Set([...Object.keys(sent.collections),...Object.keys(remote.collections)])){
    if(!collectionKey(name) || !sameSyncValue(current.collections[name],sent.collections[name]))continue;
    if(remote.collections[name])collections.set(name,remote.collections[name]);
    else collections.delete(name);
  }
  prefs.railCollections=[...collections.values()];
  libraryBaseline=remote;
  storeAccountData("mirror",remote);
  persistAccountLibrary();
  if(!sameSyncValue(current,localSyncLibrary())){
    if(!selected && area==="Library")refreshLibraryFilters();
    else nav();
  }
}
async function portableRecording(session){
  if(typeof session.id!=="string" || syncKey(session.id))return session;
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(session.id)));
  return {...session,id:"local:"+Array.from(digest,n=>n.toString(16).padStart(2,"0")).join("")};
}
// Sends sessions the server has not confirmed, and all of them once per start in case the server lost some.
async function backUpSessions(account){
  const pending=historyPC.filter(session=>!session.restoredFrom && (!archiveSent || !sessionBackedUp(session)));
  let batch=[],bytes=0;
  const send=async()=>{
    const startedAt=Date.now();
    const reply=await accountRequest("/v1/clients/"+account.device+"/activity",{method:"PUT",body:{sessions:batch.map(entry=>entry.copy)}});
    if(!Number.isSafeInteger(reply.sessions))throw new Error("The server did not confirm the backup.");
    // A recording can go on or finish during the upload, so confirm only what was sent.
    for(const {session,copy} of batch)session.backedUp={elapsed:copy.elapsed,done:!!copy.done};
    batch=[];
    bytes=0;
    saveHistory();
    account.lastBackup=startedAt;
    try{storeAccountData("lastUpload",startedAt)}catch{}
  };
  for(const session of pending){
    const {backedUp,...saved}=structuredClone(session);
    const copy=await portableRecording(saved);
    const size=new TextEncoder().encode(JSON.stringify(copy)).length+1;
    if(batch.length && (batch.length>=uploadLimit.sessions || bytes+size>uploadLimit.bytes))await send();
    batch.push({session,copy});
    bytes+=size;
  }
  if(batch.length)await send();
  archiveSent=true;
}
function scheduleNexusSync(){
  if(!nexusAccount)return;
  clearTimeout(syncTimer);
  syncTimer=setTimeout(()=>syncNexus(),1800);
}
function syncNexus(){
  if(!nexusAccount || syncWork)return syncWork;
  syncWork=(async()=>{
    const account=nexusAccount;
    try{
      const sent=localSyncLibrary();
      let remote=await accountRequest("/v1/library");
      const patch=libraryChanges(libraryBaseline,sent,remote);
      if(Object.keys(patch.games).length || Object.keys(patch.collections).length)
        remote=await accountRequest("/v1/library",{method:"PATCH",body:patch});
      applySyncedLibrary(remote,sent);
      const inventory=realGames().filter(game=>game.id && libraryGameKey(game.key)).slice(0,4000).map(game=>({
        id:game.key,name:game.name.slice(0,256),lastPlayed:Math.trunc(Math.max(game.lastPlayed||0,game.launched||0,game.recorded||0))||null
      }));
      const device={name:window.nexusDeviceName||"Windows PC",inventory};
      const deviceSnapshot=JSON.stringify(device);
      if(deviceSnapshot!==inventorySnapshot){
        await accountRequest("/v1/clients/"+account.device+"/device",{method:"PUT",body:device});
        inventorySnapshot=deviceSnapshot;
      }
      await backUpSessions(account);
      await refreshStatsProfile();
      await syncCloudFolders(account);
      account.status="Up to date";
    }catch(error){
      account.status=error.message;
      if(error.status===401){
        await window.nexusSession?.({}).catch(()=>{});
        nexusAccount=null;
        nexusRemembered=false;
        clearInterval(syncInterval);
        nexusOffline="Your session expired. Sign in to sync.";
      }
    }finally{
      syncWork=null;
      setNexusStatus(nexusOffline);
    }
  })();
  return syncWork;
}
function backupStatus(){
  if(!nexusAccount)return nexusOffline;
  return nexusAccount.status+" · "+(nexusAccount.lastBackup ?
    "Last successful backup "+new Date(nexusAccount.lastBackup).toLocaleString() : "No backup confirmed yet");
}
function safeRestoredSession(s){
  const numeric=n=>typeof n==="number" && Number.isFinite(n);
  const vector=row=>Array.isArray(row) && row.length===8 && row.every(n=>n===null||numeric(n));
  if(!s || !(syncKey(s.id)||Number.isSafeInteger(s.id)) || !Number.isSafeInteger(s.start) || s.start<0 ||
    !numeric(s.elapsed) || s.elapsed<0 || !Array.isArray(s.points) || !s.points.every(vector) ||
    !Array.isArray(s.values) || s.values.length!==8 ||
    !s.values.every(v=>v && numeric(v.n) && numeric(v.sum) && numeric(v.peak)))return null;
  return {id:s.id,name:typeof s.name==="string"?s.name.slice(0,512):"",start:s.start,elapsed:s.elapsed,done:s.done===true,
    ...(numeric(s.active)&&s.active>=0?{active:Math.min(s.active,s.elapsed)}:{}),
    ...(Number.isFinite(s.averageFPS)&&s.averageFPS>0?{averageFPS:s.averageFPS}:{}),
    points:s.points.slice(-120),values:s.values.map(({n,sum,peak})=>({n,sum,peak})),
    ...(Array.isArray(s.sampleTimes)&&s.sampleTimes.every(numeric)?{sampleTimes:s.sampleTimes.slice(-120)}:{})};
}
async function openActivityBackup(){
  if(!nexusAccount)return openNexusLogin();
  show('<h2>Sync and restore</h2><p id="nexusSyncStatus" role="status"></p>'+
    '<button id="syncNow">Sync now</button><h3>Saved sessions by PC</h3>'+
    '<label class="setting">PC <select id="backupDevice"></select></label>'+
    '<button id="browseBackup" disabled>Browse sessions</button><div id="backupSessions"></div>'+
    '<details><summary>Installed games on this PC</summary><ul id="backupInventory"></ul></details>');
  $("#nexusSyncStatus").textContent=backupStatus();
  $("#syncNow").onclick=()=>{ $("#nexusSyncStatus").textContent="Syncing…";syncNexus(); };
  const listing=$("#backupSessions"), picker=$("#backupDevice"), browse=$("#browseBackup");
  const inventory=$("#backupInventory");
  try{
    const {devices}=await accountRequest("/v1/devices");
    for(const device of devices)picker.add(new Option((device.name||device.id)+" · "+device.activity+" sessions",device.id));
    browse.disabled=!devices.length;
    const showInventory=()=>{
      const games=devices.find(device=>device.id===picker.value)?.inventory||[];
      inventory.replaceChildren(...(games.length?games:[{name:"No installation inventory yet."}]).map(game=>{
        const row=document.createElement("li");
        row.textContent=game.name+(game.lastPlayed?" · "+new Date(game.lastPlayed).toLocaleDateString():"");
        return row;
      }));
    };
    picker.onchange=()=>{listing.replaceChildren();showInventory()};
    showInventory();
  }catch(error){listing.textContent=error.message}
  browse.onclick=async()=>{
    browse.disabled=true;
    listing.textContent="Loading sessions…";
    const device=picker.value;
    try{
      const {sessions}=await accountRequest("/v1/clients/"+encodeURIComponent(device)+"/activity");
      const restored=sessions.map(safeRestoredSession).filter(Boolean);
      const rows=document.createElement("ul");
      for(const session of restored){
        const row=document.createElement("li");
        row.textContent=(session.name||"Game")+" · "+new Date(session.start).toLocaleString()+" · "+formatPlaytime(session.elapsed)+" open"+
          (activeSeconds(session)===null?"":" · "+formatPlaytime(session.active)+" active play");
        rows.append(row);
      }
      const restore=document.createElement("button");
      restore.textContent="Restore "+restored.length+(restored.length===1?" session":" sessions")+" to this PC";
      restore.disabled=!restored.length;
      restore.onclick=()=>{
        const id=s=>JSON.stringify([s.id,s.start]);
        const combined=new Map(historyPC.map(s=>[id(s),s]));
        let count=0;
        for(const session of restored){
          if(!combined.has(id(session))){combined.set(id(session),{...session,restoredFrom:device});count++}
        }
        historyPC=[...combined.values()].sort((a,b)=>b.start-a.start);
        persistPC();
        refreshActivity();
        refreshPC();
        listing.textContent=count+(count===1?" session":" sessions")+" restored.";
      };
      listing.replaceChildren(restore,rows);
    }catch(error){listing.textContent=error.message}
    finally{browse.disabled=false}
  };
}
