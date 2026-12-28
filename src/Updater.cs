using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using Microsoft.Win32;

// Swaps the installed bin and ui folders while Nexus is closed, starts the new version and watches it.
// If that version does not report a working window, the old folders come back. Runs from a copy outside
// the install folder. Saved data and sign-ins live in %LOCALAPPDATA%\Nexus\Profiles and are not touched.
// Nexus Updater.exe install|back <install folder> <Nexus process id> <new build> <old build> [--hidden]
static class NexusUpdater {
    static readonly string[] Parts={"bin","ui"};
    static readonly string State=AppDomain.CurrentDomain.BaseDirectory;
    static string app,hidden;

    static int Main(string[] args){
        bool owner;
        using(var single=new Mutex(true,@"Local\NexusUpdater",out owner)){
            if(!owner || args.Length<5)return 1;
            app=args[1];
            hidden=args.Contains("--hidden")?" --hidden":"";
            int build=Int32.Parse(args[3]),old=Int32.Parse(args[4]);
            if(!WaitForNexus(Int32.Parse(args[2]))){Log("Nexus did not close, nothing changed");return 1;}
            return args[0]=="back"?GoBack(old):Install(build,old);
        }
    }
    static int Install(int build,int old){
        var started=Path.Combine(State,"started.txt");
        try{
            File.Delete(started);
            var previous=Path.Combine(app,"previous");
            Remove(previous);
            Directory.CreateDirectory(previous);
            foreach(var part in Parts)Move(Path.Combine(app,part),Path.Combine(previous,part));
            foreach(var part in Parts)Move(Path.Combine(app,"next",part),Path.Combine(app,part));
        }catch(Exception e){
            Log("Build "+build+" could not be put in place: "+e.Message);
            Restore();
            Start("--noupdate"+hidden);
            return 1;
        }
        string problem;
        using(var nexus=Start("--updated"+hidden))problem=Watch(nexus,started);
        if(problem==null){
            using(var key=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NexusLauncher_is1",true))
                if(key!=null)key.SetValue("DisplayVersion","1.0."+build);
            Log("Updated from build "+old+" to "+build);
            return 0;
        }
        Log("Build "+build+" failed: "+problem);
        File.AppendAllText(Path.Combine(State,"failed.txt"),build+Environment.NewLine);
        File.WriteAllText(Path.Combine(State,"note.txt"),"Build "+build+" did not start properly, so Nexus went back to build "+old+".");
        Restore();
        Start("--noupdate"+hidden);
        return 1;
    }
    static int GoBack(int old){
        File.AppendAllText(Path.Combine(State,"failed.txt"),old+Environment.NewLine);
        Restore();
        Log("Went back from build "+old);
        Start("--noupdate");
        return 0;
    }
    // Nexus writes "ok" once its page works. Null means success.
    static string Watch(Process nexus,string started){
        if(nexus==null)return "it could not be started";
        for(var watch=Stopwatch.StartNew();watch.Elapsed.TotalSeconds<90;Thread.Sleep(250)){
            if(File.Exists(started)){
                string result;
                try{result=File.ReadAllText(started);}catch(IOException){continue;}
                if(result=="ok")return null;
                Stop(nexus);
                return result;
            }
            if(nexus.HasExited)return "it closed right after starting";
        }
        Stop(nexus);
        return "its window did not load";
    }
    static void Stop(Process nexus){
        try{nexus.Kill();nexus.WaitForExit(10000);}
        catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
    }
    static Process Start(string arguments){
        try{
            return Process.Start(new ProcessStartInfo(Path.Combine(app,"bin","Nexus Launcher.exe"),arguments){
                UseShellExecute=false,WorkingDirectory=State
            });
        }catch(Exception e){Log("Start failed: "+e.Message);return null;}
    }
    // Every part that has a previous copy goes back. Parts that were never moved stay.
    static void Restore(){
        var discarded=Path.Combine(app,"discarded");
        try{
            Remove(discarded);
            Directory.CreateDirectory(discarded);
            foreach(var part in Parts){
                var kept=Path.Combine(app,"previous",part);
                if(!Directory.Exists(kept))continue;
                var current=Path.Combine(app,part);
                if(Directory.Exists(current))Move(current,Path.Combine(discarded,part));
                Move(kept,current);
            }
            Remove(discarded);
        }catch(Exception e){Log("Restore: "+e.Message);}
    }
    static bool WaitForNexus(int id){
        try{using(var nexus=Process.GetProcessById(id))return nexus.WaitForExit(30000);}
        catch(ArgumentException){return true;}
    }
    // WebView2 and virus scanners can hold the files for a moment after Nexus closes.
    static void Retry(Action action){
        for(var watch=Stopwatch.StartNew();;Thread.Sleep(300)){
            try{action();return;}
            catch(IOException){if(watch.Elapsed.TotalSeconds>30)throw;}
            catch(UnauthorizedAccessException){if(watch.Elapsed.TotalSeconds>30)throw;}
        }
    }
    static void Move(string from,string to){Retry(()=>Directory.Move(from,to));}
    static void Remove(string folder){Retry(()=>{if(Directory.Exists(folder))Directory.Delete(folder,true);});}
    static void Log(string line){
        try{File.AppendAllText(Path.Combine(State,"log.txt"),DateTime.Now.ToString("s")+" "+line+Environment.NewLine);}
        catch(IOException){}
    }
}
