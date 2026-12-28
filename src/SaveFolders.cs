using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

// Finds a game's saves with the Ludusavi manifest, a public list of save locations compiled from PCGamingWiki.
// Whatever this accepts is uploaded without a question, so a location that could hold anything else is left out.
// The player can always choose the folder in the game's properties.
static class SaveFolders {
    public const int MostFiles=500;
    public const long MostBytes=256L*1024*1024;

    public sealed class Title {
        public string key="",name="",platform="",steamId="",installFolder,target;
    }
    public sealed class Found {
        public FileInfo file;
        public string folder; // such as <winDocuments>/My Games/Example, which holds no user name and works on another PC
    }
    sealed class Place {
        public string path;
        public bool save,windows,limited;
        public readonly List<string> stores=new List<string>();
    }
    sealed class Entry {
        public string name,alias,steam="",gog="";
        public readonly List<string> steamExtra=new List<string>(),gogExtra=new List<string>(),folders=new List<string>(),programs=new List<string>();
        public readonly List<Place> places=new List<Place>();
    }

    static string Unquote(string text){
        text=text.Trim();
        if(text.Length>1 && text[0]=='"' && text[text.Length-1]=='"')return Regex.Replace(text.Substring(1,text.Length-2),@"\\(.)","$1");
        if(text.Length>1 && text[0]=='\'' && text[text.Length-1]=='\'')return text.Substring(1,text.Length-2).Replace("''","'");
        return text;
    }
    // Splits "key: value". A quoted key may itself hold a colon.
    static string Key(string line,out string value){
        value="";
        line=line.Trim();
        int end=0;
        if(line.StartsWith("\"",StringComparison.Ordinal))
            for(end=1;end<line.Length && line[end]!='"';end++){if(line[end]=='\\')end++;}
        else if(line.StartsWith("'",StringComparison.Ordinal))
            for(end=1;end<line.Length;end++){
                if(line[end]!='\'')continue;
                if(end+1<line.Length && line[end+1]=='\'')end++;
                else break;
            }
        if(end>=line.Length)return "";
        int colon=line.IndexOf(": ",end,StringComparison.Ordinal);
        if(colon<0)return line.EndsWith(":",StringComparison.Ordinal)?Unquote(line.Substring(0,line.Length-1)):"";
        value=Unquote(line.Substring(colon+2));
        return Unquote(line.Substring(0,colon));
    }
    // The manifest is written by a program and always uses the same indentation, so it needs no YAML library.
    static List<Entry> Read(TextReader manifest){
        var entries=new List<Entry>();
        Entry entry=null;
        Place place=null;
        string line,section="",group="",value,os="",store="";
        bool condition=false;
        Action finish=()=>{
            if(condition && place!=null && (os=="" || os=="windows")){
                place.windows=true;
                place.stores.Add(store);
            }
            condition=false;os=store="";
        };
        while((line=manifest.ReadLine())!=null){
            int indent=0;
            while(indent<line.Length && line[indent]==' ')indent++;
            if(indent==line.Length || line=="---")continue;
            if(indent<=4)finish();
            if(indent==0){
                entry=new Entry{name=Key(line,out value)};
                entries.Add(entry);
                place=null;section="";
            }else if(entry==null)continue;
            else if(indent==2){
                section=Key(line,out value);group="";place=null;
                if(section=="alias")entry.alias=value;
            }else if(section=="files"){
                if(indent==4){
                    place=new Place{path=Key(line,out value)};
                    entry.places.Add(place);
                    group="";
                }else if(place==null)continue;
                else if(indent==6 && line[6]!='-'){finish();group=Key(line,out value);if(group=="when")place.limited=true;}
                else{
                    var item=line.Trim();
                    if(group=="tags"){if(item=="- save")place.save=true;}
                    else if(group=="when"){
                        if(item.StartsWith("- ",StringComparison.Ordinal)){finish();condition=true;item=item.Substring(2);}
                        var name=Key(item,out value);
                        if(name=="os")os=value;
                        if(name=="store")store=value;
                    }
                }
            }else if(section=="steam" || section=="gog"){
                if(Key(line,out value)=="id"){if(section=="steam")entry.steam=value;else entry.gog=value;}
            }else if(section=="id"){
                if(indent==4 && line[4]!='-')group=Key(line,out value);
                else if(group=="steamExtra")entry.steamExtra.Add(line.Trim(' ','-'));
                else if(group=="gogExtra")entry.gogExtra.Add(line.Trim(' ','-'));
            }else if(section=="installDir" && indent==4)entry.folders.Add(Key(line,out value));
            else if(section=="launch" && indent==4)entry.programs.Add(Key(line,out value).Split('/').Last());
        }
        finish();
        return entries;
    }
    static string Plain(string name){
        return new string((name??"").Where(Char.IsLetterOrDigit).ToArray()).ToLowerInvariant();
    }
    static Entry Only(IEnumerable<Entry> entries){
        var two=entries.Take(2).ToList();
        return two.Count==1?two[0]:null;
    }
    static Entry Match(List<Entry> entries,Title title){
        if(title.platform=="Steam" && title.steamId!=""){
            var known=Only(entries.Where(e=>e.steam==title.steamId))??Only(entries.Where(e=>e.steamExtra.Contains(title.steamId)));
            if(known!=null)return known;
        }
        if(title.platform=="GOG"){
            var id=title.key.Substring(title.key.IndexOf(':')+1);
            var known=Only(entries.Where(e=>e.gog==id))??Only(entries.Where(e=>e.gogExtra.Contains(id)));
            if(known!=null)return known;
        }
        var name=Plain(title.name);
        if(name.Length<2)return null;
        var names=new HashSet<string>(entries.Where(e=>Plain(e.name)==name).Select(e=>e.alias??e.name));
        var found=names.Count==1?Only(entries.Where(e=>e.name==names.First() && e.alias==null)):null;
        // The name of a program added by hand can be anything, such as "Launcher". Its file or folder has to fit as well.
        if(found!=null && title.platform=="Manual" &&
            !found.programs.Contains(Path.GetFileName(title.target??""),StringComparer.OrdinalIgnoreCase) &&
            !found.folders.Contains(Path.GetFileName((title.installFolder??"").TrimEnd('\\','/')),StringComparer.OrdinalIgnoreCase))return null;
        return found;
    }

    // Folders that many programs share. None of them says which game a file belongs to.
    static readonly HashSet<string> Shared=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
        "My Games","Saved Games","Games","Save","Saves","SaveGames","Savegame","Documents","My Documents","Desktop","Downloads","Pictures",
        "Videos","Music","OneDrive","AppData","Local","LocalLow","Roaming","Packages","Programs","Temp","Steam","GOG.com","Epic Games",
        "Ubisoft","EA Games","Electronic Arts","Rockstar Games","Godot","app_userdata","Unity","UnrealEngine","Microsoft","Microsoft Games"
    };
    static readonly HashSet<string> Private=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
        "Google","Mozilla","Discord","BraveSoftware","Nexus","Credentials","Protect","Startup","Temp"
    };
    static readonly HashSet<string> SkippedFolders=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
        "Cache","Code Cache","GPUCache","ShaderCache","Crashes","CrashReportClient","Logs","Unity"
    };
    static readonly HashSet<string> SkippedFiles=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
        ".exe",".dll",".sys",".msi",".bat",".cmd",".ps1",".lnk",".log",".dmp",".mdmp",".pdb",".tmp"
    };
    static readonly string[] Bases={"<base>","<home>","<winAppData>","<winLocalAppData>","<winLocalAppDataLow>","<winDocuments>","<winSavedGames>","<winPublic>","<winProgramData>"};

    // Documents and Saved Games can be moved, for example into OneDrive, so they are not looked up below <home>.
    static string Common(string path){
        path=path.Replace('\\','/').TrimEnd('/');
        foreach(var pair in new[]{new[]{"<home>/AppData/LocalLow/","<winLocalAppDataLow>/"},new[]{"<home>/AppData/Local/","<winLocalAppData>/"},
            new[]{"<home>/AppData/Roaming/","<winAppData>/"},new[]{"<home>/Documents/","<winDocuments>/"},new[]{"<home>/Saved Games/","<winSavedGames>/"}})
            if(path.StartsWith(pair[0],StringComparison.OrdinalIgnoreCase))return pair[1]+path.Substring(pair[0].Length);
        return path;
    }
    // The parts of a usable path, with the first one a base folder. Null when the path is too broad or unusual.
    static string[] Parts(string path){
        var steam=Regex.Match(path,@"\A<root>/userdata/(?:<storeUserId>|\*)/([0-9]+)(?:/|\z)");
        var ubisoft=Regex.Match(path,@"\A<root>/savegames/(?:<storeUserId>|\*)/([0-9]+)(?:/|\z)");
        if(steam.Success)path="<steam>"+path.Substring(6);
        else if(ubisoft.Success)path="<ubisoft>"+path.Substring(6);
        path=path.Replace("<storeUserId>","*");
        var parts=path.Split('/');
        var names=parts.Skip(1).ToArray();
        if(names.Length==0 || names.Any(n=>n.Length==0 || n=="." || n==".." || n.Contains("**") || n.IndexOfAny(new[]{'<','>','[',']','{','}',':','|','"'})>=0 ||
            n.EndsWith(".",StringComparison.Ordinal) || n.EndsWith(" ",StringComparison.Ordinal)))return null;
        if(steam.Success || ubisoft.Success)return parts;
        if(!Bases.Contains(parts[0]))return null;
        if(parts[0]=="<base>")return names.Any(n=>n.Any(Char.IsLetterOrDigit))?parts:null;
        if(names.Any(Private.Contains) || names[0].StartsWith(".",StringComparison.Ordinal))return null;
        // One part has to name the game or its studio.
        return names.Any(n=>n.IndexOfAny(new[]{'*','?'})<0 && !Shared.Contains(n))?parts:null;
    }
    static bool StoreFits(Place place,string platform){
        if(!place.limited)return true;
        if(!place.windows)return false;
        string store=platform=="Steam"?"steam":platform=="GOG"?"gog":platform=="Epic"?"epic":platform=="Ubisoft"?"uplay":"";
        // Ubisoft's launcher keeps the saves of its games from every store.
        return place.stores.Any(s=>s=="" || s==store || (s=="uplay" && place.path.StartsWith("<root>/savegames/",StringComparison.Ordinal)));
    }

    // The usable locations for a game, whether or not they exist on this PC.
    public static List<string> Places(TextReader manifest,Title title){
        var entries=Read(manifest);
        var entry=Match(entries,title);
        var result=new List<string>();
        if(entry==null)return result;
        var others=entries.Where(e=>e!=entry).SelectMany(e=>e.places).Where(p=>p.save && (!p.limited || p.windows)).Select(p=>Common(p.path)).ToList();
        foreach(var place in entry.places){
            if(!place.save || !StoreFits(place,title.platform))continue;
            var path=Common(place.path);
            var parts=Parts(path);
            if(parts==null)continue;
            // A folder with another game's saves inside belongs to a studio, not to this game.
            if(parts[0]!="<base>" && others.Any(other=>other.StartsWith(path+"/",StringComparison.OrdinalIgnoreCase)))continue;
            result.Add(String.Join("/",parts));
        }
        return result.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    static bool Link(FileSystemInfo item){return (item.Attributes&FileAttributes.ReparsePoint)!=0;}
    static void Walk(DirectoryInfo folder,string name,int depth,List<Found> result){
        if(depth>16)return;
        foreach(var file in folder.EnumerateFiles())Add(file,name,result);
        foreach(var child in folder.EnumerateDirectories())
            if(!Link(child) && !SkippedFolders.Contains(child.Name))Walk(child,name+"/"+child.Name,depth+1,result);
    }
    static void Add(FileInfo file,string folder,List<Found> result){
        if(!Link(file) && !SkippedFiles.Contains(file.Extension))result.Add(new Found{file=file,folder=folder});
    }
    static void Follow(DirectoryInfo folder,string name,string[] parts,int index,List<Found> result){
        var part=parts[index];
        bool last=index==parts.Length-1;
        IEnumerable<FileSystemInfo> matches;
        if(part.IndexOfAny(new[]{'*','?'})<0){
            var path=Path.Combine(folder.FullName,part);
            matches=Directory.Exists(path)?new FileSystemInfo[]{new DirectoryInfo(path)}:
                last && File.Exists(path)?new FileSystemInfo[]{new FileInfo(path)}:new FileSystemInfo[0];
        }else{
            // Windows' own wildcards also match short 8.3 names.
            var pattern=new Regex(@"\A"+Regex.Escape(part).Replace(@"\*",".*").Replace(@"\?",".")+@"\z",RegexOptions.IgnoreCase);
            matches=folder.EnumerateFileSystemInfos().Where(item=>pattern.IsMatch(item.Name));
        }
        foreach(var match in matches.ToList()){
            if(Link(match))continue;
            var child=match as DirectoryInfo;
            if(child==null){if(last)Add((FileInfo)match,name,result);}
            else if(last)Walk(child,name+"/"+child.Name,0,result);
            else Follow(child,name+"/"+child.Name,parts,index+1,result);
        }
    }
    public static List<Found> Files(IEnumerable<string> places,IDictionary<string,string> roots){
        var result=new List<Found>();
        foreach(var place in places){
            var parts=place.Split('/');
            string root;
            if(!roots.TryGetValue(parts[0],out root) || String.IsNullOrEmpty(root) || !Directory.Exists(root))continue;
            Follow(new DirectoryInfo(root),parts[0],parts,1,result);
        }
        return result.GroupBy(f=>f.file.FullName,StringComparer.OrdinalIgnoreCase).Select(g=>g.First()).ToList();
    }
    // Where a stored location is on this PC, or null. Only used to open the restore dialog there.
    public static string Locate(string folder,IDictionary<string,string> roots){
        var parts=(folder??"").Split('/');
        string root;
        if(!roots.TryGetValue(parts[0],out root) || String.IsNullOrEmpty(root) ||
            parts.Skip(1).Any(p=>p.Length==0 || p.Trim('.',' ').Length==0 || p.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || p.IndexOfAny(new[]{'\\',':'})>=0))return null;
        var path=parts.Skip(1).Aggregate(root,Path.Combine);
        return Directory.Exists(path)?path:null;
    }
}
