using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

partial class BrowserHost : Form {
    const string Home="https://launcher.nexus.example/browser.html";
    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref int value,int size);
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        int dark=1, caption=0x1c1512;
        DwmSetWindowAttribute(Handle,20,ref dark,4);
        ApplyGlass();
        DwmSetWindowAttribute(Handle,35,ref caption,4);
    }
    protected override void OnFormClosed(FormClosedEventArgs e) {
        if(pending!=null){pending.Stop();pending=null;}
        lumaStop.Cancel();
        StopCapture();
        sampleTimer.Dispose();
        activeTimer.Dispose();
        baselineTimer.Dispose();
        gameDetectionTimer.Dispose();
        libraryRefreshTimer.Dispose();
        base.OnFormClosed(e);
    }
    WebView2 shell = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer{MaxJsonLength=64*1024*1024};
    readonly Timer libraryRefreshTimer=new Timer{Interval=15*60*1000};
    async void LoadCatalog(Request request) {
        var body=test && Environment.GetEnvironmentVariable("NEXUS_TEST_STORE")!="1"?
            null:await CatalogTransport.Fetch(request.url);
        Send(new {catalogId=request.id,catalogBody=body});
    }

    readonly bool test;
    string root;
    class Request {
        public int pid {get;set;}
        public string op {get;set;}
        public string draft {get;set;}
        public string launchOptions {get;set;}
        public bool minimizeAfterLaunch {get;set;}
        public string url {get;set;}
        public string method {get;set;}
        public string authorization {get;set;}
        public string payload {get;set;}
        public int id {get;set;}
        public int[] bounds {get;set;}
        public bool fromLuma {get;set;}
    }
    [STAThread] static void Main(string[] args) {
        // The legacy Framework host rejects SystemDefault when it starts the TLS handshake.
        System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
        Application.EnableVisualStyles();
        bool reported=false;
        Application.ThreadException+=(s,e)=>{
            Log(e.Exception.ToString());
            if(trial){ReportStart("it crashed: "+e.Exception.Message);return;}
            if(reported)return;
            reported=true;
            MessageBox.Show("Something in Nexus failed: "+e.Exception.Message+"\n\nDetails are in "+LogFile,"Nexus");
        };
        bool testing=args.Length>0 && args[0]=="--test";
        if(testing){Application.Run(new BrowserHost(true));return;}
        // Helpers and games inherit this folder. In the install folder they would block an update.
        Directory.CreateDirectory(UpdateFolder);
        Environment.CurrentDirectory=UpdateFolder;
        bool updated=Array.IndexOf(args,"--updated")>=0;
        bool owner;
        using(var signal=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.AutoReset,@"Local\NexusLauncher.Restore"))
        using(var instance=new System.Threading.Mutex(true,@"Local\NexusLauncher",out owner)){
            if(!owner){signal.Set();return;}
            if(!updated && Array.IndexOf(args,"--noupdate")<0 && InstallReadyUpdate())return;
            using(var launcher=new BrowserHost(false))
            using(var restore=new Timer{Interval=200}){
                restore.Tick+=(s,e)=>{if(signal.WaitOne(0))launcher.RestoreLauncher();};
                restore.Start();
                if(updated)launcher.BeginTrial(Array.IndexOf(args,"--hidden")>=0);
                Application.Run(launcher);
            }
        }
    }
    BrowserHost(bool testing) {
        test=testing;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text="Nexus";
        Resize+=delegate { State(); };
        sampleTimer.Tick+=delegate { Sample(); };
        activeTimer.Tick+=delegate { if(capture!=null)capture.CountActive(); };
        baselineTimer.Tick+=delegate { SampleBaseline(); };
        if(!test){
            InitializeTray();
            InitializeUpdates();
            using(var process=System.Diagnostics.Process.GetCurrentProcess())currentProcessId=process.Id;
            gameDetectionTimer.Tick+=delegate { DetectRunningGame(); };
            Activated+=delegate{
                if(readyForState && backendReady)RefreshVisibleLibrary();
            };
            libraryRefreshTimer.Tick+=delegate { RefreshLibraries(false); };
        }
        Width=1440; Height=940; MinimumSize=new Size(780,520);
        BackColor=Color.FromArgb(11,13,18);
        root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Nexus",test?"Test":"Profiles");
        shell.Dock=DockStyle.Fill;
        Controls.Add(shell);
        Shown+=async delegate {
            if(!test)StartLumaPipe();
            await OpenPage();
        };
    }
    async System.Threading.Tasks.Task OpenPage(){
        try {
            await shell.EnsureCoreWebView2Async(await OpenBrowser("Library"));
            var core=shell.CoreWebView2;
            core.NavigationCompleted+=(s,e)=>{
                readyForState=e.IsSuccess;
                if(readyForState && backendReady && !test)libraryRefreshTimer.Start();
                State();
            };
            core.SetVirtualHostNameToFolderMapping("launcher.nexus.example",Path.GetFullPath(Path.Combine(Application.StartupPath,"..","ui")),CoreWebView2HostResourceAccessKind.Deny);
            core.ProcessFailed+=PageFailed;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=Home;};
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                if(e.IsUserInitiated)OpenInBrowser(e.Uri);
            };
            core.WebMessageReceived+=(s,e)=>{
                if(e.Source!=Home) return;
                try {Receive(json.Deserialize<Request>(e.WebMessageAsJson));}
                catch(Exception ex){Fail(ex.Message);}
            };
            if(test) core.NavigationCompleted+=async (s,e)=>{
                try {
                    string backend=Environment.GetEnvironmentVariable("NEXUS_TEST_BACKEND_URL");
                    if(!String.IsNullOrEmpty(backend)){
                        await shell.ExecuteScriptAsync("window.backendProbe=null; window.chrome.webview.addEventListener('message',e=>{if(e.data.nexusReply===991)window.backendProbe=e.data;});"+
                            "window.chrome.webview.postMessage({op:'nexusApi',pid:991,method:'GET',url:"+json.Serialize(backend)+ "});");
                        await WaitForPage("window.backendProbe?.status===200 && JSON.parse(window.backendProbe.body).ok===true","Unraid backend bridge");
                    }
                    await SmokeTest();
                } catch(Exception ex){Fail(ex.Message);}
            };
            core.Navigate(Home);
        } catch(Exception ex){Fail(ex.Message);}
    }
    // Overlay tools such as RivaTuner Statistics Server load a hook DLL into the browser process, which can crash it.
    // Chromium refuses these DLLs when this feature is on, but it reads the key below before its own arguments,
    // so without the key the first start would be unprotected. The key applies to all WebView2 apps of this user.
    System.Threading.Tasks.Task<CoreWebView2Environment> OpenBrowser(string profile){
        try{using(Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\EdgeWebView\BrowserExtensionPointPolicy")){}}
        catch(UnauthorizedAccessException error){Log(error.ToString());}
        catch(IOException error){Log(error.ToString());}
        return CoreWebView2Environment.CreateAsync(null,Path.Combine(root,profile),
            new CoreWebView2EnvironmentOptions("--enable-features=WinSboxDisableExtensionPoint"));
    }
    readonly List<DateTime> pageFailures=new List<DateTime>();
    void PageFailed(object sender,CoreWebView2ProcessFailedEventArgs e){
        Log("Page process failed: "+e.ProcessFailedKind+", "+e.Reason+", exit code "+e.ExitCode+", module "+e.FailureSourceModulePath+", glass "+glass);
        bool browser=e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited;
        if(browser || e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)
            BeginInvoke(new Action(()=>RestartPage(browser)));
    }
    // Brings a blank page back. Overlay tools such as RivaTuner Statistics Server hook the browser process and can end it.
    // The glass stays unless the page keeps failing.
    async void RestartPage(bool browser){
        if(IsDisposed || Disposing)return;
        readyForState=backendReady=false;
        PlaceSteam(null,null); // the new page starts on Library
        libraryRefreshTimer.Stop();
        baselineTimer.Stop();
        gameDetectionTimer.Stop();
        if(capture!=null){
            // The new page starts a new session for a game that is still running.
            int running=capture.game.Id;
            StopCapture();
            stoppedGames.Remove(running);
        }
        var now=DateTime.UtcNow;
        pageFailures.RemoveAll(time=>now-time>TimeSpan.FromMinutes(5));
        pageFailures.Add(now);
        if(pageFailures.Count>5){
            var overlay=System.Diagnostics.Process.GetProcessesByName("RTSS");
            foreach(var process in overlay)process.Dispose();
            Fail("Nexus could not keep its page open. "+(overlay.Length==0?"":"RivaTuner Statistics Server is running and can cause this. "+
                "Add msedgewebview2.exe there and set its application detection level to None. ")+
                "Then quit Nexus from the tray and open it again. Details are in "+LogFile);
            return;
        }
        try{
            if(pageFailures.Count>2)RemoveGlass();
            if(!browser){shell.Reload();return;}
            Controls.Remove(shell);
            shell.Dispose();
            shell=new WebView2{Dock=DockStyle.Fill};
            if(glass)shell.DefaultBackgroundColor=Color.Transparent;
            Controls.Add(shell);
        }catch(Exception ex){Log(ex.ToString());Fail(ex.Message);return;}
        await OpenPage();
    }
    static readonly string LogFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Nexus","error.log");
    static void Log(string text){
        try{
            Directory.CreateDirectory(Path.GetDirectoryName(LogFile));
            if(File.Exists(LogFile) && new FileInfo(LogFile).Length>1024*1024)File.Delete(LogFile);
            File.AppendAllText(LogFile,DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ")+text+Environment.NewLine);
        }catch(IOException){} catch(UnauthorizedAccessException){}
    }
    void Fail(string msg) {
        if(test) Finish(msg);
        else if(trial)ReportStart(msg);
        else MessageBox.Show(this,msg,"Nexus");
    }
    void Finish(string result) {
        File.WriteAllText(Path.Combine(Application.StartupPath,"test.txt"),result);
        BeginInvoke(new Action(Close));
    }
    void OpenInBrowser(string url) {
        if(test || !Allowed(url))return;
        try{using(System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(new Uri(url).AbsoluteUri){UseShellExecute=true})){}}
        catch(System.ComponentModel.Win32Exception error){System.Diagnostics.Debug.WriteLine(error);}
    }
    static bool Allowed(string url) {
        Uri u;
        return Uri.TryCreate(url,UriKind.Absolute,out u) && (u.Scheme=="http"||u.Scheme=="https") && u.UserInfo.Length==0;
    }
    void Send(object data) {
        // There is no page while it starts or recovers. It asks for its data again once it is back.
        try{
            var core=shell.IsDisposed?null:shell.CoreWebView2;
            if(core!=null)core.PostWebMessageAsJson(json.Serialize(data));
        }catch(InvalidOperationException error){Log(error.ToString());}
        catch(System.Runtime.InteropServices.COMException error){Log(error.ToString());}
    }
    async System.Threading.Tasks.Task WaitForPage(string condition,string stage){
        for(int i=0;i<80;i++){
            if(await shell.ExecuteScriptAsync("!!("+condition+")")=="true")return;
            await System.Threading.Tasks.Task.Delay(200);
        }
        throw new Exception(stage+" timed out");
    }
    async System.Threading.Tasks.Task SmokeTest(){
        using(var probe=System.Diagnostics.Process.GetCurrentProcess()){
            var meter=new SessionMeter(probe,1);
            await System.Threading.Tasks.Task.Delay(350);
            var sample=await System.Threading.Tasks.Task.Run(()=>meter.Read());
            if(sample[0]==null || sample[1]==null || sample[2]==null || sample[3]==null){Fail("PC sample");return;}
            File.WriteAllText(Path.Combine(Application.StartupPath,"sample-test.json"),json.Serialize(sample));
        }

        Send(new {frame=true,glass,launcher=true,maximized=false});
        await WaitForPage("!!window.launcher && !!document.querySelector('.winButtons')","Launcher start");
        if(await shell.ExecuteScriptAsync("(()=>{const a=document.querySelector('.winButtons').getBoundingClientRect(),b=document.querySelector('header').getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2)<2 && a.right<=innerWidth+1})()")!="true"){Fail("Caption alignment");return;}
        if(await shell.ExecuteScriptAsync("[...document.querySelectorAll('header nav button')].map(b=>b.textContent.trim()).join()")!="\"Library,Store,Community,Activity,My stats\""){Fail("Navigation");return;}
        for(int j=0;j<90 && await shell.ExecuteScriptAsync("typeof scanBusy==='boolean'&&!scanBusy")!="true";j++)
            await System.Threading.Tasks.Task.Delay(150);
        foreach(var game in installed.Values){
            if(game.platform!="Steam" || !File.Exists(Path.Combine(game.steamRoot,"steam.exe")))continue;
            var standard=GameStartInfo(game,null);
            var customized=GameStartInfo(game,"-window-mode borderless");
            if(standard.FileName!="steam://rungameid/"+game.steamId || customized.UseShellExecute ||
               customized.Arguments!="-applaunch "+game.steamId+" -window-mode borderless"){
                Fail("Launch argument handling");return;
            }
            break;
        }
        var report=await shell.ExecuteScriptAsync("JSON.stringify({ready:!scanBusy,clients,covers:localTitles.filter(g=>g.cover).length,history:localTitles.filter(g=>g.steamMinutes!=null).length,counts:sources.map(p=>[p,localTitles.filter(g=>g.platform===p).length]),cards:document.querySelectorAll('.localCard').length})");
        if(await shell.ExecuteScriptAsync("!scanBusy && document.querySelectorAll('.localCard').length===localTitles.length")!="true"){Fail("Scan failed "+report);return;}
        if(await shell.ExecuteScriptAsync("(()=>{const card=document.querySelector('.localCard');if(!card)return true;card.click();const ok=!!document.querySelector('.game #localLaunch')&&!modal.open;backToLibrary();return ok&&!!document.querySelector('.localCard')})()")!="true"){Fail("Game page navigation");return;}
        if(Environment.GetEnvironmentVariable("NEXUS_TEST_STEAM")=="1"){
            var saves=await SaveTest();
            if(saves!=null){Fail("Game saves: "+saves);return;}
            await SteamTest();
        }
        foreach(var state in new[]{FormWindowState.Maximized,FormWindowState.Normal,FormWindowState.Minimized}){
            await shell.ExecuteScriptAsync(state==FormWindowState.Minimized?"document.querySelector('#winMin').click()":"document.querySelector('#winMax').click()");
            await System.Threading.Tasks.Task.Delay(250);
            if(WindowState!=state){Fail("Window state "+state);return;}
        }
        Finish("PASS "+report);
    }
    void Receive(Request r) {
        if(r.op=="nexusApi"){RequestNexusBackend(r);return;}
        if(!test && r.op=="nexusTunnel"){StartNexusTunnel();return;}
        if(!test){
            if(r.op=="nexusHomeServer"){SetHomeServer(r);return;}
            if(r.op=="nexusSession"){NexusSession(r);return;}
            if(r.op=="nexusReady"){
                backendReady=true;
                libraryRefreshTimer.Start();
                baselineTimer.Start();
                SampleBaseline();
                ShowUpdateNote();
                SendUpdate();
                if(trial)FinishTrial();
                return;
            }
            if(!backendReady && !(r.op??"").StartsWith("win",StringComparison.Ordinal))return;
        }
        if(!test && r.op!=null && r.op.StartsWith("update",StringComparison.Ordinal)){UpdateCommand(r);return;}
        if(r.op=="nexusSaveFile"){RestoreNexusFile(r);return;}
        if(r.op=="nexusPickFolder"){PickNexusFolder(r);return;}
        if(r.op=="nexusFindSaves"){FindNexusSaves(r);return;}
        if(r.op=="nexusUploadFolders"){UploadNexusFolders(r);return;}
        switch(r.op){
            case "gameArt": GameArt(r.id);return;
            case "catalog": LoadCatalog(r);return;
            case "steamPlace": PlaceSteam(r.draft,r.bounds);return;
            case "steamGo": CommandSteam(r.draft,r.url);return;
            case "accounts": Accounts();return;
            case "client": OpenPlatform(r.draft);return;
            case "login": LoginSteam();return;
            case "installSteam": InstallSteam(r.id);return;
            case "steamStats": LoadSteamStats(r.id);return;
            case "unlink":
                if(File.Exists(IdentityFile)) File.Delete(IdentityFile);
                Accounts();
                if(File.Exists(OwnedFile)) File.Delete(OwnedFile);
                return;
            case "sync": SyncSteam();return;
            case "storeLogin": RunStoreAccount(r.draft,true);return;
            case "storeSync": RunStoreAccount(r.draft,false);return;
            case "storeDisconnect": DisconnectStoreAccount(r.draft);return;
            case "scan": ScanGames(true);return;
            case "libraryRefresh": RefreshLibraries(true);return;
            case "libraryVisible": if(!test)RefreshVisibleLibrary();return;
            case "pick": PickGame();return;
            case "gameFolder": OpenGameFolder(r.id);return;
            case "launch": LaunchGame(r.id,r.launchOptions,r.minimizeAfterLaunch,r.fromLuma);return;
            case "recentGames": ReadRecentGames(r);return;
        }
        if(r.op.StartsWith("win")) {WindowCommand(r.op);return;}
        if(r.op=="processes"){ListGames();return;}
        if(!test && r.op=="autoRecord"){SetGameDetection(r.pid==1);return;}
        if(r.op=="record"){StartCapture(r);return;}
        if(r.op=="stop"){StopCapture();return;}
    }
}
