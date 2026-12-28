// Checks which save folders Nexus finds by itself. Compile with csc and src/SaveFolders.cs.
// Pass the path of the real manifest to also check well-known games and the locations of every game in it.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

static class CheckSaves {
    const string Manifest=@"---
""Colon: The Game"":
  files:
    ""<winDocuments>/My Games/Colon/Saves"":
      tags:
        - config
        - save
      when:
        - os: windows
    ""<winDocuments>/My Games/Colon/settings.ini"":
      tags:
        - config
    ""<home>/Library/Colon"":
      tags:
        - save
      when:
        - os: mac
    ""<home>/AppData/LocalLow/Studio/Colon/*.sav"":
      tags:
        - save
    ""<root>/userdata/<storeUserId>/100/remote"":
      tags:
        - save
      when:
        - os: windows
          store: steam
    ""<winAppData>/ColonGog"":
      tags:
        - save
      when:
        - store: gog
  gog:
    id: 900
  id:
    steamExtra:
      - 101
  steam:
    id: 100
Colon Old:
  alias: ""Colon: The Game""
Broad:
  files:
    <base>:
      tags:
        - save
    ""<base>/*"":
      tags:
        - save
    <winDocuments>:
      tags:
        - save
    ""<winDocuments>/My Games"":
      tags:
        - save
    ""<winDocuments>/My Games/*"":
      tags:
        - save
    <winDocuments>/Studio:
      tags:
        - save
    ""<winDocuments>/../Broad"":
      tags:
        - save
    ""<winAppData>/Broad/**/*.sav"":
      tags:
        - save
    ""<winLocalAppData>/Google/Broad"":
      tags:
        - save
    <home>/.ssh:
      tags:
        - save
    ""C:/Broad"":
      tags:
        - save
    <winDir>/broad.ini:
      tags:
        - save
    ""<root>/userdata/<storeUserId>"":
      tags:
        - save
    <winAppData>/NotTagged: {}
  steam:
    id: 200
Studio Game:
  files:
    <winDocuments>/Studio/Game:
      tags:
        - save
  installDir:
    StudioGame: {}
  launch:
    <base>/bin/studio.exe:
      - when:
          - os: windows
  steam:
    id: 300
Twin!:
  files:
    <winAppData>/TwinA:
      tags:
        - save
Twin:
  files:
    <winAppData>/TwinB:
      tags:
        - save
";
    static int checks;
    static void Expect(bool passed,string what){
        checks++;
        if(!passed){Console.Error.WriteLine("FAIL "+what);Environment.Exit(1);}
    }
    static string Places(string text,SaveFolders.Title title){return String.Join("|",SaveFolders.Places(new StringReader(text),title));}
    static SaveFolders.Title Steam(string id,string name="?"){
        return new SaveFolders.Title{key="steam:"+id,platform="Steam",steamId=id,name=name};
    }
    static string Put(string root,string path,string text="save"){
        var file=path.Split('/').Aggregate(root,Path.Combine);
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        File.WriteAllText(file,text);
        return file;
    }
    static void Main(string[] args){
        var steam="<winDocuments>/My Games/Colon/Saves|<winLocalAppDataLow>/Studio/Colon/*.sav|<steam>/userdata/*/100/remote";
        Expect(Places(Manifest,Steam("100"))==steam,"Steam game by its number: "+Places(Manifest,Steam("100")));
        Expect(Places(Manifest,Steam("101"))==steam,"another edition's number");
        Expect(Places(Manifest,Steam("999"))=="","unknown number");
        Expect(Places(Manifest.Replace("\n","\r\n").Replace("\r\r","\r"),Steam("100"))==steam,"Windows line ends");
        Expect(Places(Manifest,new SaveFolders.Title{key="gog:900",platform="GOG",name="?"})==
            "<winDocuments>/My Games/Colon/Saves|<winLocalAppDataLow>/Studio/Colon/*.sav|<winAppData>/ColonGog","GOG game");
        var epic="<winDocuments>/My Games/Colon/Saves|<winLocalAppDataLow>/Studio/Colon/*.sav";
        Expect(Places(Manifest,new SaveFolders.Title{key="epic:x",platform="Epic",name="Colon™: The Game"})==epic,"Epic game by name");
        Expect(Places(Manifest,new SaveFolders.Title{key="epic:x",platform="Epic",name="Colon Old"})==epic,"earlier name");
        Expect(Places(Manifest,new SaveFolders.Title{key="epic:x",platform="Epic",name="Twin"})=="","two games with the same name");
        Expect(Places(Manifest,Steam("200"))=="","locations that are too broad: "+Places(Manifest,Steam("200")));
        Func<string,string,string> manual=(folder,program)=>Places(Manifest,new SaveFolders.Title{
            key="manual:x",platform="Manual",name="Studio Game",installFolder=folder,target=Path.Combine(folder,program)});
        Expect(manual("other","other.exe")=="","hand-added program with only the name in common");
        Expect(manual("StudioGame","other.exe")!="" && manual("other","studio.exe")!="","hand-added program that fits");

        var root=Path.Combine(Path.GetTempPath(),"nexus-saves-"+Guid.NewGuid().ToString("N"));
        try{
            var roots=new Dictionary<string,string>{{"<winDocuments>",Path.Combine(root,"Moved documents")},
                {"<winLocalAppDataLow>",Path.Combine(root,"Low")},{"<steam>",Path.Combine(root,"Steam")},{"<winAppData>",null}};
            Put(root,"Moved documents/My Games/Colon/Saves/one/slot.dat");
            Put(root,"Moved documents/My Games/Colon/Saves/two/slot.dat");
            Put(root,"Moved documents/My Games/Colon/Saves/Logs/a.txt");
            Put(root,"Moved documents/My Games/Colon/Saves/tool.exe");
            Put(root,"Moved documents/My Games/Colon/settings.ini");
            Put(root,"Moved documents/taxes.pdf");
            Put(root,"Low/Studio/Colon/a.sav");
            Put(root,"Low/Studio/Colon/a.sav2");
            Put(root,"Steam/userdata/7/100/remote/cloud.dat");
            Put(root,"Steam/userdata/7/200/remote/cloud.dat");
            var found=SaveFolders.Files(SaveFolders.Places(new StringReader(Manifest),Steam("100")),roots);
            var list=String.Join("|",found.Select(f=>f.folder+"/"+f.file.Name).OrderBy(f=>f,StringComparer.Ordinal));
            Expect(list=="<steam>/userdata/7/100/remote/cloud.dat|<winDocuments>/My Games/Colon/Saves/one/slot.dat|"+
                "<winDocuments>/My Games/Colon/Saves/two/slot.dat|<winLocalAppDataLow>/Studio/Colon/a.sav","files: "+list);
            Expect(SaveFolders.Locate("<winDocuments>/My Games/Colon/Saves/one",roots)==
                Path.Combine(root,"Moved documents","My Games","Colon","Saves","one"),"restore opens the folder");
            foreach(var bad in new[]{"<winDocuments>/../Low","<winDocuments>/..\\Low","<winDocuments>//etc","<winDocuments>/C:","<winDocuments>/missing","<winAppData>/x","/etc","",null})
                Expect(SaveFolders.Locate(bad,roots)==null,"restore location "+bad);
        }finally{if(Directory.Exists(root))Directory.Delete(root,true);}

        if(args.Length>0){
            var text=File.ReadAllText(args[0]);
            foreach(var game in new[]{new[]{"1245620","<winAppData>/EldenRing/*"},new[]{"1145360","<winDocuments>/Saved Games/Hades"},
                new[]{"413150","<winAppData>/StardewValley/Saves"},new[]{"1091500","<winSavedGames>/CD Projekt Red/Cyberpunk 2077"},
                new[]{"292030","<winDocuments>/The Witcher 3/gamesaves/*.sav"},new[]{"367520","<winLocalAppDataLow>/Team Cherry/Hollow Knight/*.dat"}}){
                var places=SaveFolders.Places(new StringReader(text),Steam(game[0]));
                Expect(places.Contains(game[1]),game[0]+": "+String.Join("|",places));
            }
        }
        Console.WriteLine(checks+" save folder checks passed");
    }
}
