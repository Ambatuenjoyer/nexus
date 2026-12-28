using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Shows Steam's own store and community pages over the space the launcher page leaves for them.
// They run in a separate browser profile and have no way to message the launcher.
partial class BrowserHost {
    sealed class SteamPage {
        public string Tab,Address,Blocked;
        public bool Paying,Opened;
        public readonly WebView2 View=new WebView2{Visible=false,BackColor=SteamBlue,DefaultBackgroundColor=SteamBlue};
    }
    static readonly Color SteamBlue=Color.FromArgb(27,40,56);
    readonly Dictionary<string,SteamPage> steamPages=new Dictionary<string,SteamPage>();
    Task<CoreWebView2Environment> steamEnvironment;
    SteamPage steamShown;
    Rectangle steamBounds;

    // Missing while the page starts, and after its browser process has ended.
    static CoreWebView2 SteamCore(SteamPage page){
        try{return page.View.IsDisposed?null:page.View.CoreWebView2;}
        catch(InvalidOperationException){return null;}
    }
    static string SteamHome(string tab){
        return tab=="Store"?"https://store.steampowered.com/":tab=="Community"?"https://steamcommunity.com/":null;
    }
    string SteamProfile(){
        var identity=SteamIdentity();
        // Without a linked account Steam sends "my" to the signed-in profile, or to its sign-in page.
        return "https://steamcommunity.com/"+(identity==""?"my/":"profiles/"+identity+"/");
    }
    static bool SteamAddress(Uri address){
        return address.Scheme=="https" && address.IsDefaultPort && address.UserInfo.Length==0 &&
            new[]{"steampowered.com","steamcommunity.com"}.Any(site=>address.Host==site || address.Host.EndsWith("."+site,StringComparison.Ordinal));
    }
    static bool SteamCheckout(Uri address){
        return address.Host=="checkout.steampowered.com" || (address.Host=="store.steampowered.com" &&
            new[]{"/checkout/","/paypal/"}.Any(path=>address.AbsolutePath.StartsWith(path,StringComparison.Ordinal)));
    }
    // Bounds are missing while another view or a dialog needs the space.
    void PlaceSteam(string tab,int[] bounds,string address=null){
        var home=SteamHome(tab);
        if(home==null || bounds==null || bounds.Length!=4 || bounds[2]<1 || bounds[3]<1){
            steamShown=null;
            foreach(var hidden in steamPages.Values)hidden.View.Visible=false;
            return;
        }
        SteamPage page;
        bool opened=!steamPages.TryGetValue(tab,out page);
        if(opened){
            steamPages[tab]=page=new SteamPage{Tab=tab,Address=address??home};
            Controls.Add(page.View);
        }
        steamShown=page;
        steamBounds=Rectangle.Intersect(ClientRectangle,new Rectangle(bounds[0],bounds[1],bounds[2],bounds[3]));
        SizeSteam(page);
        foreach(var other in steamPages.Values)if(other!=page)other.View.Visible=false;
        page.View.Visible=true;
        page.View.BringToFront();
        if(opened)StartSteam(page);
        else ReportSteam(page);
    }
    void SizeSteam(SteamPage page){
        var core=SteamCore(page);
        page.View.Bounds=core!=null && core.ContainsFullScreenElement?ClientRectangle:steamBounds;
    }
    async void StartSteam(SteamPage page){
        try{
            if(steamEnvironment==null)steamEnvironment=OpenBrowser("Steam");
            await page.View.EnsureCoreWebView2Async(await steamEnvironment);
            if(IsDisposed || SteamCore(page)==null)return;
            var core=SteamCore(page);
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.NavigationStarting+=(s,e)=>{
                Uri address;
                if(e.Uri=="about:blank")return;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out address)){e.Cancel=true;return;}
                if(address.Scheme=="steam")return; // LaunchingExternalUriScheme decides
                var secure=address.Scheme=="http" && address.IsDefaultPort?new UriBuilder(address){Scheme="https",Port=-1}.Uri:address;
                if(SteamAddress(secure)){
                    if(secure!=address){e.Cancel=true;core.Navigate(secure.AbsoluteUri);return;}
                    page.Paying=SteamCheckout(address);
                    page.Blocked=null;
                    return;
                }
                // Paying can lead through PayPal or a bank and back. Everything else belongs in the normal browser.
                if(page.Paying && address.Scheme=="https")return;
                e.Cancel=true;
                page.Blocked=address.Host;
                page.Opened=e.IsUserInitiated && !e.IsRedirected && Allowed(e.Uri);
                if(page.Opened)OpenInBrowser(e.Uri);
                ReportSteam(page);
            };
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri address;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out address))return;
                if(SteamAddress(address) || (page.Paying && address.Scheme=="https"))core.Navigate(address.AbsoluteUri);
                else if(e.IsUserInitiated)OpenInBrowser(e.Uri);
            };
            // Play and install buttons reach the Steam client through steam: links. WebView2 asks before opening one.
            core.LaunchingExternalUriScheme+=(s,e)=>{
                Uri origin;
                e.Cancel=!e.Uri.StartsWith("steam:",StringComparison.OrdinalIgnoreCase) ||
                    !Uri.TryCreate(e.InitiatingOrigin,UriKind.Absolute,out origin) || !SteamAddress(origin);
            };
            core.ProcessFailed+=(s,e)=>{
                Log("Steam process failed: "+e.ProcessFailedKind+", "+e.Reason+", exit code "+e.ExitCode);
                bool browser=e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited;
                if(browser || e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)
                    BeginInvoke(new Action(()=>RestartSteam(page,browser)));
            };
            core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            core.DownloadStarting+=(s,e)=>{e.Cancel=true;};
            core.ContainsFullScreenElementChanged+=(s,e)=>SizeSteam(page);
            core.SourceChanged+=(s,e)=>{page.Address=core.Source;ReportSteam(page);};
            core.HistoryChanged+=(s,e)=>ReportSteam(page);
            page.View.VisibleChanged+=(s,e)=>RestSteam(page);
            RestSteam(page);
            core.Navigate(page.Address);
        }catch(Exception error){
            if(IsDisposed || Disposing || !SteamOpen(page))return;
            Log(error.ToString());
            CloseSteam();
            Send(new {steamTab=page.Tab,steamError="Steam could not open here. "+error.Message});
        }
    }
    bool SteamOpen(SteamPage page){
        SteamPage current;
        return steamPages.TryGetValue(page.Tab,out current) && current==page;
    }
    void CloseSteam(){
        var closing=steamPages.Values.ToArray();
        steamPages.Clear();
        steamEnvironment=null;
        steamShown=null;
        foreach(var page in closing){
            Controls.Remove(page.View);
            page.View.Dispose();
        }
    }
    readonly List<DateTime> steamFailures=new List<DateTime>();
    // Both tabs share one browser process, so each of them reports when it ends. The first report handles both.
    void RestartSteam(SteamPage page,bool browser){
        if(IsDisposed || Disposing || !SteamOpen(page))return;
        var now=DateTime.UtcNow;
        steamFailures.RemoveAll(time=>now-time>TimeSpan.FromMinutes(5));
        steamFailures.Add(now);
        bool again=steamFailures.Count<=3;
        var core=SteamCore(page);
        if(again && !browser && core!=null){core.Reload();return;}
        var shown=steamShown;
        var bounds=new[]{steamBounds.X,steamBounds.Y,steamBounds.Width,steamBounds.Height};
        CloseSteam();
        if(shown==null)return;
        if(again)PlaceSteam(shown.Tab,bounds,shown.Address);
        else Send(new {steamTab=shown.Tab,steamError="Steam's page keeps closing. Press Reload to try again."});
    }
    // A hidden page keeps its place but makes no sound and uses little memory.
    async void RestSteam(SteamPage page){
        if(IsDisposed || Disposing || page.View.IsDisposed)return;
        var core=SteamCore(page);
        if(core==null)return;
        try{
            core.IsMuted=!page.View.Visible;
            if(page.View.Visible)return;
            await core.TrySuspendAsync();
        }catch(InvalidOperationException){} catch(System.Runtime.InteropServices.COMException){}
    }
    void ReportSteam(SteamPage page){
        if(IsDisposed || Disposing || page.View.IsDisposed || SteamCore(page)==null)return;
        var core=SteamCore(page);
        Uri address;
        Send(new {steamTab=page.Tab,host=Uri.TryCreate(core.Source,UriKind.Absolute,out address)?address.Host:"",
            back=core.CanGoBack,forward=core.CanGoForward,blocked=page.Blocked,opened=page.Opened});
    }
    void CommandSteam(string command,string url){
        var page=steamShown;
        if(page==null)return;
        var core=SteamCore(page);
        if(command=="open" || command=="home" || command=="profile"){
            Uri address;
            if(!Uri.TryCreate(command=="home"?SteamHome(page.Tab):command=="profile"?SteamProfile():url,UriKind.Absolute,out address) || !SteamAddress(address))return;
            page.Address=address.AbsoluteUri;
            if(core!=null)core.Navigate(page.Address);
            return;
        }
        if(core==null)return;
        if(command=="back")core.GoBack();
        if(command=="forward")core.GoForward();
        if(command=="reload")core.Reload();
        if(command=="browser")OpenInBrowser(core.Source);
    }
    // Loads the live Steam sites without signing in. Runs in --test with NEXUS_TEST_STEAM=1.
    async Task SteamTest(){
        foreach(var tab in new[]{"Store","Community"}){
            await shell.ExecuteScriptAsync("go("+json.Serialize(tab)+")");
            SteamPage page=null;
            for(int i=0;i<150 && (page==null || SteamCore(page)==null ||
                await page.View.ExecuteScriptAsync("document.readyState==='complete' && innerWidth>300 && location.protocol==='https:'")!="true");i++){
                await Task.Delay(200);
                steamPages.TryGetValue(tab,out page);
            }
            if(page==null || SteamCore(page)==null)throw new Exception(tab+" did not open");
            var core=SteamCore(page);
            if(!SteamAddress(new Uri(core.Source)))throw new Exception(tab+" opened "+core.Source);
            await Task.Delay(4000);
            using(var picture=new Bitmap(ClientSize.Width,ClientSize.Height))
            using(var graphics=Graphics.FromImage(picture)){
                graphics.CopyFromScreen(PointToScreen(Point.Empty),Point.Empty,ClientSize);
                picture.Save(Path.Combine(Application.StartupPath,"steam-"+(tab=="Store"?"store":"community")+".png"));
            }
            // The page must not reach the launcher or lead it to another site.
            await page.View.ExecuteScriptAsync("try{chrome.webview.postMessage({op:'winMin'})}catch(e){}");
            await page.View.ExecuteScriptAsync("location.href='https://example.com/'");
            await WaitForPage("document.querySelector('#steamHost').textContent.includes('example.com')",tab+" block");
            if(WindowState==FormWindowState.Minimized)throw new Exception(tab+" sent a command to Nexus");
            if(!SteamAddress(new Uri(core.Source)))throw new Exception(tab+" left Steam");
            await shell.ExecuteScriptAsync("connections()");
            await WaitForPage("modal.open","Connections");
            await Task.Delay(300);
            if(page.View.Visible)throw new Exception(tab+" covers dialogs");
            await shell.ExecuteScriptAsync("modal.close()");
            await Task.Delay(300);
            if(!page.View.Visible)throw new Exception(tab+" stayed hidden");
        }
        // The profile menu opens the profile in the Community tab. Signed out, Steam answers with its sign-in page.
        await shell.ExecuteScriptAsync("openSteamProfile()");
        for(int i=0;i<100 && new Uri(SteamCore(steamShown).Source).AbsolutePath=="/";i++)await Task.Delay(200);
        var profile=new Uri(SteamCore(steamShown).Source);
        if(steamShown.Tab!="Community" || !SteamAddress(profile) || profile.AbsolutePath=="/")throw new Exception("Steam profile opened "+profile);
        // Ending the shared browser process brings the open tab back.
        var lost=steamShown;
        System.Diagnostics.Process.GetProcessById((int)SteamCore(lost).BrowserProcessId).Kill();
        for(int i=0;i<100 && (steamShown==null || steamShown==lost || SteamCore(steamShown)==null || SteamCore(steamShown).Source=="about:blank");i++)
            await Task.Delay(200);
        if(steamShown==null || steamShown==lost || SteamCore(steamShown)==null ||
            !SteamAddress(new Uri(SteamCore(steamShown).Source)) || steamPages.Count!=1)throw new Exception("Steam did not come back");
        await shell.ExecuteScriptAsync("go('Library')");
        await Task.Delay(300);
        if(steamPages.Values.Any(page=>page.View.Visible))throw new Exception("Steam covers the library");
    }
}
