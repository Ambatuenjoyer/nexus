using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

partial class BrowserHost {
    // Public desktop OAuth client values used by Legendary and Heroic GOGDL.
    // Keep provider sessions and tokens out of the Nexus library WebView.
    const string EpicClientId="34a02cf8f4414e29b15921876da36f9a";
    const string EpicClientSecret="daafbccc737745039dffe53d94fc76cf";
    const string EpicRedirect="https://www.epicgames.com/id/api/redirect";
    const string GogClientId="46899977096215655";
    const string GogClientSecret="9d85c43b1482497dbbce61f6e4aa173a433796eeae2ca8c5f6129f2dc4de46d9";
    const string GogRedirect="https://embed.gog.com/on_login_success?origin=client";

    sealed class StoreGame {
        public string key {get;set;}
        public string name {get;set;}
    }
    sealed class StoreAccount {
        public string identity {get;set;}
        public string refresh {get;set;}
        public List<StoreGame> games {get;set;}
    }
    sealed class StoreConnection {
        public StoreAccount Account;
        public string Status;
        public bool Busy;
        public bool Fresh;
        public bool NeedsLogin;
    }
    readonly Dictionary<string,StoreConnection> storeConnections=new Dictionary<string,StoreConnection>();
    static readonly byte[] StoreEntropy=Encoding.UTF8.GetBytes("Nexus store accounts");
    static readonly JavaScriptSerializer StoreJson=new JavaScriptSerializer{MaxJsonLength=16*1024*1024};

    // Keep the remembered session bound to the current Windows user.
    void NexusSession(Request request){
        var file=StoreAccountFile("Nexus");
        var body="null";
        try {
            if(string.IsNullOrEmpty(request.payload)){
                if(File.Exists(file))body=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file),StoreEntropy,DataProtectionScope.CurrentUser));
            }else if(request.payload=="{}")File.Delete(file);
            else File.WriteAllBytes(file,ProtectedData.Protect(Encoding.UTF8.GetBytes(request.payload),StoreEntropy,DataProtectionScope.CurrentUser));
        }catch(Exception){Send(new {nexusReply=request.pid,status=500,body="null"});return;}
        Send(new {nexusReply=request.pid,status=200,body});
    }
    string StoreAccountFile(string platform){return Path.Combine(root,platform.ToLowerInvariant()+"-account.dat");}
    StoreConnection GetStoreConnection(string platform){
        if(platform!="Epic" && platform!="GOG")return null;
        StoreConnection connection;
        if(storeConnections.TryGetValue(platform,out connection))return connection;
        connection=new StoreConnection();
        storeConnections.Add(platform,connection);
        try{
            var file=StoreAccountFile(platform);
            if(File.Exists(file)){
                var bytes=ProtectedData.Unprotect(File.ReadAllBytes(file),StoreEntropy,DataProtectionScope.CurrentUser);
                var account=StoreJson.Deserialize<StoreAccount>(Encoding.UTF8.GetString(bytes));
                if(account==null || String.IsNullOrEmpty(account.identity) || String.IsNullOrEmpty(account.refresh))
                    throw new InvalidDataException();
                connection.Account=account;
            }
        }catch(Exception){connection.Status="Nexus could not read the saved connection. Connect again to restore it.";}
        return connection;
    }
    void SaveStoreAccount(string platform,StoreAccount account){
        Directory.CreateDirectory(root);
        var path=StoreAccountFile(platform);
        var temporary=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(StoreJson.Serialize(account)),StoreEntropy,DataProtectionScope.CurrentUser);
        try{
            File.WriteAllBytes(temporary,bytes);
            if(File.Exists(path))File.Replace(temporary,path,null);
            else File.Move(temporary,path);
        }finally{if(File.Exists(temporary))File.Delete(temporary);}
    }
    void SendStoreConnection(string platform,StoreConnection connection,bool includeGames){
        if(IsDisposed)return;
        var account=connection.Account;
        Send(new{storeConnection=platform,connected=account!=null,busy=connection.Busy,
            needsLogin=connection.NeedsLogin,cached=!connection.Fresh,status=connection.Status,
            games=includeGames?(account==null?new List<StoreGame>():account.games??new List<StoreGame>()):null});
    }
    bool restoredStoreAccounts;
    void RestoreStoreAccounts(){
        if(restoredStoreAccounts)return;
        restoredStoreAccounts=true;
        foreach(var platform in new[]{"Epic","GOG"}){
            var connection=GetStoreConnection(platform);
            SendStoreConnection(platform,connection,true);
            if(connection.Account!=null)RunStoreAccount(platform,false);
        }
    }
    void DisconnectStoreAccount(string platform){
        var connection=GetStoreConnection(platform);
        if(connection==null || connection.Busy)return;
        try{
            File.Delete(StoreAccountFile(platform));
            connection.Account=null;
            connection.Fresh=false;
            connection.NeedsLogin=false;
            connection.Status="Disconnected.";
        }catch(IOException){connection.Status="Nexus could not remove the saved connection.";}
        catch(UnauthorizedAccessException){connection.Status="Nexus could not remove the saved connection.";}
        SendStoreConnection(platform,connection,true);
    }
    async void RunStoreAccount(string platform,bool login){
        var connection=GetStoreConnection(platform);
        if(connection==null || connection.Busy || (!login && connection.Account==null))return;
        connection.Busy=true;
        connection.Status=login?"Waiting for sign-in…":"Syncing owned games…";
        SendStoreConnection(platform,connection,false);
        bool includeGames=false;
        try{
            string credential=login?await StoreSignIn(platform):connection.Account.refresh;
            if(IsDisposed)return;
            var account=connection.Account;
            using(var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})){
                http.Timeout=TimeSpan.FromSeconds(25);
                http.MaxResponseContentBufferSize=16*1024*1024;
                var token=await ExchangeStoreToken(http,platform,credential,login);
                if(IsDisposed)return;
                var identity=StoreValue(token,platform=="Epic"?"account_id":"user_id");
                var access=StoreValue(token,"access_token");
                var refresh=StoreValue(token,"refresh_token");
                if(!StoreId(identity) || String.IsNullOrEmpty(access) ||
                    (!login && identity!=account.identity) || (login && String.IsNullOrEmpty(refresh)))
                    throw new InvalidDataException();
                var sameAccount=account!=null && account.identity==identity;
                account=new StoreAccount{identity=identity,
                    refresh=String.IsNullOrEmpty(refresh)?account.refresh:refresh,games=sameAccount?account.games:null};
                SaveStoreAccount(platform,account);
                connection.Account=account;
                connection.NeedsLogin=false;
                if(!sameAccount)connection.Fresh=false;
                connection.Status="Syncing owned games…";
                // A new identity immediately replaces the last account's library.
                SendStoreConnection(platform,connection,!sameAccount);
                http.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",access);
                int missing=0;
                var games=platform=="Epic"?await ReadEpicLibrary(http,account.games,()=>missing++):
                    await ReadGogLibrary(http,identity,account.games,()=>missing++);
                if(IsDisposed)return;
                var updated=new StoreAccount{identity=account.identity,refresh=account.refresh,games=games};
                SaveStoreAccount(platform,updated);
                connection.Account=updated;
                includeGames=!connection.Fresh ||
                    StoreJson.Serialize(account.games)!=StoreJson.Serialize(games);
                connection.Fresh=true;
                connection.Status=missing==0?"Library synced.":missing+" owned entries are missing titles. Sync again to retry.";
            }
        }catch(OperationCanceledException){
            connection.Status=connection.Status=="Waiting for sign-in…"?"Sign-in was closed or timed out.":"Library sync timed out. Try again.";
        }catch(StoreHttpException error){
            if(error.Status==HttpStatusCode.Unauthorized ||
                (error.DuringTokenExchange && (error.Status==HttpStatusCode.BadRequest || error.Status==HttpStatusCode.Forbidden))){
                connection.NeedsLogin=connection.Account!=null;
                connection.Status="The store rejected the sign-in or session. Connect again.";
            }else connection.Status="The store returned HTTP "+(int)error.Status+". Try again.";
        }catch(Exception){
            connection.Status=connection.Status=="Waiting for sign-in…"?
                "Could not complete sign-in. Connect again to retry.":"Could not sync owned games. Try again.";
        }finally{
            connection.Busy=false;
            SendStoreConnection(platform,connection,includeGames);
        }
    }
    static bool IsStorePage(Uri url,string host,string path){
        return url.Scheme=="https" && url.IsDefaultPort && url.UserInfo.Length==0 &&
            url.Host.Equals(host,StringComparison.OrdinalIgnoreCase) && url.AbsolutePath==path;
    }
    static string GogSignInCode(Uri target){
        if(!IsStorePage(target,"embed.gog.com","/on_login_success"))return null;
        var fields=HttpUtility.ParseQueryString(target.Query);
        var code=fields["code"];
        return fields["origin"]=="client" && ValidStoreCode(code)?code:null;
    }
    static string PastedStoreCode(string input,bool epic){
        var value=input.Trim();
        if(epic){
            if(value.StartsWith("{",StringComparison.Ordinal)){
                try{value=StoreValue(StoreJson.Deserialize<Dictionary<string,object>>(value),"authorizationCode");}
                catch(ArgumentException){return null;}
                catch(InvalidOperationException){return null;}
            }
            return ValidStoreCode(value)?value:null;
        }
        Uri target;
        return Uri.TryCreate(value,UriKind.Absolute,out target)?GogSignInCode(target):null;
    }
    async Task<string> StoreSignIn(string platform){
        bool epic=platform=="Epic";
        var epicReply=EpicRedirect+"?clientId="+EpicClientId+"&responseType=code";
        var url=epic?"https://www.epicgames.com/id/login?redirectUrl="+Uri.EscapeDataString(epicReply):
            "https://auth.gog.com/auth?client_id="+GogClientId+"&redirect_uri="+Uri.EscapeDataString(GogRedirect)+
            "&response_type=code&layout=galaxy";
        string title=epic?"Epic Games":"GOG";
        using(var window=new Form{Text="Sign in to "+title,Size=new Size(650,760),StartPosition=FormStartPosition.CenterParent})
        using(var browser=new WebView2{Dock=DockStyle.Fill}){
            var reply=new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
            window.Controls.Add(browser);
            var alternative=new Button{Text="Use my browser instead",Dock=DockStyle.Top,Height=34};
            window.Controls.Add(alternative);
            alternative.BringToFront();
            alternative.Click+=delegate{
                browser.Hide();
                alternative.Hide();
                window.Text="Sign in to "+title;
                var optionsPanel=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(16),AutoScroll=true};
                var instructions=new Label{AutoSize=true,MaximumSize=new Size(500,0),Text=epic?
                    "Sign in to Epic Games in your browser. Paste the authorizationCode shown after sign-in.":
                    "Sign in to GOG in your browser. Then copy and paste the full address of the sign-in completion page."};
                var input=new TextBox{Width=490,MaxLength=8192,UseSystemPasswordChar=true,AccessibleName=epic?"Epic authorization code":"GOG completion address"};
                var notice=new Label{AutoSize=true};
                var open=new Button{Text="Open "+title,AutoSize=true};
                var connect=new Button{Text="Connect",AutoSize=true};
                open.Click+=delegate{
                    try{using(var launched=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url){UseShellExecute=true})){}}
                    catch(Exception){notice.Text="Could not open your browser. Try again.";}
                };
                connect.Click+=delegate{
                    var code=PastedStoreCode(input.Text,epic);
                    if(code==null){notice.Text="The sign-in response is incomplete. Check what you copied.";input.Focus();return;}
                    input.Clear();
                    reply.TrySetResult(code);
                };
                optionsPanel.Controls.AddRange(new Control[]{instructions,open,input,connect,notice});
                window.Controls.Add(optionsPanel);
                optionsPanel.BringToFront();
                window.AcceptButton=connect;
                open.Focus();
            };
            window.FormClosed+=delegate{reply.TrySetCanceled();};
            window.Show(this);
            var environment=await OpenBrowser("AccountSignIn");
            if(window.IsDisposed)throw new OperationCanceledException();
            var options=environment.CreateCoreWebView2ControllerOptions();
            options.ProfileName=platform;
            options.IsInPrivateModeEnabled=true;
            await browser.EnsureCoreWebView2Async(environment,options);
            if(window.IsDisposed)throw new OperationCanceledException();
            var core=browser.CoreWebView2;
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.AreDevToolsEnabled=false;
            core.DownloadStarting+=(s,e)=>{e.Cancel=true;};
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri target;
                if(Uri.TryCreate(e.Uri,UriKind.Absolute,out target) && target.Scheme=="https")core.Navigate(e.Uri);
            };
            core.NavigationStarting+=(s,e)=>{
                Uri target;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out target) || target.Scheme!="https"){
                    e.Cancel=true;
                    return;
                }
                if(!alternative.Visible){e.Cancel=true;return;}
                window.Text="Sign in to "+title+" · "+target.IdnHost;
                if(!epic && IsStorePage(target,"embed.gog.com","/on_login_success")){
                    e.Cancel=true;
                    var code=GogSignInCode(target);
                    if(code!=null)reply.TrySetResult(code);
                    else window.Text="Sign in to "+title+" · Try the browser option";
                }
            };
            core.NavigationCompleted+=async (s,e)=>{
                Uri target;
                if(!epic || !alternative.Visible || !e.IsSuccess || !Uri.TryCreate(core.Source,UriKind.Absolute,out target) ||
                    !IsStorePage(target,"www.epicgames.com","/id/api/redirect"))return;
                try{
                    var raw=await core.ExecuteScriptAsync(
                        "location.origin === 'https://www.epicgames.com' && location.pathname === '/id/api/redirect' ? JSON.parse(document.body.innerText).authorizationCode : null");
                    var code=StoreJson.Deserialize<string>(raw);
                    if(alternative.Visible && ValidStoreCode(code))reply.TrySetResult(code);
                    else if(alternative.Visible)window.Text="Sign in to "+title+" · Try the browser option";
                }catch(Exception){if(alternative.Visible)window.Text="Sign in to "+title+" · Try the browser option";}
            };
            core.Navigate(url);
            if(await Task.WhenAny(reply.Task,Task.Delay(TimeSpan.FromMinutes(8)))!=reply.Task)
                throw new OperationCanceledException();
            return await reply.Task;
        }
    }
    static bool ValidStoreCode(string value){
        return value!=null && Regex.IsMatch(value,@"\A[A-Za-z0-9._~+/-]{8,2048}={0,2}\z");
    }
    static bool StoreId(string value){
        return value!=null && Regex.IsMatch(value,@"\A[A-Za-z0-9._-]{1,160}\z");
    }
    sealed class StoreHttpException : HttpRequestException {
        public readonly HttpStatusCode Status;
        public readonly bool DuringTokenExchange;
        public StoreHttpException(HttpStatusCode status,bool token){Status=status;DuringTokenExchange=token;}
    }
    static string StoreValue(Dictionary<string,object> data,string key){
        object item;
        return data!=null && data.TryGetValue(key,out item)?Convert.ToString(item,CultureInfo.InvariantCulture):"";
    }
    static async Task<T> StoreRequest<T>(HttpClient http,HttpRequestMessage request,bool token=false){
        using(request)
        using(var response=await http.SendAsync(request)){
            if(!response.IsSuccessStatusCode)throw new StoreHttpException(response.StatusCode,token);
            return StoreJson.Deserialize<T>(await response.Content.ReadAsStringAsync());
        }
    }
    static Task<Dictionary<string,object>> ExchangeStoreToken(HttpClient http,string platform,string value,bool login){
        var fields=new Dictionary<string,string>{{"grant_type",login?"authorization_code":"refresh_token"},
            {login?"code":"refresh_token",value}};
        HttpRequestMessage request;
        if(platform=="Epic"){
            fields.Add("token_type","eg1");
            request=new HttpRequestMessage(HttpMethod.Post,"https://account-public-service-prod03.ol.epicgames.com/account/api/oauth/token");
            request.Headers.Authorization=new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.ASCII.GetBytes(EpicClientId+":"+EpicClientSecret)));
            request.Content=new FormUrlEncodedContent(fields);
        }else{
            fields.Add("client_id",GogClientId);
            fields.Add("client_secret",GogClientSecret);
            if(login)fields.Add("redirect_uri",GogRedirect);
            var query=String.Join("&",fields.Select(field=>field.Key+"="+Uri.EscapeDataString(field.Value)));
            request=new HttpRequestMessage(HttpMethod.Get,"https://auth.gog.com/token?"+query);
        }
        return StoreRequest<Dictionary<string,object>>(http,request,true);
    }
    sealed class EpicLibraryPage {
        public List<EpicLibraryGame> records {get;set;}
        public EpicLibraryCursor responseMetadata {get;set;}
    }
    sealed class EpicLibraryCursor {public string nextCursor {get;set;}}
    sealed class EpicLibraryGame {
        public string appName {get;set;}
        public string @namespace {get;set;}
        public string catalogItemId {get;set;}
        public string sandboxType {get;set;}
        public string GameKey {get{return StoreId(appName) && appName!="1"?
            "epic:"+appName:"epic:catalog:"+@namespace+":"+catalogItemId;}}
    }
    sealed class EpicCatalogItem {
        public string title {get;set;}
        public object mainGameItem {get;set;}
        public List<EpicCategory> categories {get;set;}
    }
    sealed class EpicCategory {public string path {get;set;}}
    static async Task<List<StoreGame>> ReadEpicLibrary(HttpClient http,List<StoreGame> known,Action missing){
        var records=new Dictionary<string,EpicLibraryGame>(StringComparer.OrdinalIgnoreCase);
        var cursors=new HashSet<string>();
        string cursor=null;
        do{
            var url="https://library-service.live.use1a.on.epicgames.com/library/api/public/items?includeMetadata=true";
            if(!String.IsNullOrEmpty(cursor))url+="&cursor="+Uri.EscapeDataString(cursor);
            var page=await StoreRequest<EpicLibraryPage>(http,new HttpRequestMessage(HttpMethod.Get,url));
            if(page==null || page.records==null || page.responseMetadata==null)throw new InvalidDataException();
            foreach(var game in page.records){
                if(game!=null && game.appName!="1" && StoreId(game.@namespace) &&
                    StoreId(game.catalogItemId) && game.@namespace!="ue" && game.sandboxType!="PRIVATE")
                    records[game.GameKey]=game;
            }
            cursor=page.responseMetadata.nextCursor;
        }while(NextStorePage(cursors,cursor));
        foreach(var game in records.Values.Where(game=>StoreId(game.appName)).ToList())
            records.Remove("epic:catalog:"+game.@namespace+":"+game.catalogItemId);
        var cached=KnownStoreGames(known);
        var games=new List<StoreGame>();
        var groups=records.Values.Where(game=>!cached.ContainsKey(game.GameKey)).GroupBy(game=>game.@namespace).ToList();
        for(int i=0;i<groups.Count;i+=6){
            var batch=await Task.WhenAll(groups.Skip(i).Take(6).Select(group=>ReadEpicTitles(http,group.Key,group)));
            foreach(var result in batch){
                games.AddRange(result.Item1);
                for(int n=0;n<result.Item2;n++)missing();
            }
        }
        games.AddRange(records.Keys.Where(cached.ContainsKey).Select(key=>cached[key]));
        return games.OrderBy(game=>game.name,StringComparer.CurrentCultureIgnoreCase).ToList();
    }
    static async Task<Tuple<List<StoreGame>,int>> ReadEpicTitles(HttpClient http,string ns,IEnumerable<EpicLibraryGame> records){
        var games=new List<StoreGame>();
        var list=records.ToList();
        int missing=0;
        for(int i=0;i<list.Count;i+=40){
            var batch=list.Skip(i).Take(40).ToList();
            var url="https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace/"+ns+
                "/bulk/items?includeMainGameDetails=true&country=US&locale=en&id="+String.Join(",",batch.Select(game=>game.catalogItemId).Distinct());
            Dictionary<string,EpicCatalogItem> catalog;
            try{catalog=await StoreRequest<Dictionary<string,EpicCatalogItem>>(http,new HttpRequestMessage(HttpMethod.Get,url));}
            catch(StoreHttpException error){if(error.Status!=HttpStatusCode.NotFound)throw;catalog=null;}
            foreach(var record in batch){
                EpicCatalogItem item;
                if(catalog==null || !catalog.TryGetValue(record.catalogItemId,out item) || item==null || String.IsNullOrWhiteSpace(item.title)){
                    missing++;
                    continue;
                }
                if(item.mainGameItem==null && (item.categories==null || !item.categories.Any(category=>category!=null && category.path=="mods")))
                    games.Add(new StoreGame{key=record.GameKey,name=item.title.Trim()});
            }
        }
        return Tuple.Create(games,missing);
    }
    sealed class GogLibraryPage {
        public List<GogRelease> items {get;set;}
        public string next_page_token {get;set;}
    }
    sealed class GogRelease {
        public string platform_id {get;set;}
        public string external_id {get;set;}
        public bool owned {get;set;}
        public string certificate {get;set;}
    }
    sealed class GogProduct {
        public string title {get;set;}
        public string game_type {get;set;}
    }
    sealed class GogGamesDbEntry {
        public string type {get;set;}
        public Dictionary<string,string> title {get;set;}
        public GogGamesDbEntry game {get;set;}
    }
    static async Task<List<StoreGame>> ReadGogLibrary(HttpClient http,string identity,List<StoreGame> known,Action missing){
        var releases=new Dictionary<string,GogRelease>(StringComparer.Ordinal);
        var cursors=new HashSet<string>();
        string cursor=null;
        do{
            var url="https://galaxy-library.gog.com/users/"+identity+"/releases";
            if(!String.IsNullOrEmpty(cursor))url+="?page_token="+Uri.EscapeDataString(cursor);
            var page=await StoreRequest<GogLibraryPage>(http,new HttpRequestMessage(HttpMethod.Get,url));
            if(page==null || page.items==null)throw new InvalidDataException();
            foreach(var item in page.items){
                if(item!=null && item.owned && item.platform_id=="gog" && item.external_id!=null &&
                    Regex.IsMatch(item.external_id,@"\A[0-9]{1,20}\z"))releases[item.external_id]=item;
            }
            cursor=page.next_page_token;
        }while(NextStorePage(cursors,cursor));
        var cached=KnownStoreGames(known);
        var games=releases.Keys.Where(id=>cached.ContainsKey("gog:"+id)).Select(id=>cached["gog:"+id]).ToList();
        var unknown=releases.Values.Where(item=>!cached.ContainsKey("gog:"+item.external_id)).ToList();
        for(int i=0;i<unknown.Count;i+=6){
            var batch=await Task.WhenAll(unknown.Skip(i).Take(6).Select(item=>ReadGogTitle(http,item)));
            foreach(var result in batch){
                if(result==null)missing();
                else if(result.name!=null)games.Add(result);
            }
        }
        return games.OrderBy(game=>game.name,StringComparer.CurrentCultureIgnoreCase).ToList();
    }
    static async Task<StoreGame> ReadGogTitle(HttpClient http,GogRelease release){
        var id=release.external_id;
        GogProduct item=null;
        try{item=await StoreRequest<GogProduct>(http,new HttpRequestMessage(HttpMethod.Get,"https://api.gog.com/products/"+id));}
        catch(StoreHttpException error){if(error.Status!=HttpStatusCode.NotFound)throw;}
        if(item!=null && !String.IsNullOrWhiteSpace(item.title))
            return new StoreGame{key="gog:"+id,name=item.game_type=="dlc" || item.game_type=="pack"?null:item.title.Trim()};
        // Some owned products have been delisted from the main catalog.
        var request=new HttpRequestMessage(HttpMethod.Get,"https://gamesdb.gog.com/platforms/gog/external_releases/"+id);
        if(!String.IsNullOrEmpty(release.certificate))request.Headers.TryAddWithoutValidation("X-GOG-Library-Cert",release.certificate);
        GogGamesDbEntry details;
        try{details=await StoreRequest<GogGamesDbEntry>(http,request);}
        catch(StoreHttpException error){if(error.Status!=HttpStatusCode.NotFound)throw;return null;}
        if(details==null)return null;
        if(details.type!="game" && details.type!="mod")return new StoreGame();
        string title;
        if(details.title!=null && details.title.TryGetValue("*",out title) && !String.IsNullOrWhiteSpace(title))
            return new StoreGame{key="gog:"+id,name=title.Trim()};
        if(details.game!=null && details.game.title!=null && details.game.title.TryGetValue("*",out title) && !String.IsNullOrWhiteSpace(title))
            return new StoreGame{key="gog:"+id,name=title.Trim()};
        return null;
    }
    static Dictionary<string,StoreGame> KnownStoreGames(List<StoreGame> games){
        return (games??new List<StoreGame>()).ToDictionary(game=>game.key,StringComparer.OrdinalIgnoreCase);
    }
    static bool NextStorePage(HashSet<string> cursors,string cursor){
        if(String.IsNullOrEmpty(cursor))return false;
        if(cursors.Count>=1000 || !cursors.Add(cursor))throw new InvalidDataException();
        return true;
    }
}
