using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Web.Script.Serialization;
using System.Threading.Tasks;

partial class BrowserHost {
    void PickNexusFolder(Request request){
        using(var dialog=new FolderBrowserDialog{Description="Choose the folder Nexus should back up",ShowNewFolderButton=false}){
            var path=dialog.ShowDialog(this)==DialogResult.OK?dialog.SelectedPath:null;
            Send(new {nexusReply=request.pid,status=200,body=json.Serialize(new {path})});
        }
    }
    sealed class CloudFolderJob {
        public string key {get;set;}
        public string game {get;set;}
        public long since {get;set;}
        public bool automatic {get;set;}
        public int maxFile {get;set;}
        public Dictionary<string,string> folders {get;set;}
    }
    const int LargestCloudFile=32*1024*1024; // MAX_FILE in server/server.py
    static IEnumerable<SaveFolders.Found> CloudFolderFiles(DirectoryInfo folder,string name,int depth){
        if(depth>16 || (folder.Attributes&FileAttributes.ReparsePoint)!=0)yield break;
        foreach(var file in folder.EnumerateFiles())
            if((file.Attributes&FileAttributes.ReparsePoint)==0)yield return new SaveFolders.Found{file=file,folder=name};
        foreach(var child in folder.EnumerateDirectories())
            foreach(var file in CloudFolderFiles(child,name+"/"+child.Name,depth+1))yield return file;
    }
    static Dictionary<string,string> SaveRoots(LocalTitle game){
        var home=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var steam=game==null?null:game.steamRoot;
        if(!LocalPath(steam))steam=(RegistryText(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath")??"").Replace('/','\\');
        var ubisoft=RegistryText(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Ubisoft\Launcher","InstallDir");
        var saved=RegistryText(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders","{4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4}");
        saved=Environment.ExpandEnvironmentVariables(saved??"");
        var roots=new Dictionary<string,string>{
            {"<base>",game==null?null:game.installFolder},{"<home>",home},
            {"<winAppData>",Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)},
            {"<winLocalAppData>",Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)},
            {"<winLocalAppDataLow>",Path.Combine(home,"AppData","LocalLow")},
            {"<winDocuments>",Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)},
            {"<winSavedGames>",LocalPath(saved)?saved:Path.Combine(home,"Saved Games")},
            {"<winPublic>",Environment.GetEnvironmentVariable("PUBLIC")},
            {"<winProgramData>",Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData)},
            {"<steam>",steam},{"<ubisoft>",ubisoft}
        };
        return roots.Where(pair=>LocalPath(pair.Value)).ToDictionary(pair=>pair.Key,pair=>pair.Value);
    }
    static readonly HttpClient SaveListHttp=new HttpClient(new HttpClientHandler{
        AllowAutoRedirect=false,UseCookies=false,AutomaticDecompression=System.Net.DecompressionMethods.GZip
    }){Timeout=TimeSpan.FromMinutes(2),MaxResponseContentBufferSize=64L*1024*1024};
    static readonly System.Threading.SemaphoreSlim saveListWork=new System.Threading.SemaphoreSlim(1);
    // The whole list is downloaded once a week, so nobody learns which games are installed.
    async Task<string> SaveList(){
        var file=Path.Combine(root,"save-locations.yaml");
        await saveListWork.WaitAsync();
        try{
            if(File.Exists(file) && DateTime.UtcNow-File.GetLastWriteTimeUtc(file)<TimeSpan.FromDays(7))return file;
            try{
                var list=await SaveListHttp.GetByteArrayAsync("https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/refs/heads/data/data/manifest.yaml");
                // The real list has more than 15 MB. Anything small is not the list.
                if(list.Length>1024*1024){
                    File.WriteAllBytes(file+".new",list);
                    if(File.Exists(file))File.Replace(file+".new",file,null);
                    else File.Move(file+".new",file);
                    File.SetLastWriteTimeUtc(file,DateTime.UtcNow);
                }
            }catch(HttpRequestException){} catch(TaskCanceledException){} catch(IOException){} catch(UnauthorizedAccessException){}
            return File.Exists(file)?file:null;
        }finally{saveListWork.Release();}
    }
    // Null when the list of save locations is not available.
    async Task<List<SaveFolders.Found>> FindSaves(LocalTitle game){
        var file=await SaveList();
        if(file==null)return null;
        var title=new SaveFolders.Title{key=game.key,name=game.name,platform=game.platform,steamId=game.steamId??"",
            installFolder=game.installFolder,target=game.target};
        return await Task.Run(()=>{
            using(var reader=new StreamReader(file))return SaveFolders.Files(SaveFolders.Places(reader,title),SaveRoots(game));
        });
    }
    async void FindNexusSaves(Request request){
        int status=404;
        object result=new {};
        try{
            LocalTitle game;
            if(installed.TryGetValue(request.id,out game)){
                var files=await FindSaves(game);
                status=files==null?424:200;
                if(files!=null){
                    var roots=SaveRoots(game);
                    result=new {files=files.Count,bytes=files.Sum(f=>f.file.Length),
                        folders=files.Select(f=>f.folder).Distinct().Select(f=>SaveFolders.Locate(f,roots)).Where(f=>f!=null).Take(50)};
                }
            }
        }catch(IOException){status=503;} catch(UnauthorizedAccessException){status=403;}
        if(!IsDisposed && !Disposing)Send(new {nexusReply=request.pid,status,body=json.Serialize(result)});
    }
    async void UploadNexusFolders(Request request){
        int status=400,uploaded=0,skipped=0,found=0;
        try{
            Uri url;
            var job=json.Deserialize<CloudFolderJob>(request.payload);
            if(job!=null && !String.IsNullOrWhiteSpace(job.game) && job.folders!=null &&
                Uri.TryCreate(request.url,UriKind.Absolute,out url) && url.UserInfo.Length==0 &&
                url.Query.Length==0 && url.Fragment.Length==0 && url.AbsolutePath.EndsWith("/v1/files",StringComparison.Ordinal) &&
                (url.Scheme=="https" || (url.Scheme=="http" && url.Host=="127.0.0.1" && !url.IsDefaultPort))){
                var automatic=new List<SaveFolders.Found>();
                var game=installed.Values.FirstOrDefault(title=>title.key==job.key);
                bool ready=true;
                if(job.automatic && !job.folders.ContainsKey("save")){
                    automatic=game==null?null:await FindSaves(game);
                    ready=automatic!=null;
                    if(ready)found=automatic.Count;
                }
                var result=!ready?Tuple.Create(424,0,0):await Task.Run(()=>UploadFiles(url,request.authorization,job,automatic));
                status=result.Item1;uploaded=result.Item2;skipped=result.Item3;
            }
        }catch(IOException){status=503;} catch(UnauthorizedAccessException){status=403;}
        catch(HttpRequestException){status=503;} catch(TaskCanceledException){status=503;}
        catch(ArgumentException){} catch(InvalidOperationException){}
        if(!IsDisposed && !Disposing)Send(new {nexusReply=request.pid,status,body=json.Serialize(new {uploaded,skipped,found})});
    }
    static async Task<Tuple<int,int,int>> UploadFiles(Uri url,string authorization,CloudFolderJob job,List<SaveFolders.Found> automatic){
        int count=0,omitted=0,limit=Math.Min(LargestCloudFile,job.maxFile>0?job.maxFile:5*1024*1024);
        var since=DateTimeOffset.FromUnixTimeMilliseconds(job.since).UtcDateTime;
        var files=new List<Tuple<string,SaveFolders.Found>>();
        // Nobody looked at what Nexus found by itself, so there is an upper limit. The newest saves go first.
        long total=0;
        foreach(var item in automatic.Where(f=>f.file.LastWriteTimeUtc>=since).OrderByDescending(f=>f.file.LastWriteTimeUtc)){
            if(files.Count>=SaveFolders.MostFiles || item.file.Length>limit || total+item.file.Length>SaveFolders.MostBytes){omitted++;continue;}
            total+=item.file.Length;
            files.Add(Tuple.Create("save",item));
        }
        foreach(var folder in job.folders){
            if((folder.Key!="save" && folder.Key!="screenshot") || !LocalPath(folder.Value))continue;
            var dir=new DirectoryInfo(folder.Value);
            if(!dir.Exists)return Tuple.Create(503,count,omitted);
            files.AddRange(CloudFolderFiles(dir,"<chosen>",0).Where(f=>f.file.LastWriteTimeUtc>=since).Select(f=>Tuple.Create(folder.Key,f)));
        }
        foreach(var item in files){
            var kind=item.Item1;
            var file=item.Item2.file;
            if(kind=="screenshot" && !new[]{".jpg",".jpeg",".png"}.Contains(file.Extension.ToLowerInvariant()))continue;
            if(file.Length==0 || file.Length>limit || file.Name.Length>180 || item.Item2.folder.Length>500){omitted++;continue;}
            byte[] data;
            using(var input=new FileStream(file.FullName,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(input.Length==0 || input.Length>limit){omitted++;continue;}
                data=new byte[input.Length];
                int offset=0,read;
                while(offset<data.Length && (read=input.Read(data,offset,data.Length-offset))>0)offset+=read;
                if(offset!=data.Length)return Tuple.Create(503,count,omitted);
            }
            if(kind=="screenshot" && !(data.Length>=8 &&
                (data.Take(8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10}) ||
                 (data[0]==255 && data[1]==216 && data[2]==255)))){omitted++;continue;}
            var fields=new Dictionary<string,object>{{"kind",kind},{"name",file.Name},{"game",job.game},{"content",Convert.ToBase64String(data)}};
            if(kind=="save")fields["folder"]=item.Item2.folder;
            var body=new JavaScriptSerializer {MaxJsonLength=48*1024*1024}.Serialize(fields);
            using(var message=new HttpRequestMessage(HttpMethod.Post,url)){
                message.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",authorization);
                message.Content=new StringContent(body,Encoding.UTF8,"application/json");
                using(var reply=await NexusFileHttp.SendAsync(message))
                    if(!reply.IsSuccessStatusCode)return Tuple.Create((int)reply.StatusCode,count,omitted);
            }
            count++;
        }
        return Tuple.Create(200,count,omitted);
    }
    // Only on GitHub's test machine, because it writes into the real save folder of Hades.
    async Task<string> SaveTest(){
        var game=new LocalTitle{key="steam:1145360",platform="Steam",steamId="1145360",name="Hades"};
        var roots=SaveRoots(game);
        foreach(var name in new[]{"<home>","<winAppData>","<winLocalAppData>","<winLocalAppDataLow>","<winDocuments>","<winSavedGames>","<winPublic>","<winProgramData>"})
            if(!roots.ContainsKey(name))return name+" is unknown";
        var folder=Path.Combine(roots["<winDocuments>"],"Saved Games","Hades");
        Directory.CreateDirectory(folder);
        File.WriteAllBytes(Path.Combine(folder,"Profile1.sav"),new byte[30*1024*1024]);
        File.WriteAllBytes(Path.Combine(folder,"TooLarge.sav"),new byte[33*1024*1024]);
        var found=await FindSaves(game);
        if(found==null)return "the list did not arrive";
        if(found.Count!=2 || found.Any(f=>f.folder!="<winDocuments>/Saved Games/Hades"))return "found "+String.Join(", ",found.Select(f=>f.folder+"/"+f.file.Name));
        using(var server=new System.Net.HttpListener()){
            server.Prefixes.Add("http://127.0.0.1:18099/");
            server.Start();
            var sent=UploadFiles(new Uri("http://127.0.0.1:18099/v1/files"),"token",
                new CloudFolderJob{game="Hades",maxFile=LargestCloudFile,folders=new Dictionary<string,string>()},found);
            var call=await server.GetContextAsync();
            string body;
            using(var reader=new StreamReader(call.Request.InputStream))body=await reader.ReadToEndAsync();
            call.Response.Close();
            var result=await sent;
            if(result.Item1!=200 || result.Item2!=1 || result.Item3!=1)return "upload ended with "+result;
            var data=new JavaScriptSerializer{MaxJsonLength=64*1024*1024}.Deserialize<Dictionary<string,string>>(body);
            if(data["name"]!="Profile1.sav" || data["folder"]!="<winDocuments>/Saved Games/Hades" || Convert.FromBase64String(data["content"]).Length!=30*1024*1024)return "upload was changed";
        }
        return null;
    }
    void RestoreNexusFile(Request request){
        int status=400;
        try{
            var data=Convert.FromBase64String(request.payload??"");
            if(data.Length>0 && data.Length<=LargestCloudFile){
                using(var dialog=new SaveFileDialog{Title="Restore game save",FileName=Path.GetFileName(request.draft),
                    AddExtension=false,OverwritePrompt=true,CheckPathExists=true}){
                    // Two save slots often hold files with the same name, so start in the folder this one came from.
                    LocalTitle game;
                    installed.TryGetValue(request.id,out game);
                    var folder=SaveFolders.Locate(request.url,SaveRoots(game));
                    if(folder!=null)dialog.InitialDirectory=folder;
                    if(dialog.ShowDialog(this)!=DialogResult.OK)status=204;
                    else{
                        var temporary=Path.Combine(Path.GetDirectoryName(dialog.FileName),".nexus-"+Guid.NewGuid().ToString("N")+".tmp");
                        try{
                            File.WriteAllBytes(temporary,data);
                            if(File.Exists(dialog.FileName))File.Replace(temporary,dialog.FileName,null);
                            else File.Move(temporary,dialog.FileName);
                            status=200;
                        }finally{if(File.Exists(temporary))File.Delete(temporary);}
                    }
                }
            }
        }catch(IOException){status=500;} catch(UnauthorizedAccessException){status=403;}
        catch(ArgumentException){} catch(FormatException){}
        Send(new {nexusReply=request.pid,status,body="{}"});
    }
    // The home server's address belongs to this PC, never to the code: builds are public.
    string HomeServerFile {get{return Path.Combine(root,"home-server.txt");}}
    static bool ServerName(string name){
        return System.Text.RegularExpressions.Regex.IsMatch(name??"",@"\A([A-Za-z_][A-Za-z0-9_-]*@)?[A-Za-z0-9][A-Za-z0-9.-]*\z");
    }
    string HomeServer(){
        try{
            if(File.Exists(HomeServerFile)){
                var saved=File.ReadAllText(HomeServerFile).Trim();
                return ServerName(saved)?saved:null;
            }
            // Earlier builds had the address built in. SSH remembers it, so take it over if it is the only home address there.
            var known=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".ssh","known_hosts");
            if(!File.Exists(known))return null;
            var home=File.ReadAllLines(known).SelectMany(line=>line.Split(' ')[0].Split(','))
                .Where(host=>System.Text.RegularExpressions.Regex.IsMatch(host,@"\A(192\.168|10\.\d+|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+\z")).Distinct().ToArray();
            if(home.Length!=1)return null;
            File.WriteAllText(HomeServerFile,home[0]);
            return home[0];
        }catch(IOException){return null;} catch(UnauthorizedAccessException){return null;}
    }
    void SetHomeServer(Request request){
        int status=200;
        if(request.payload!=null){
            Dictionary<string,string> form=null;
            try{form=json.Deserialize<Dictionary<string,string>>(request.payload);}catch(ArgumentException){} catch(InvalidOperationException){}
            string name;
            if(form==null || !form.TryGetValue("address",out name) || name==null)name="?";
            name=name.Trim();
            if(name.Length>0 && !ServerName(name))status=400;
            else try{
                File.WriteAllText(HomeServerFile,name);
                if(nexusTunnel!=null && !nexusTunnel.HasExited)nexusTunnel.Kill();
                StartNexusTunnel();
            }catch(IOException){status=500;} catch(UnauthorizedAccessException){status=500;}
            catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
        }
        Send(new {nexusReply=request.pid,status,body=json.Serialize(new {address=HomeServer()})});
    }
    Process nexusTunnel;
    void StartNexusTunnel(){
        if(nexusTunnel!=null && !nexusTunnel.HasExited)return;
        var key=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".ssh","nexus-unraid");
        var server=HomeServer();
        if(!File.Exists(key) || server==null)return;
        try{
            if(nexusTunnel!=null)nexusTunnel.Dispose();
            nexusTunnel=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe"),
                "-N -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes "+
                "-o ConnectTimeout=5 -o ServerAliveInterval=30 -i \""+key+"\" -L 127.0.0.1:18086:127.0.0.1:8086 "+(server.Contains("@")?"":"root@")+server){
                UseShellExecute=false,CreateNoWindow=true
            });
        }catch(System.ComponentModel.Win32Exception){}
    }
    static readonly HttpClient NexusHttp = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false,UseCookies=false
    }) {Timeout=TimeSpan.FromSeconds(15),MaxResponseContentBufferSize=32L*1024*1024};
    // Game saves are larger than everything else the server handles.
    static readonly HttpClient NexusFileHttp = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false,UseCookies=false
    }) {Timeout=TimeSpan.FromMinutes(4),MaxResponseContentBufferSize=48L*1024*1024};

    async void RequestNexusBackend(Request request){
        int status=0;
        string body=null;
        Uri url;
        if(Uri.TryCreate(request.url,UriKind.Absolute,out url) &&
            (url.Scheme=="https" || (url.Scheme=="http" && url.Host=="127.0.0.1" && !url.IsDefaultPort)) &&
            url.UserInfo.Length==0 && url.Fragment.Length==0 && url.Query.Length==0 &&
            new[]{"GET","POST","PUT","PATCH"}.Contains(request.method)){
            try{
                using(var message=new HttpRequestMessage(new HttpMethod(request.method),url)){
                    if(!String.IsNullOrEmpty(request.authorization))
                        message.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",request.authorization);
                    if(request.payload!=null)message.Content=new StringContent(request.payload,Encoding.UTF8,"application/json");
                    using(var reply=await (url.AbsolutePath.Contains("/v1/files")?NexusFileHttp:NexusHttp).SendAsync(message)){
                        status=(int)reply.StatusCode;
                        if(reply.IsSuccessStatusCode)body=await reply.Content.ReadAsStringAsync();
                    }
                }
            }catch(HttpRequestException){} catch(TaskCanceledException){} catch(FormatException){}
        }
        if(!IsDisposed && !Disposing)Send(new {nexusReply=request.pid,status,body});
    }
    [StructLayout(LayoutKind.Sequential)] struct AccentPolicy { public int State,Flags; public uint Color; public int Animation; }
    [StructLayout(LayoutKind.Sequential)] struct CompositionData { public int Attribute; public IntPtr Data,Size; }
    [DllImport("user32.dll")] static extern bool SetWindowCompositionAttribute(IntPtr hwnd,ref CompositionData data);
    bool glass;
    // The undocumented blur call Luma's shell uses. The documented backdrop only shows behind the active window.
    // Luma's panels also extend their frame. This window has a real frame, which would then cover the blur.
    // Without the call, or with Windows transparency off, the page keeps its solid background.
    void ApplyGlass(){
        try{
            if(!glassAllowed || SystemInformation.HighContrast)return;
            if(!TransparencyOn() || !SetAccent(4))return; // acrylic
            glass=true;
            BackColor=System.Drawing.Color.Black; // GDI black has no opacity, so the blur shows through it
            shell.DefaultBackgroundColor=System.Drawing.Color.Transparent;
        }catch(Exception error){
            Log(error.ToString());
            RemoveGlass();
        }
    }
    bool glassAllowed=true;
    void RemoveGlass(){
        glassAllowed=false;
        if(!glass)return;
        glass=false;
        SetAccent(0);
        BackColor=System.Drawing.Color.FromArgb(11,13,18);
        if(!shell.IsDisposed && shell.CoreWebView2!=null)shell.DefaultBackgroundColor=BackColor;
    }
    static bool TransparencyOn(){
        using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
            return key==null || Convert.ToInt32(key.GetValue("EnableTransparency",1))!=0;
    }
    bool SetAccent(int state){
        var size=Marshal.SizeOf(typeof(AccentPolicy));
        var memory=Marshal.AllocHGlobal(size);
        try{
            Marshal.StructureToPtr(new AccentPolicy{State=state,Color=0x20171312},memory,false); // tinted #121317
            var data=new CompositionData{Attribute=19,Data=memory,Size=(IntPtr)size};
            return SetWindowCompositionAttribute(Handle,ref data);
        }catch(EntryPointNotFoundException){return false;}
        finally{Marshal.FreeHGlobal(memory);}
    }
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int message,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int command);
    NotifyIcon tray;
    bool quitting;
    void InitializeTray(){
        var menu=new ContextMenuStrip();
        menu.Items.Add("Open Nexus",null,(s,e)=>RestoreLauncher());
        if(Installed && BuildIn(Path.Combine(AppFolder,"previous"))>0)
            menu.Items.Add("Go back to the previous version",null,(s,e)=>UpdateCommand(new Request{op="updateBack"}));
        menu.Items.Add("Quit Nexus",null,(s,e)=>{quitting=true;Close();});
        tray=new NotifyIcon{Icon=Icon,Text="Nexus",ContextMenuStrip=menu,Visible=true};
        tray.MouseDoubleClick+=(s,e)=>{if(e.Button==MouseButtons.Left)RestoreLauncher();};
        FormClosed+=(s,e)=>{tray.Dispose();menu.Dispose();};
    }
    void RestoreLauncher(){
        Show();
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        ShowWindow(Handle,5);
        Activate();
    }
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle,out long kernel,out long user);
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MemoryStatus info);
    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus {
        public uint Size,Load;
        public ulong Total,Available,Page,FreePage,Virtual,FreeVirtual,Extended;
    }
    protected override void WndProc(ref Message m) {
        // Preserve native sizing borders and maximized work area, reclaim the caption. The page reaches the top edge
        // and sends winSize from there, because a native border on top would show as a dark bar.
        if(m.Msg==0x83 && m.WParam!=IntPtr.Zero){
            int top=Marshal.ReadInt32(m.LParam,4),left=Marshal.ReadInt32(m.LParam);
            base.WndProc(ref m);
            Marshal.WriteInt32(m.LParam,4,top+(IsZoomed(Handle)?Marshal.ReadInt32(m.LParam)-left:0));
            m.Result=IntPtr.Zero;
            return;
        }
        base.WndProc(ref m);
    }
    bool readyForState,backendReady;
    protected override void OnFormClosing(FormClosingEventArgs e) {
        if(!test && !quitting && e.CloseReason==CloseReason.UserClosing){
            e.Cancel=true;
            Hide();
            return;
        }
        base.OnFormClosing(e);
    }
    void State(){
        if(readyForState && !shell.IsDisposed && shell.CoreWebView2!=null)
            Send(new {frame=true,glass,launcher=!test,backendRequired=!test,maximized=WindowState==FormWindowState.Maximized,
                deviceName=!test?Environment.MachineName:null});
    }
    void WindowCommand(string op) {
        BeginInvoke(new Action(delegate {
            if(op=="winClose"){
                if(test)WindowState=FormWindowState.Minimized;
                else Hide();
            }
            if(op=="winMin") WindowState=FormWindowState.Minimized;
            if(op=="winMax") WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;
            if((op=="winMove" || op=="winSize") && (Control.MouseButtons & MouseButtons.Left)!=0){
                ReleaseCapture();
                SendMessage(Handle,0xA1,(IntPtr)(op=="winMove"?2:12),IntPtr.Zero); // caption or top border
            }
        }));
    }

    sealed class SessionMeter {
        public Process game;
        public int gameId;
        public LocalTitle title;
        public Stopwatch watch=Stopwatch.StartNew();
        long idle,kernel,user;
        double cpu,seconds;
        readonly ActivePlay play;
        public double Active {get{return play==null?0:play.Seconds;}}
        public void CountActive(){if(play!=null)play.Update(watch.Elapsed.TotalSeconds);}
        Process presentMon;
        readonly Dictionary<string,Tuple<long,double>> frames=new Dictionary<string,Tuple<long,double>>();
        int frameColumn=-1,chainColumn=-1;
        volatile string fpsError;
        public string FPSError {get{return fpsError;}}
        // PresentMon explains a failed start on its error output, for example missing trace permission.
        void ReadFPSError(string line){
            if(String.IsNullOrWhiteSpace(line))return;
            line=line.Trim();
            if(line.IndexOf("access denied",StringComparison.OrdinalIgnoreCase)>=0)
                fpsError="Windows denied access. Add your account to Performance Log Users, then sign out of Windows and back in.";
            else if(fpsError==null && line.StartsWith("error",StringComparison.OrdinalIgnoreCase))
                fpsError=line.Substring(0,Math.Min(200,line.Length));
        }
        public void StartFPS(){
            var exe=Path.Combine(Application.StartupPath,"PresentMon.exe");
            if(game==null || !File.Exists(exe))return;
            try{
                presentMon=new Process{StartInfo=new ProcessStartInfo(exe,"--process_id "+game.Id+
                    " --output_stdout --v1_metrics --no_console_stats --terminate_on_proc_exit --session_name NexusPresentMon"){
                    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,
                    RedirectStandardError=true
                }};
                presentMon.ErrorDataReceived+=(s,e)=>ReadFPSError(e.Data);
                presentMon.OutputDataReceived+=(s,e)=>{
                    if(String.IsNullOrEmpty(e.Data))return;
                    var fields=e.Data.Split(',');
                    if(frameColumn<0){
                        frameColumn=Array.IndexOf(fields,"MsBetweenPresents");
                        chainColumn=Array.IndexOf(fields,"SwapChainAddress");
                        return;
                    }
                    double ms;
                    if(fields.Length<=Math.Max(frameColumn,chainColumn) ||
                        !Double.TryParse(fields[frameColumn],NumberStyles.Float,CultureInfo.InvariantCulture,out ms) ||
                        ms<=0 || ms>10000)return;
                    string chain=chainColumn<0?"":fields[chainColumn];
                    lock(frames){
                        Tuple<long,double> total;
                        frames.TryGetValue(chain,out total);
                        frames[chain]=Tuple.Create((total==null?0:total.Item1)+1,(total==null?0:total.Item2)+ms);
                    }
                };
                if(presentMon.Start()){presentMon.BeginOutputReadLine();presentMon.BeginErrorReadLine();}
            }catch(System.ComponentModel.Win32Exception){} catch(InvalidOperationException){}
        }
        public double? EndFPS(){
            if(presentMon!=null){
                try{if(!presentMon.HasExited)presentMon.Kill();}catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
                presentMon.Dispose();
            }
            lock(frames){
                var total=frames.Values.OrderByDescending(value=>value.Item1).FirstOrDefault();
                return total!=null && total.Item1>1?(double?)(1000*total.Item1/total.Item2):null;
            }
        }
        public SessionMeter(Process p,int id) {
            game=p;gameId=id;
            cpu=p==null?0:p.TotalProcessorTime.TotalSeconds;
            if(p!=null)play=new ActivePlay(p.Id);
            GetSystemTimes(out idle,out kernel,out user);
        }
        public double?[] Read() {
            long i,k,u;
            var row=new double?[8];
            double now=watch.Elapsed.TotalSeconds;
            if(game!=null){
                double used=game.TotalProcessorTime.TotalSeconds;
                if(now-seconds>.25) row[0]=Math.Min(100,100*(used-cpu)/(now-seconds)/Environment.ProcessorCount);
                cpu=used;seconds=now;
                game.Refresh();
                row[1]=game.WorkingSet64/1048576.0;
            }
            if(GetSystemTimes(out i,out k,out u)) {
                long total=k-kernel+u-user;
                if(total>0 && now>.25) row[2]=100.0*(total-i+idle)/total;
                idle=i;kernel=k;user=u;
            }
            var mem=new MemoryStatus();
            mem.Size=(uint)Marshal.SizeOf(mem);
            if(GlobalMemoryStatusEx(ref mem)) row[3]=(mem.Total-mem.Available)/1073741824.0;
            try {
                string exe=Path.Combine(Environment.SystemDirectory,"nvidia-smi.exe");
                if(File.Exists(exe)) using(var gpu=Process.Start(new ProcessStartInfo(exe,
                    "--id=0 --query-gpu=utilization.gpu,temperature.gpu,memory.used,power.draw --format=csv,noheader,nounits"){
                    CreateNoWindow=true,UseShellExecute=false,RedirectStandardOutput=true
                })) {
                    if(!gpu.WaitForExit(2500)) gpu.Kill();
                    else {
                        var values=gpu.StandardOutput.ReadToEnd().Split(',');
                        for(int j=0;j<Math.Min(4,values.Length);j++){
                            double value;
                            if(double.TryParse(values[j],NumberStyles.Float,CultureInfo.InvariantCulture,out value)) row[4+j]=value;
                        }
                    }
                }
            } catch(System.ComponentModel.Win32Exception) {} catch(InvalidOperationException) {}
            return row;
        }
    }
    SessionMeter capture;
    SessionMeter baselinePC;
    bool samplingBaseline;
    readonly Timer baselineTimer=new Timer{Interval=30000};
    async void SampleBaseline(){
        if(!backendReady || capture!=null || samplingBaseline){baselinePC=null;return;}
        var meter=baselinePC??(baselinePC=new SessionMeter(null,0));
        samplingBaseline=true;
        try{
            var sample=await Task.Run(()=>meter.Read());
            if(backendReady && capture==null && !IsDisposed && !Disposing && baselinePC==meter)
                Send(new {baselinePC=sample,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()});
        }catch(InvalidOperationException){} finally{samplingBaseline=false;}
    }
    readonly Timer sampleTimer=new Timer {Interval=5000};
    readonly Timer activeTimer=new Timer {Interval=1000};
    readonly Timer gameDetectionTimer=new Timer {Interval=15000};
    readonly Dictionary<int,DateTime> candidates=new Dictionary<int,DateTime>();
    readonly Dictionary<int,DateTime> stoppedGames=new Dictionary<int,DateTime>();
    LocalTitle stoppedTitle;
    int stoppedProcess;
    bool detecting;
    int currentProcessId;

    void SetGameDetection(bool enabled){
        if(!enabled){gameDetectionTimer.Stop();return;}
        if(gameDetectionTimer.Enabled)return;
        gameDetectionTimer.Start();
        DetectRunningGame();
    }

    async void DetectRunningGame(){
        if(capture!=null || detecting || installed.Count==0)return;
        detecting=true;
        var known=installed.Values.Where(game=>game.platform!="XIVLauncher" && (LocalPath(game.target) ||
            (LocalPath(game.installFolder) && game.installFolder.TrimEnd('\\','/').Length>2)))
            .OrderByDescending(game=>LocalPath(game.target))
            .ThenByDescending(game=>(game.installFolder??"").Length).ToArray();
        var stopped=new Dictionary<int,DateTime>(stoppedGames);
        try{
            var match=await Task.Run(()=>{
                var processes=Process.GetProcesses();
                try {
                    foreach(var process in processes){
                        try{
                            if(process.Id==currentProcessId || process.MainWindowHandle==IntPtr.Zero)continue;
                            var start=process.StartTime;
                            DateTime previous;
                            if(stopped.TryGetValue(process.Id,out previous) && previous==start)continue;
                            var path=process.MainModule.FileName;
                            var game=known.FirstOrDefault(g=>LocalPath(g.target)?IgnoreCase.Equals(g.target,path):
                                path.StartsWith(g.installFolder.TrimEnd('\\','/')+"\\",StringComparison.OrdinalIgnoreCase));
                            if(game!=null)return Tuple.Create(game,process.Id,start);
                        }catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
                    }
                    return null;
                }finally{foreach(var process in processes)process.Dispose();}
            });
            if(match==null || IsDisposed || Disposing || !gameDetectionTimer.Enabled || capture!=null)return;
            LocalTitle title;
            if(!installed.TryGetValue(match.Item1.id,out title) || title.key!=match.Item1.key)return;
            var gameProcess=Process.GetProcessById(match.Item2);
            try{
                if(gameProcess.StartTime==match.Item3)BeginCapture(gameProcess,title.id,title);
            }finally{if(capture==null || capture.game!=gameProcess)gameProcess.Dispose();}
        }catch(ArgumentException){} catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
        finally{detecting=false;}
    }
    void ListGames(){
        candidates.Clear();
        var apps=new List<object>();
        foreach(var p in Process.GetProcesses()) using(p) {
            try {
                if(p.MainWindowHandle==IntPtr.Zero || p.Id==Process.GetCurrentProcess().Id) continue;
                candidates[p.Id]=p.StartTime;
                apps.Add(new {pid=p.Id,name=p.ProcessName});
            } catch(InvalidOperationException) {} catch(System.ComponentModel.Win32Exception) {}
        }
        Send(new {apps});
    }
    void StartCapture(Request r) {
        if(capture!=null) return;
        Process p=null;
        try {
            LocalTitle title=null;
            if(r.draft=="local" && !installed.TryGetValue(r.id,out title)) throw new InvalidOperationException();
            p=Process.GetProcessById(r.pid);
            if(!candidates.ContainsKey(r.pid) || p.StartTime!=candidates[r.pid]) throw new InvalidOperationException();
            BeginCapture(p,r.id,title);
        } catch(Exception) {
            if(p!=null) p.Dispose();
            capture=null;
            Send(new {recordError="Game unavailable. Refresh the list or choose another process."});
        }
    }
    void BeginCapture(Process process,int gameId,LocalTitle title){
        baselinePC=null;
        capture=new SessionMeter(process,gameId){title=title};
        capture.StartFPS();
        Send(new {record=gameId,recordKey=title==null?null:title.key,recordName=title==null?null:title.name});
        sampleTimer.Start();
        activeTimer.Start();
        Sample();
    }
    void StopCapture(bool gameClosed=false){
        sampleTimer.Stop();
        activeTimer.Stop();
        if(capture==null) return;
        var last=capture;
        last.CountActive();
        capture=null;
        try{
            if(!last.game.HasExited){
                stoppedGames[last.game.Id]=last.game.StartTime;
                stoppedProcess=last.game.Id;
                stoppedTitle=last.title;
            }
        }
        catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
        double? averageFPS=last.EndFPS();
        if(!IsDisposed && !Disposing && !shell.IsDisposed) Send(new {finished=last.watch.Elapsed.TotalSeconds,active=last.Active,gameClosed,averageFPS,fpsError=last.FPSError});
        if(!sampling) last.game.Dispose();
    }
    bool sampling;
    async void Sample(){
        var run=capture;
        if(run==null || sampling) return;
        sampling=true;
        try {
            if(run.game.HasExited) {StopCapture(true);return;}
            var row=await Task.Run(()=>run.Read());
            if(capture==run){
                run.CountActive();
                Send(new {sample=row,elapsed=run.watch.Elapsed.TotalSeconds,active=run.Active,fpsError=run.FPSError});
            }
        } catch(Exception) {
            if(capture==run) StopCapture();
        } finally {
            sampling=false;
            if(capture!=run) run.game.Dispose();
        }
    }
}

