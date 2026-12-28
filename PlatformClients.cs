using System;
using System.IO;
using System.Diagnostics;
using Microsoft.Win32;

partial class BrowserHost {
    sealed class PlatformClient {
        public readonly string Name, Exe, Site;
        public readonly string[] Directories;
        public PlatformClient(string name,string exe,string site,params string[] dirs) {
            Name=name; Exe=exe; Site=site; Directories=dirs;
        }
    }

    static PlatformClient FindProvider(string platform) {
        switch(platform) {
            case "Steam":
                return new PlatformClient("Steam","steam.exe","https://store.steampowered.com/about/","Steam");
            case "Epic Games":
            case "Epic":
                return new PlatformClient("Epic Games","EpicGamesLauncher.exe","https://store.epicgames.com/en-US/download",
                    @"Epic Games\Launcher\Portal\Binaries\Win64",@"Epic Games\Launcher\Portal\Binaries\Win32");
            case "GOG Galaxy":
            case "GOG":
                return new PlatformClient("GOG Galaxy","GalaxyClient.exe","https://www.gog.com/galaxy","GOG Galaxy",@"GOG.com\Galaxy");
            case "Ubisoft Connect":
            case "Ubisoft":
                return new PlatformClient("Ubisoft Connect","UbisoftConnect.exe","https://www.ubisoft.com/en-us/ubisoft-connect",
                    @"Ubisoft\Ubisoft Game Launcher");
            case "XIVLauncher":
                return new PlatformClient("XIVLauncher","XIVLauncher.exe","https://goatcorp.github.io/",@"XIVLauncher\current");
            default:return null;
        }
    }

    static string VerifiedClient(string path,PlatformClient provider) {
        if(string.IsNullOrWhiteSpace(path))return null;
        try {
            path=path.Trim().Trim('"');
            if(!LocalPath(path))return null;
            path=Path.GetFullPath(path);
            if(!string.Equals(Path.GetFileName(path),provider.Exe,StringComparison.OrdinalIgnoreCase))return null;
            return File.Exists(path)?path:null;
        }catch{return null;}
    }

    static string PlatformPath(PlatformClient provider) {
        if(provider==null)return null;
        var folders=provider.Name=="XIVLauncher"
            ? new[]{Environment.SpecialFolder.LocalApplicationData}
            : new[]{Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86};
        foreach(var folder in folders){
            string rootPath=Environment.GetFolderPath(folder);
            if(string.IsNullOrEmpty(rootPath))continue;
            foreach(string dir in provider.Directories){
                string file=VerifiedClient(Path.Combine(rootPath,dir,provider.Exe),provider);
                if(file!=null)return file;
            }
        }
        foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})try {
            using(var machine=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,view)){
                using(var key=machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\"+provider.Exe)){
                    var file=VerifiedClient(key==null?null:key.GetValue(null) as string,provider);
                    if(file!=null)return file;
                }
                string subkey=provider.Name=="Steam"?@"SOFTWARE\Valve\Steam":
                    provider.Name=="GOG Galaxy"?@"SOFTWARE\GOG.com\GalaxyClient":
                    provider.Name=="Ubisoft Connect"?@"SOFTWARE\Ubisoft\Launcher":null;
                if(subkey==null)continue;
                using(var key=machine.OpenSubKey(subkey)){
                    if(key==null)continue;
                    var dir=key.GetValue(provider.Name=="Ubisoft Connect"?"InstallDir":"InstallPath") as string;
                    if(!LocalPath(dir))continue;
                    var file=VerifiedClient(Path.Combine(dir,provider.Exe),provider);
                    if(file!=null)return file;
                }
            }
        }catch{}
        return null;
    }

    static bool ClientAvailable(string platform) {
        return PlatformPath(FindProvider(platform))!=null;
    }

    void OpenPlatform(string platform) {
        var provider=FindProvider(platform);
        if(provider==null){Send(new{launchNotice="Unknown platform."});return;}
        var path=PlatformPath(provider);
        if(path==null){
            Send(new{launchNotice=provider.Name+" was not found. Opening its download page. Nexus has no account authorization."});
            Send(new{popup=provider.Site});
            return;
        }
        try {
            using(var client=Process.Start(new ProcessStartInfo(path){
                WorkingDirectory=Path.GetDirectoryName(path),UseShellExecute=false
            })){}
            Send(new{launchNotice="Sign in inside "+provider.Name+". This does not authorize Nexus to access your account."});
        }catch(Exception e){
            Send(new{launchNotice="Could not open "+provider.Name+". "+e.Message});
        }
    }
}
