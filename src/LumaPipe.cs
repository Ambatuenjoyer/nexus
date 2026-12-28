using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;

// Feeds the Games menu in Luma's top bar: one JSON request, one JSON reply. Both sides are described in README.md.
// Only the signed-in user on this PC can connect, and only an installed Luma gets an answer. A game is started by
// the key of a title Nexus found itself, never by a path or arguments from the request.
partial class BrowserHost {
    const string LumaPipeName="Nexus.v1";
    const int LumaMaxRequest=4096;
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe,out uint id);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint id);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder path,ref int size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    readonly CancellationTokenSource lumaStop=new CancellationTokenSource();
    readonly AutoResetEvent recentArrived=new AutoResetEvent(false);
    // The page's order: it also knows when a game was started or recorded here. Only used on the window's thread.
    List<RecentGame> recentGames=new List<RecentGame>();
    readonly Dictionary<string,Tuple<string,string>> lumaPictures=new Dictionary<string,Tuple<string,string>>();
    sealed class RecentGame { public string key {get;set;} public long last {get;set;} }

    void StartLumaPipe(){
        // Luma opens Nexus from here when it is not running.
        try{Microsoft.Win32.Registry.SetValue(@"HKEY_CURRENT_USER\Software\Nexus","Path",Application.ExecutablePath);}
        catch(UnauthorizedAccessException error){Log(error.ToString());}
        catch(IOException error){Log(error.ToString());}
        for(int i=0;i<2;i++)new Thread(ServeLuma){IsBackground=true,Name="luma-pipe"}.Start();
    }
    static NamedPipeServerStream OpenLumaPipe(){
        var rules=new PipeSecurity();
        rules.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
        rules.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.ReadWrite|PipeAccessRights.CreateNewInstance,AccessControlType.Allow));
        return new NamedPipeServerStream(LumaPipeName,PipeDirection.InOut,2,PipeTransmissionMode.Message,PipeOptions.Asynchronous,LumaMaxRequest,65536,rules);
    }
    void ServeLuma(){
        while(!lumaStop.IsCancellationRequested){
            try{
                using(var pipe=OpenLumaPipe()){
                    pipe.WaitForConnectionAsync(lumaStop.Token).GetAwaiter().GetResult();
                    // A client that connects and then says nothing must not block the next one.
                    using(var limit=CancellationTokenSource.CreateLinkedTokenSource(lumaStop.Token))
                    using(limit.Token.Register(()=>{try{pipe.Dispose();}catch(ObjectDisposedException){}})){
                        limit.CancelAfter(5000);
                        var reply=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(AnswerLuma(pipe)));
                        pipe.Write(reply,0,reply.Length);
                        pipe.WaitForPipeDrain();
                    }
                }
            }
            catch(OperationCanceledException){} catch(ObjectDisposedException){} catch(IOException){}
            catch(Exception error){
                Log("Luma pipe: "+error);
                if(lumaStop.Token.WaitHandle.WaitOne(5000))return;
            }
        }
    }
    static object LumaError(string text){return new {error=text};}
    object AnswerLuma(NamedPipeServerStream pipe){
        var all=new MemoryStream();
        var buffer=new byte[LumaMaxRequest];
        do{
            int n=pipe.Read(buffer,0,buffer.Length);
            if(n==0)break;
            all.Write(buffer,0,n);
            if(all.Length>LumaMaxRequest)return LumaError("Request too large.");
        }while(!pipe.IsMessageComplete);
        if(!FromLuma(pipe))return LumaError("Only Luma can use this connection.");
        Dictionary<string,object> request;
        try{request=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(all.ToArray()));}
        catch(ArgumentException){request=null;} catch(InvalidOperationException){request=null;}
        object op=null,key=null;
        if(request!=null){request.TryGetValue("op",out op);request.TryGetValue("key",out key);}
        try{
            switch(op as string){
                case "list":
                    recentArrived.Reset();
                    if(OnWindow(()=>{if(backendReady)Send(new {recentGames=true});return backendReady;}))recentArrived.WaitOne(1000);
                    return OnWindow(()=>LumaGames());
                case "now": return OnWindow<object>(()=>new {playing=LumaPlaying(false)});
                case "open": return OnWindow<object>(()=>{RestoreLauncher();return new {ok=true};});
                case "launch": return OnWindow(()=>LaunchFromLuma(key as string));
            }
        }
        catch(TimeoutException){return LumaError("Nexus is busy.");}
        catch(InvalidOperationException){return LumaError("Nexus is closing.");}
        return LumaError("Unknown request.");
    }
    T OnWindow<T>(Func<T> work){
        var run=BeginInvoke(work);
        if(!run.AsyncWaitHandle.WaitOne(2000))throw new TimeoutException();
        return (T)EndInvoke(run);
    }
    // The two places Luma installs itself to. Programs of other users and web pages never get this far.
    static bool FromLuma(NamedPipeServerStream pipe){
        uint id;
        if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out id))return false;
        var process=OpenProcess(0x1000,false,id); // PROCESS_QUERY_LIMITED_INFORMATION
        if(process==IntPtr.Zero)return false;
        try{
            var path=new StringBuilder(1024);
            int size=path.Capacity;
            if(!QueryFullProcessImageName(process,0,path,ref size))return false;
            return new[]{
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs")
            }.Any(folder=>IgnoreCase.Equals(path.ToString(),Path.Combine(folder,@"Luma\shell\luma-shell.exe")));
        }finally{CloseHandle(process);}
    }
    void ReadRecentGames(Request request){
        var rows=json.Deserialize<List<RecentGame>>(request.payload??"");
        if(rows!=null)recentGames=rows;
        recentArrived.Set();
    }
    object LumaGames(){
        var byKey=installed.Values.ToDictionary(game=>game.key,IgnoreCase);
        var known=recentGames.Where(row=>row.key!=null && byKey.ContainsKey(row.key)).ToArray();
        return new {
            total=known.Length,
            games=known.Take(5).Select(row=>new {
                byKey[row.key].key,byKey[row.key].name,byKey[row.key].platform,row.last,icon=LumaPicture(byKey[row.key],64,64)
            }).ToArray(),
            playing=LumaPlaying(true)
        };
    }
    object LumaPlaying(bool picture){
        LocalTitle game=null;
        double seconds=0;
        bool recording=capture!=null;
        if(recording){
            game=capture.title;
            seconds=capture.watch.Elapsed.TotalSeconds;
        }else if(stoppedTitle!=null){
            // Recording was stopped by hand and the game may still run.
            try{
                using(var process=Process.GetProcessById(stoppedProcess)){
                    DateTime start;
                    if(stoppedGames.TryGetValue(stoppedProcess,out start) && process.StartTime==start && !process.HasExited){
                        game=stoppedTitle;
                        seconds=(DateTime.Now-start).TotalSeconds;
                    }
                }
            }catch(ArgumentException){} catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
            if(game==null)stoppedTitle=null;
        }
        if(game==null)return null;
        return new {game.key,game.name,seconds=(long)Math.Max(0,seconds),recording,cover=picture?LumaPicture(game,96,136):null};
    }
    object LaunchFromLuma(string key){
        var game=installed.Values.FirstOrDefault(item=>IgnoreCase.Equals(item.key,key));
        if(game==null || !backendReady)return LumaError("Nexus does not have this game.");
        // The page adds the launch options and remembers the start.
        Send(new {launchFromLuma=game.key});
        return new {ok=true};
    }
    // The middle of the cover, as a small JPEG in base64.
    string LumaPicture(LocalTitle game,int width,int height){
        var cover=game.cover??"";
        var id=game.key+" "+width;
        Tuple<string,string> made;
        if(lumaPictures.TryGetValue(id,out made) && made.Item1==cover)return made.Item2;
        var picture="";
        int start=cover.IndexOf(";base64,",StringComparison.Ordinal);
        if(start>0)try{
            using(var bytes=new MemoryStream(Convert.FromBase64String(cover.Substring(start+8))))
            using(var image=Image.FromStream(bytes))
            using(var small=new Bitmap(width,height,PixelFormat.Format24bppRgb))
            using(var canvas=Graphics.FromImage(small))
            using(var output=new MemoryStream()){
                double scale=Math.Max((double)width/image.Width,(double)height/image.Height);
                int w=(int)Math.Ceiling(image.Width*scale),h=(int)Math.Ceiling(image.Height*scale);
                canvas.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                canvas.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                canvas.DrawImage(image,(width-w)/2,(height-h)/2,w,h);
                small.Save(output,ImageFormat.Jpeg);
                picture=Convert.ToBase64String(output.ToArray());
            }
        }catch(ArgumentException){} catch(FormatException){} catch(ExternalException){}
        lumaPictures[id]=Tuple.Create(cover,picture);
        return picture;
    }
}
