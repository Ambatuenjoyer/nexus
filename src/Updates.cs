using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

// Finds, downloads and checks new versions. Updater.cs puts them in place while Nexus is closed.
partial class BrowserHost {
    // github.com/Ambatuenjoyer/nexus by its number, which stays the same when the account or repository is renamed.
    // A name could be taken over by someone else after a rename.
    const string UpdateRepository="1514865054";
    const string UpdateAsset="Nexus-Setup.exe";
    static readonly string AppFolder=Path.GetFullPath(Path.Combine(Application.StartupPath,".."));
    static readonly string NextFolder=Path.Combine(AppFolder,"next");
    static readonly string UpdateFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Nexus","Update");
    static readonly int Build=Assembly.GetExecutingAssembly().GetName().Version.Build;
    // Copies that were unpacked or built by hand do not update themselves.
    static readonly bool Installed=Build>0 && File.Exists(Path.Combine(AppFolder,"unins000.exe"));
    // check-update.ps1 serves test releases from this PC. No other address is accepted.
    static readonly string TestFeed=LoopbackFeed();
    static string LoopbackFeed(){
        Uri url;
        return Uri.TryCreate(Environment.GetEnvironmentVariable("NEXUS_UPDATE_TEST"),UriKind.Absolute,out url) &&
            url.Scheme=="http" && url.Host=="127.0.0.1"?url.GetLeftPart(UriPartial.Authority):null;
    }
    static string UpdateFile(string name){return Path.Combine(UpdateFolder,name);}

    static int BuildIn(string folder){
        var exe=Path.Combine(folder,"bin","Nexus Launcher.exe");
        return File.Exists(exe) && File.Exists(Path.Combine(folder,"ui","browser.html"))?FileVersionInfo.GetVersionInfo(exe).FileBuildPart:0;
    }
    static bool FailedBefore(int build){
        try{return File.Exists(UpdateFile("failed.txt")) && File.ReadAllLines(UpdateFile("failed.txt")).Contains(build.ToString());}
        catch(IOException){return false;}
    }
    // The build waiting in the next folder, or 0.
    static int ReadyBuild(){
        if(!Installed)return 0;
        int build=BuildIn(NextFolder);
        return build>Build && !FailedBefore(build)?build:0;
    }
    static bool StartUpdater(string mode,int build,bool hidden){
        try{
            Directory.CreateDirectory(UpdateFolder);
            var updater=UpdateFile("Nexus Updater.exe");
            File.Copy(Path.Combine(Application.StartupPath,"Nexus Updater.exe"),updater,true);
            using(var self=Process.GetCurrentProcess())
            using(Process.Start(new ProcessStartInfo(updater,mode+" \""+AppFolder+"\" "+self.Id+" "+build+" "+Build+(hidden?" --hidden":"")){
                UseShellExecute=false,WorkingDirectory=UpdateFolder
            })){}
            return true;
        }catch(Exception e){Debug.WriteLine(e);return false;}
    }
    static bool InstallReadyUpdate(){
        int build=ReadyBuild();
        return build>0 && StartUpdater("install",build,false);
    }

    // The first start of a new version. The updater goes back unless this reports "ok".
    static bool trial;
    bool startHidden;
    static void ReportStart(string result){
        try{
            File.WriteAllText(UpdateFile("started.tmp"),result);
            File.Move(UpdateFile("started.tmp"),UpdateFile("started.txt"));
        }catch(IOException){}
    }
    void BeginTrial(bool hidden){
        trial=true;
        startHidden=hidden;
        if(hidden)WindowState=FormWindowState.Minimized;
    }
    async void FinishTrial(){
        await Task.Delay(TestFeed==null?10000:3000);
        if(!trial || IsDisposed || !backendReady)return; // A page that restarted calls this again.
        string page="";
        try{page=await shell.ExecuteScriptAsync("!!document.querySelector('header nav button') && document.querySelector('#page').childElementCount>0");}
        catch(InvalidOperationException e){page=e.Message;}
        trial=false;
        ReportStart(page=="true"?"ok":"its window stayed blank");
        if(startHidden && WindowState==FormWindowState.Minimized)Hide();
    }

    readonly Timer updateTimer=new Timer{Interval=TestFeed==null?60000:1000};
    DateTime nextUpdateCheck=DateTime.UtcNow.AddSeconds(TestFeed==null?60:5),lastInUse=DateTime.UtcNow;
    bool checkingUpdate,updateTick;
    string updateStatus,waiting;
    string updateBlocked; // the command that waits for "anyway"
    static void LogUpdate(string line){
        try{File.AppendAllText(UpdateFile("log.txt"),DateTime.Now.ToString("s")+" "+line+Environment.NewLine);}
        catch(IOException){}
    }
    static readonly HttpClient UpdateHttp=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){
        Timeout=TimeSpan.FromMinutes(10)
    };
    void InitializeUpdates(){
        if(!Installed)return;
        updateTimer.Tick+=delegate{UpdateTick();};
        updateTimer.Start();
        FormClosed+=delegate{updateTimer.Dispose();};
    }
    async void UpdateTick(){
        if(updateTick || trial || !backendReady)return;
        updateTick=true;
        try{
            if(DateTime.UtcNow>=nextUpdateCheck && !RecordingWindow())await CheckForUpdate();
            int build=ReadyBuild();
            if(build==0)return;
            var reason=Visible?"Nexus is open":await InUse();
            if(reason!=waiting && reason!=null)LogUpdate("Build "+build+" waits: "+reason);
            waiting=reason;
            if(reason!=null)lastInUse=DateTime.UtcNow;
            if(DateTime.UtcNow-lastInUse<TimeSpan.FromSeconds(TestFeed==null?600:5))return;
            if(!Visible && !IsDisposed)await InstallNow("install",true);
        }finally{updateTick=false;}
    }
    async Task InstallNow(string mode,bool hidden){
        if(capture!=null){
            StopCapture();
            await Task.Delay(1500); // The page saves the recording.
            if(IsDisposed)return;
        }
        if(!StartUpdater(mode,ReadyBuild(),hidden)){updateStatus="The updater could not be started.";SendUpdate();return;}
        quitting=true;
        Close();
    }

    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    // Unlike Process.MainModule this also works for games that run as administrator.
    static string ProcessPath(int id){
        var handle=OpenProcess(0x1000,false,(uint)id);
        if(handle==IntPtr.Zero)return "";
        try{
            var path=new StringBuilder(1024);
            int size=path.Capacity;
            return QueryFullProcessImageName(handle,0,path,ref size)?path.ToString():"";
        }finally{CloseHandle(handle);}
    }
    static bool HasWindow(int id){
        try{using(var process=Process.GetProcessById(id))return process.MainWindowHandle!=IntPtr.Zero;}
        catch(ArgumentException){return false;} catch(InvalidOperationException){return false;}
    }
    // A recording lasts until its program ends, which can be days for one that stays in the background without a window.
    bool RecordingWindow(){return capture!=null && HasWindow(capture.game.Id);}
    [StructLayout(LayoutKind.Sequential)]
    struct Edges { public int Left,Top,Right,Bottom; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window,out Edges edges);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window,StringBuilder name,int size);
    static bool FullScreen(){
        int state;
        if(SHQueryUserNotificationState(out state)!=0 || state==3 || state==4)return true;
        if(state!=2)return false;
        // Windows also reports "busy" for a desktop replacement such as Luma, so look at the window in front.
        var window=GetForegroundWindow();
        Edges edges;
        uint owner;
        if(window==IntPtr.Zero || !GetWindowRect(window,out edges))return false;
        var name=new StringBuilder(64);
        GetClassName(window,name,name.Capacity);
        if(name.ToString()=="Progman" || name.ToString()=="WorkerW")return false;
        GetWindowThreadProcessId(window,out owner);
        if(Path.GetFileName(ProcessPath((int)owner)).StartsWith("luma-",StringComparison.OrdinalIgnoreCase))return false;
        var screen=Screen.FromHandle(window).Bounds;
        return edges.Left<=screen.Left && edges.Top<=screen.Top && edges.Right>=screen.Right && edges.Bottom>=screen.Bottom;
    }
    // Why an update has to wait, or null. When unsure it waits.
    async Task<string> InUse(){
        if(RecordingWindow())return RecordingName()+" is being recorded";
        if(FullScreen())return "a full-screen program is running";
        if(lastScanSnapshot==null)return "the library scan has not finished";
        return await RunningGame();
    }
    string RecordingName(){
        if(capture.title!=null)return capture.title.name;
        try{return capture.game.ProcessName;}catch(InvalidOperationException){return "A program";}
    }
    // Helpers without a window do not count: anti-cheat services, or wallpaper programs that Steam lists as games.
    async Task<string> RunningGame(){
        var games=installed.Values.Where(game=>LocalPath(game.installFolder))
            .Select(game=>new {game.name,folder=game.installFolder.Replace('/','\\').TrimEnd('\\')+"\\"})
            .Where(game=>game.folder.Length>3).ToArray();
        return await Task.Run(()=>{
            var processes=Process.GetProcesses();
            try{
                foreach(var process in processes){
                    if(process.ProcessName.StartsWith("ffxiv",StringComparison.OrdinalIgnoreCase))return "Final Fantasy XIV is running";
                    var path=ProcessPath(process.Id);
                    var game=path==""?null:games.FirstOrDefault(item=>path.StartsWith(item.folder,StringComparison.OrdinalIgnoreCase));
                    if(game!=null && process.MainWindowHandle!=IntPtr.Zero)return game.name+" ("+process.ProcessName+") is running";
                }
                return null;
            }catch(InvalidOperationException){return "running programs could not be checked";}
            finally{foreach(var process in processes)process.Dispose();}
        });
    }

    static async Task<HttpResponseMessage> AskGitHub(string url,string accept){
        using(var message=new HttpRequestMessage(HttpMethod.Get,url)){
            message.Headers.UserAgent.ParseAdd("Nexus-Launcher");
            message.Headers.Accept.ParseAdd(accept);
            return await UpdateHttp.SendAsync(message,HttpCompletionOption.ResponseHeadersRead);
        }
    }
    sealed class ReleaseAsset {
        public string name {get;set;}
        public string url {get;set;}
        public string digest {get;set;}
    }
    sealed class Release {
        public string tag_name {get;set;}
        public ReleaseAsset[] assets {get;set;}
    }
    static string ReleaseHost {get{return TestFeed??"https://api.github.com";}}
    // GitHub leaves drafts and pre-releases out of "latest", so marking a release as a pre-release holds it back.
    async Task<Release> LatestRelease(){
        using(var reply=await AskGitHub(ReleaseHost+"/repositories/"+UpdateRepository+"/releases/latest","application/vnd.github+json")){
            if(reply.StatusCode==HttpStatusCode.NotFound)throw new InvalidDataException("No version is published yet.");
            reply.EnsureSuccessStatusCode();
            return StoreJson.Deserialize<Release>(await reply.Content.ReadAsStringAsync());
        }
    }
    async Task CheckForUpdate(){
        if(checkingUpdate || !Installed)return;
        checkingUpdate=true;
        nextUpdateCheck=DateTime.UtcNow.AddHours(3);
        try{
            updateStatus="Checking for updates…";
            SendUpdate();
            var release=await LatestRelease();
            var tag=Regex.Match(release.tag_name??"",@"\Abuild-([0-9]{1,5})\z");
            var asset=(release.assets??new ReleaseAsset[0]).FirstOrDefault(file=>file.name==UpdateAsset);
            int build=tag.Success?Int32.Parse(tag.Groups[1].Value):0;
            if(build<=Build || asset==null)updateStatus="Nexus is up to date.";
            else if(FailedBefore(build))updateStatus="Build "+build+" is skipped because it did not work on this PC. Nexus waits for the next one.";
            else if(ReadyBuild()!=build){
                updateStatus="Downloading build "+build+"…";
                SendUpdate();
                await Download(asset,build);
            }
            if(ReadyBuild()>0)updateStatus=null;
        }catch(InvalidDataException e){updateStatus=e.Message;}
        catch(Exception e){
            // Anything else here is a network or disk problem. The next check tries again.
            Debug.WriteLine(e);
            updateStatus="The update check did not work. Nexus tries again later.";
        }finally{
            checkingUpdate=false;
            SendUpdate();
        }
    }
    async Task Download(ReleaseAsset asset,int build){
        if(!Regex.IsMatch(asset.digest??"",@"\Asha256:[0-9a-f]{64}\z") || !(asset.url??"").StartsWith(ReleaseHost+"/repos/",StringComparison.Ordinal))
            throw new InvalidDataException("The release on GitHub has no checksum, so it was not installed.");
        Directory.CreateDirectory(UpdateFolder);
        var setup=UpdateFile("Nexus-Setup.exe");
        var reply=await AskGitHub(asset.url,"application/octet-stream");
        try{
            if((int)reply.StatusCode==302){
                var place=reply.Headers.Location;
                reply.Dispose();
                if(place.Scheme!="https" && TestFeed==null)throw new InvalidDataException("The download address is not secure.");
                reply=await AskGitHub(place.AbsoluteUri,"application/octet-stream");
            }
            reply.EnsureSuccessStatusCode();
            using(var file=File.Create(setup))await reply.Content.CopyToAsync(file);
        }finally{reply.Dispose();}
        await Task.Run(()=>Unpack(setup,asset.digest.Substring(7),build));
    }
    // The setup is also the update. With /UNPACK=1 it only writes the program files to the given folder.
    static void Unpack(string setup,string digest,int build){
        var fresh=NextFolder+".new";
        try{
            // Held open, so the checked file cannot be replaced before it runs.
            using(var file=new FileStream(setup,FileMode.Open,FileAccess.Read,FileShare.Read))
            using(var sha=SHA256.Create()){
                if(BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant()!=digest)
                    throw new InvalidDataException("The download did not match GitHub's checksum, so it was not installed.");
                if(Directory.Exists(fresh))Directory.Delete(fresh,true);
                using(var unpack=Process.Start(new ProcessStartInfo(setup,"/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UNPACK=1 /DIR=\""+fresh+"\""){UseShellExecute=false})){
                    if(!unpack.WaitForExit(180000)){unpack.Kill();throw new InvalidDataException("The update could not be unpacked.");}
                    if(unpack.ExitCode!=0)throw new InvalidDataException("The update could not be unpacked (code "+unpack.ExitCode+").");
                }
            }
            if(BuildIn(fresh)!=build)throw new InvalidDataException("The update is incomplete, so it was not installed.");
            if(Directory.Exists(NextFolder))Directory.Delete(NextFolder,true);
            Directory.Move(fresh,NextFolder);
        }finally{File.Delete(setup);}
    }

    void SendUpdate(){
        if(IsDisposed || !backendReady || shell.IsDisposed || shell.CoreWebView2==null)return;
        Send(new {update=new {build=Build,installed=Installed,busy=checkingUpdate,
            ready=ReadyBuild(),previous=Installed?BuildIn(Path.Combine(AppFolder,"previous")):0,status=updateStatus,blocked=updateBlocked}});
    }
    void ShowUpdateNote(){
        try{
            if(!File.Exists(UpdateFile("note.txt")))return;
            updateStatus=File.ReadAllText(UpdateFile("note.txt"));
            File.Delete(UpdateFile("note.txt"));
            tray.ShowBalloonTip(10000,"Nexus",updateStatus,ToolTipIcon.Warning);
        }catch(IOException){}
    }
    async void UpdateCommand(Request request){
        if(updateBlocked!=null)updateBlocked=updateStatus=null;
        if(!Installed || request.op=="update"){SendUpdate();return;}
        if(request.op=="updateCheck")await CheckForUpdate();
        if(request.op=="updateInstall" || request.op=="updateBack"){
            bool back=request.op=="updateBack";
            if(back?BuildIn(Path.Combine(AppFolder,"previous"))==0:ReadyBuild()==0)return;
            // The person asked for it, so only a real game or recording is worth a second question.
            var reason=request.draft=="anyway"?null:RecordingWindow()?RecordingName()+" is being recorded":await RunningGame();
            if(reason!=null){
                LogUpdate("Asked before restarting: "+reason);
                updateStatus=reason+". Restarting Nexus does not close it. A recording is saved up to that point.";
                updateBlocked=request.op;
                SendUpdate();
            }else await InstallNow(back?"back":"install",false);
        }
    }
}
