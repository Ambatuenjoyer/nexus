using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

partial class BrowserHost {
    sealed class LocalTitle {
        public int id;
        public string historyOwner;
        public int? steamMinutes;
        public long steamLast;
        public string key, name, platform, steamId="", cover="", publisher, version;
        internal string target,steamRoot,installFolder;
    }
    readonly Dictionary<int,LocalTitle> installed = new Dictionary<int,LocalTitle>();
    int nextToken;
    bool scanning, scanRequested;
    string lastScanSnapshot;
    DateTime lastScanStarted;
    static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;
    static bool LocalPath(string path) {
        return !String.IsNullOrWhiteSpace(path) && Regex.IsMatch(path,@"^[A-Za-z]:[\\/]");
    }
    static string Value(string text,string field) {
        return Regex.Match(text,"\""+field+"\"\\s+\"([^\"]*)\"",RegexOptions.IgnoreCase).Groups[1].Value;
    }
    static string RegistryText(string key,string field) {
        try { return Registry.GetValue(key,field,null) as string; } catch {return null;}
    }
    static string[] GameFiles(string path,string pattern) {
        try { return Directory.GetFiles(path,pattern); } catch {return new string[0];}
    }
    static string ChildPath(string dir,string file) {
        if(!LocalPath(dir)||String.IsNullOrWhiteSpace(file)||Path.IsPathRooted(file))return null;
        var root=Path.GetFullPath(dir).TrimEnd('\\')+"\\";
        var full=Path.GetFullPath(Path.Combine(root,file));
        return full.StartsWith(root,StringComparison.OrdinalIgnoreCase)?full:null;
    }
    async void GameArt(int id){
        LocalTitle t;
        var banner=installed.TryGetValue(id,out t)&&t.steamRoot!=null?
            await Task.Run(()=>Capsule(t.steamRoot,t.steamId,true)):"";
        if(!IsDisposed)Send(new {gameArt=id,banner});
    }
    static string Capsule(string root,string app,bool hero=false) {
        try {
            var cache=Path.Combine(root,"appcache","librarycache");
            var file=Path.Combine(cache,app+(hero?"_library_hero.jpg":"_library_600x900.jpg"));
            if(!File.Exists(file))
                file=Directory.EnumerateFiles(Path.Combine(cache,app),"*.jpg",SearchOption.AllDirectories)
                    .FirstOrDefault(f=>Regex.IsMatch(Path.GetFileName(f),hero?@"^library_hero\.jpg$":@"^library_(capsule|600x900)(_[a-z]+)?\.jpg$",RegexOptions.IgnoreCase));
            if(file==null || new FileInfo(file).Length>4000000)return "";
            using(var image=Image.FromFile(file)){
                double scale=Math.Min(1,Math.Min((hero?1280d:300d)/image.Width,(hero?540d:450d)/image.Height));
                using(var thumb=new Bitmap(Math.Max(1,(int)(image.Width*scale)),Math.Max(1,(int)(image.Height*scale))))
                using(var graphics=Graphics.FromImage(thumb))
                using(var bytes=new MemoryStream()){
                    graphics.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    graphics.DrawImage(image,0,0,thumb.Width,thumb.Height);
                    thumb.Save(bytes,ImageFormat.Jpeg);
                    return "data:image/jpeg;base64,"+Convert.ToBase64String(bytes.ToArray());
                }
            }
        } catch {return "";}
    }
    // Steam stores local play history per user, outside the install manifests.
    static void ReadSteamHistory(string root,Dictionary<string,LocalTitle> list) {
        try {
            object active=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess","ActiveUser",null);
            if(!(active is int) || (int)active==0)return;
            string user=unchecked((uint)(int)active).ToString();
            string historyOwner=(76561197960265728L+unchecked((uint)(int)active)).ToString();
            string path=Path.Combine(root,"userdata",user,"config","localconfig.vdf");
            if(!File.Exists(path)||new FileInfo(path).Length>32000000)return;
            var stack=new Stack<string>();
            string pending="";
            LocalTitle game=null;
            foreach(string line in File.ReadLines(path)){
                string token=line.Trim();
                if(token=="{"){
                    if(stack.Count>0 && IgnoreCase.Equals(stack.Peek(),"apps"))
                        list.TryGetValue("steam:"+pending,out game);
                    stack.Push(pending);
                    pending="";
                }else if(token=="}"){
                    if(stack.Count==0)return;
                    if(game!=null && stack.Peek()==game.steamId)game=null;
                    stack.Pop();
                }else if(token.StartsWith("\"")){
                    int end=token.IndexOf('"',1);
                    if(end<0)continue;
                    pending=token.Substring(1,end-1);
                    if(game==null || stack.Peek()!=game.steamId)continue;
                    int value;
                    if(!int.TryParse(token.Substring(end+1).Trim().Trim('"'),out value)||value<0)continue;
                    game.historyOwner=historyOwner;
                    if(IgnoreCase.Equals(pending,"Playtime"))game.steamMinutes=value;
                    if(IgnoreCase.Equals(pending,"LastPlayed"))game.steamLast=value;
                }
            }
        } catch(IOException){} catch(UnauthorizedAccessException){}
    }
    static void FindSteam(Dictionary<string,LocalTitle> list) {
        var roots=new HashSet<string>(IgnoreCase){
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam")
        };
        var user=RegistryText(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath");
        if(LocalPath(user)) roots.Add(user.Replace('/','\\'));
        foreach(var root in roots) {
            var libraries=new HashSet<string>(IgnoreCase){root};
            try {
                string folders=File.ReadAllText(Path.Combine(root,"steamapps","libraryfolders.vdf"));
                foreach(Match m in Regex.Matches(folders,"\"path\"\\s+\"([^\"]+)\"",RegexOptions.IgnoreCase)){
                    string path=m.Groups[1].Value.Replace(@"\\",@"\");
                    if(LocalPath(path))libraries.Add(path);
                }
            }catch{}
            foreach(string library in libraries){
                string apps=Path.Combine(library,"steamapps");
                foreach(string file in GameFiles(apps,"appmanifest_*.acf"))try {
                    string text=File.ReadAllText(file), app=Value(text,"appid"), name=Value(text,"name");
                    uint number;
                    if(!uint.TryParse(app,out number)||number==0||app!=number.ToString()||app=="228980"||
                        Path.GetFileName(file)!="appmanifest_"+app+".acf"||String.IsNullOrWhiteSpace(name)||
                        !Directory.Exists(ChildPath(Path.Combine(apps,"common"),Value(text,"installdir"))))continue;
                    string key="steam:"+app;
                    list[key]=new LocalTitle{key=key,name=name,platform="Steam",steamId=app,steamRoot=root,
                        installFolder=ChildPath(Path.Combine(apps,"common"),Value(text,"installdir")),target="steam://rungameid/"+app};
                }catch{}
            }
            ReadSteamHistory(root,list);
            int budget=12000000;
            foreach(var game in list.Values.Where(g=>g.platform=="Steam" && g.cover=="")){
                if(budget<=0)break;
                game.cover=Capsule(root,game.steamId);
                budget-=game.cover.Length;
            }
        }
    }
    static string AppCover(string path){
        if(!LocalPath(path)||!File.Exists(path))return "";
        try {
            using(var icon=Icon.ExtractAssociatedIcon(path))
            using(var image=new Bitmap(216,324))
            using(var canvas=Graphics.FromImage(image))
            using(var bytes=new MemoryStream()){
                canvas.Clear(Color.FromArgb(27,36,64));
                using(var bitmap=icon.ToBitmap()){
                    canvas.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    canvas.DrawImage(bitmap,new Rectangle(60,114,96,96));
                }
                image.Save(bytes,ImageFormat.Jpeg);
                return "data:image/jpeg;base64,"+Convert.ToBase64String(bytes.ToArray());
            }
        } catch {return "";}
    }
    static LocalTitle ReadExecutableDetails(LocalTitle game,string file,bool preferProductName=false){
        if(!LocalPath(file)||!File.Exists(file))return game;
        game.cover=AppCover(file);
        try {
            var info=FileVersionInfo.GetVersionInfo(file);
            if(preferProductName && !String.IsNullOrWhiteSpace(info.ProductName))game.name=info.ProductName.Trim();
            game.publisher=info.CompanyName;
            game.version=info.ProductVersion;
        }catch(IOException){} catch(System.ComponentModel.Win32Exception){} catch(UnauthorizedAccessException){}
        return game;
    }
    static void FindEpic(Dictionary<string,LocalTitle> list) {
        var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),@"Epic\EpicGamesLauncher\Data\Manifests");
        foreach(var file in GameFiles(path,"*.item"))try {
            var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
            string app=(string)data["AppName"],name=(string)data["DisplayName"];
            if(String.IsNullOrWhiteSpace(name)||!Regex.IsMatch(app,@"^[a-zA-Z0-9._-]+$")||
               (data.ContainsKey("bIsIncompleteInstall") && true.Equals(data["bIsIncompleteInstall"]))||
               !File.Exists(ChildPath((string)data["InstallLocation"],(string)data["LaunchExecutable"])))continue;
            var key="epic:"+app;
            list[key]=ReadExecutableDetails(new LocalTitle{key=key,platform="Epic",name=name,installFolder=(string)data["InstallLocation"],
                target="com.epicgames.launcher://apps/"+app+"?action=launch&silent=true"},
                ChildPath((string)data["InstallLocation"],(string)data["LaunchExecutable"]));
        }catch{}
    }
    static void FindRegistryGames(Dictionary<string,LocalTitle> list,bool gog){
        foreach(var view in new[]{RegistryView.Registry32,RegistryView.Registry64})try{
            using(var machine=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,view))
            using(var group=machine.OpenSubKey(gog?@"SOFTWARE\GOG.com\Games":@"SOFTWARE\Ubisoft\Launcher\Installs")){
                if(group==null) continue;
                foreach(string app in group.GetSubKeyNames())try{
                    if(!Regex.IsMatch(app,"^[0-9]+$"))continue;
                    using(var row=group.OpenSubKey(app)){
                        string dir=row.GetValue(gog?"path":"InstallDir") as string;
                        if(!LocalPath(dir)||!Directory.Exists(dir))continue;
                        string target="uplay://launch/"+app+"/0";
                        if(gog){
                            var file=row.GetValue("exe") as string;
                            if(String.IsNullOrEmpty(file))continue;
                            target=LocalPath(file)?Path.GetFullPath(file):ChildPath(dir,file);
                            if(!File.Exists(target)||!target.StartsWith(Path.GetFullPath(dir).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase)||!IgnoreCase.Equals(Path.GetExtension(target),".exe"))continue;
                        }
                        var key=(gog?"gog:":"ubisoft:")+app;
                        var title=new LocalTitle{key=key,platform=gog?"GOG":"Ubisoft",installFolder=dir,target=target,
                            name=(row.GetValue("gameName") as string)??new DirectoryInfo(dir).Name};
                        var executable=gog?target:UbisoftExecutable(machine,app,dir,title.name);
                        list[key]=ReadExecutableDetails(title,executable);
                    }
                }catch{}
            }
        }catch{}
    }
    static string UbisoftExecutable(RegistryKey machine,string app,string dir,string name){
        using(var uninstall=machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Uplay Install "+app)){
            var icon=uninstall==null?null:uninstall.GetValue("DisplayIcon") as string;
            if(!String.IsNullOrWhiteSpace(icon)){
                var match=Regex.Match(icon.Trim(),@"^""?(.+?\.exe)""?(?:,\s*-?\d+)?$",RegexOptions.IgnoreCase);
                var exe=match.Groups[1].Value;
                if(LocalPath(exe) && File.Exists(exe) && Path.GetFullPath(exe).StartsWith(
                    Path.GetFullPath(dir).TrimEnd('\\','/')+"\\",StringComparison.OrdinalIgnoreCase))return exe;
            }
        }
        var title=Regex.Replace(name,"[^a-zA-Z0-9]","");
        return GameFiles(dir,"*.exe").FirstOrDefault(exe=>IgnoreCase.Equals(title,
            Regex.Replace(Path.GetFileNameWithoutExtension(exe),"[^a-zA-Z0-9]","")));
    }
    static LocalTitle FromExe(string file,bool xiv){
        return ReadExecutableDetails(new LocalTitle{key=xiv?"xivlauncher:main":"manual:"+file.ToLowerInvariant(),
            name=xiv?"Final Fantasy XIV":Path.GetFileNameWithoutExtension(file),
            platform=xiv?"XIVLauncher":"Manual",target=file,installFolder=Path.GetDirectoryName(file)},file,!xiv);
    }
    static List<LocalTitle> Discover(string storage) {
        var list=new Dictionary<string,LocalTitle>(IgnoreCase);
        FindSteam(list);
        FindEpic(list);
        FindRegistryGames(list,true);
        FindRegistryGames(list,false);
        var xiv=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"XIVLauncher\current\XIVLauncher.exe");
        if(File.Exists(xiv)) list["xivlauncher:main"]=FromExe(xiv,true);
        if(File.Exists(storage))foreach(var path in File.ReadAllLines(storage)){
            if(LocalPath(path)&&File.Exists(path)&&IgnoreCase.Equals(Path.GetExtension(path),".exe")){
                var game=FromExe(path,false);list[game.key]=game;
            }
        }
        return list.Values.OrderBy(x=>x.name,IgnoreCase).ToList();
    }
    string ManualFile { get {return Path.Combine(root,"manual-games.txt");} }
    async void ScanGames(bool requested){
        scanRequested|=requested;
        if(scanning)return;
        scanning=true;
        lastScanStarted=DateTime.UtcNow;
        try{
            var results=await Task.Run(()=>Discover(ManualFile));
            if(IsDisposed)return;
            var tokens=installed.Values.ToDictionary(game=>game.key,game=>game.id,IgnoreCase);
            foreach(var game in results)
                if(!tokens.TryGetValue(game.key,out game.id))game.id=++nextToken;
            json.MaxJsonLength=Math.Max(json.MaxJsonLength,32*1024*1024);
            var snapshot=json.Serialize(results);
            installed.Clear();
            foreach(var game in results)installed.Add(game.id,game);
            if(scanRequested || snapshot!=lastScanSnapshot)
                Send(new {installedGames=results});
            lastScanSnapshot=snapshot;
        }catch(Exception e){if(!IsDisposed && scanRequested)Send(new{launchNotice="Scan failed: "+e.Message});}
        finally{scanning=scanRequested=false;}
    }
    void PickGame(){
        BeginInvoke(new Action(delegate{
            if(scanning){Send(new{launchNotice="Wait for the library scan to finish."});return;}
            using(var picker=new OpenFileDialog{Filter="Game executable (*.exe)|*.exe",CheckFileExists=true,RestoreDirectory=true}){
                if(picker.ShowDialog(this)!=DialogResult.OK)return;
                var file=picker.FileName;
                if(!LocalPath(file)||!IgnoreCase.Equals(Path.GetExtension(file),".exe"))return;
                try{
                    Directory.CreateDirectory(root);
                    if(!File.Exists(ManualFile)||!File.ReadAllLines(ManualFile).Contains(file,IgnoreCase))
                        File.AppendAllText(ManualFile,file+Environment.NewLine);
                    ScanGames(true);
                }catch(Exception e){Send(new {launchNotice=e.Message});}
            }
        }));
    }
    void OpenGameFolder(int id){
        LocalTitle game;
        if(!installed.TryGetValue(id,out game) || !LocalPath(game.installFolder) || !Directory.Exists(game.installFolder)){
            Send(new{launchNotice="Installation folder unavailable. Rescan your library."});
            return;
        }
        try{
            using(var opened=Process.Start(new ProcessStartInfo(game.installFolder){UseShellExecute=true,Verb="open"})){}
        }catch(Exception e){Send(new{launchNotice="Could not open folder. "+e.Message});}
    }
    static ProcessStartInfo GameStartInfo(LocalTitle g,string options){
        options=(options??"").Trim();
        if(options.Length>2048 || options.Any(Char.IsControl))
            throw new ArgumentException("Launch options must be a single line of up to 2048 characters.");
        // Only the native scan chooses the executable. Never pass game options through a shell.
        if(g.platform=="Steam" && options.Length>0){
            if(!Regex.IsMatch(g.steamId,@"\A[0-9]+\z") || !LocalPath(g.steamRoot))
                throw new InvalidOperationException("Rescan Steam games before launching.");
            string steam=Path.Combine(g.steamRoot,"steam.exe");
            if(!File.Exists(steam))throw new FileNotFoundException("Steam executable unavailable.");
            return new ProcessStartInfo(steam,"-applaunch "+g.steamId+" "+options){
                UseShellExecute=false,WorkingDirectory=g.steamRoot
            };
        }
        if(LocalPath(g.target)){
            if(!File.Exists(g.target))throw new FileNotFoundException("Game executable unavailable.");
            return new ProcessStartInfo(g.target,options){
                UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(g.target)
            };
        }
        if(options.Length>0)throw new InvalidOperationException("Set launch options in "+g.platform+".");
        return new ProcessStartInfo(g.target){UseShellExecute=true};
    }
    void LaunchGame(int id,string options,bool minimize,bool fromLuma=false){
        LocalTitle game;
        if(!installed.TryGetValue(id,out game)){Send(new{launchNotice="Refresh installed games and try again."});return;}
        try{
            using(var started=Process.Start(GameStartInfo(game,options))){}
            Send(new{launchedGame=game.key});
            if(minimize && Visible)WindowState=FormWindowState.Minimized;
        }catch(Exception e){
            if(fromLuma)RestoreLauncher(); // the notice is in this window
            Send(new{launchNotice="Could not launch: "+e.Message});
        }
    }
}
