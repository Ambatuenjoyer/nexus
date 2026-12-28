using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Web;
using System.Diagnostics;
using System.Globalization;
partial class BrowserHost {
    const string SteamEndpoint="https://steamcommunity.com/openid/login";
    const string OpenNamespace="http://specs.openid.net/auth/2.0";
    string IdentityFile {get{return Path.Combine(root,"steam-account.txt");}}
    string SteamIdentity(){
        var value=File.Exists(IdentityFile)?File.ReadAllText(IdentityFile):"";
        return Regex.IsMatch(value,@"^\d{17}$")?value:"";
    }
    string OwnedFile {get{return Path.Combine(root,"steam-owned.json");}}
    string loadedIdentity="";
    int identityGeneration;
    bool steamLibraryFresh;
    List<OwnedGame> syncedGames=new List<OwnedGame>();
    void RestoreOwned(string identity){
        if(identity==loadedIdentity)return;
        loadedIdentity=identity;
        identityGeneration++;
        steamLibraryFresh=false;
        syncedGames=new List<OwnedGame>();
        if(identity=="")return;
        try{
            if(!File.Exists(OwnedFile))return;
            var cache=json.Deserialize<OwnedCache>(File.ReadAllText(OwnedFile));
            if(cache.identity!=identity||cache.games==null)return;
            syncedGames=cache.games;
            Send(new{steamOwned=syncedGames,identity=identity,cached=true});
        }catch(Exception){/* A fresh sync can replace an unreadable cache. */}
    }
    void InstallSteam(int appid){
        if(appid<=0 || loadedIdentity=="" || loadedIdentity!=SteamIdentity() ||
           !syncedGames.Any(g=>g.appid==appid))return;
        try{
            using(var process=Process.Start(new ProcessStartInfo("steam://install/"+appid){UseShellExecute=true})){}
        }catch(Exception){Send(new{launchNotice="Could not open the Steam installer. Check your Steam client."});}
    }
    class OwnedCache {public string identity{get;set;}public List<OwnedGame> games{get;set;}}
    void Accounts(){
        var clients=new[]{"Steam","Epic","GOG","Ubisoft","XIVLauncher"};
        Send(new {platforms=clients.Where(ClientAvailable).ToArray(),steamIdentity=SteamIdentity(),
            steamLoginPending=pending!=null,
            canSync=!String.IsNullOrEmpty(SteamApiKey())});
        RestoreOwned(SteamIdentity());
        RestoreStoreAccounts();
    }
    TcpListener pending;
    async void LoginSteam(){
        if(pending!=null)return;
        var listener=new TcpListener(IPAddress.Loopback,0);
        pending=listener;
        try{
            listener.Start();
            string realm="http://127.0.0.1:"+((IPEndPoint)listener.LocalEndpoint).Port+"/";
            string callback=realm+"steam/"+Guid.NewGuid().ToString("N");
            string login=SteamEndpoint+"?openid.ns="+Uri.EscapeDataString(OpenNamespace)+
                "&openid.mode=checkid_setup&openid.return_to="+Uri.EscapeDataString(callback)+
                "&openid.realm="+Uri.EscapeDataString(realm)+
                "&openid.identity="+Uri.EscapeDataString(OpenNamespace+"/identifier_select")+
                "&openid.claimed_id="+Uri.EscapeDataString(OpenNamespace+"/identifier_select");
            using(var browser=Process.Start(new ProcessStartInfo(login){UseShellExecute=true})){}
            var deadline=Task.Delay(TimeSpan.FromMinutes(3));
            while(pending==listener && !IsDisposed){
                var wait=listener.AcceptTcpClientAsync();
                if(await Task.WhenAny(wait,deadline)!=wait)throw new TimeoutException();
                using(var client=await wait)
                using(var stream=client.GetStream()){
                    if(!await HandleSteamCallback(stream,callback,listener))continue;
                    return;
                }
            }
        }catch(TimeoutException){
            SteamLoginError(listener,"Steam sign-in timed out. Connect again to retry.");
        }catch(Exception){
            SteamLoginError(listener,"Steam sign-in could not start. Connect again to retry.");
        }finally{listener.Stop();if(pending==listener)pending=null;}
    }
    async Task<bool> HandleSteamCallback(NetworkStream stream,string callback,TcpListener listener){
        string line;
        try{
            stream.ReadTimeout=2000;
            line=await Task.Run(()=>{
                var buffer=new StringBuilder();
                while(buffer.Length<16384){
                    int c=stream.ReadByte();
                    if(c<0||c==10)break;
                    if(c!=13)buffer.Append((char)c);
                }
                return buffer.ToString();
            });
        }catch(IOException){return false;}
        var parts=line.Split(' ');
        var path=new Uri(callback).AbsolutePath;
        if(parts.Length!=3||parts[0]!="GET"||!parts[1].StartsWith(path+"?",StringComparison.Ordinal))
            return false;
        var fields=HttpUtility.ParseQueryString(parts[1].Substring(path.Length+1));
        string error=null;
        if(fields["openid.mode"]=="cancel"){
            error="Steam sign-in was cancelled. Connect again to retry.";
        }else{
            string account=null;
            try{
                account=await VerifySteam(fields,callback);
            }catch(InvalidDataException){
                error="Steam could not verify the sign-in response. Connect again to retry.";
            }catch(TaskCanceledException){
                error="Steam verification timed out. Connect again to retry.";
            }catch(SteamVerificationHttpException ex){
                error="Steam verification returned HTTP "+(int)ex.StatusCode+".";
            }catch(HttpRequestException ex){
                error=SteamVerificationNetworkError(ex);
            }
            if(pending!=listener||IsDisposed)return true;
            if(account!=null){
                try{
                    Directory.CreateDirectory(root);
                    File.WriteAllText(IdentityFile,account);
                }catch(IOException){
                    error="Steam verified your sign-in, but Nexus could not save it to your local profile.";
                }catch(UnauthorizedAccessException){
                    error="Steam verified your sign-in, but Nexus cannot write to your local profile.";
                }
            }
        }
        if(pending==listener&&!IsDisposed){
            if(error==null){
                pending=null;
                Accounts();
            }else SteamLoginError(listener,error);
        }
        var body=Encoding.UTF8.GetBytes(error??"Steam identity verified. You can close this tab and return to Nexus.");
        var headers=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+body.Length+"\r\n\r\n");
        try{
            await stream.WriteAsync(headers,0,headers.Length);
            await stream.WriteAsync(body,0,body.Length);
        }catch(IOException){}
        return true;
    }
    void SteamLoginError(TcpListener listener,string message){
        if(IsDisposed||pending!=listener)return;
        pending=null;
        Send(new{steamLoginError=message});
    }
    static string SteamVerificationNetworkError(HttpRequestException error){
        var webError=error.InnerException as WebException;
        if(webError==null)return "Nexus could not reach Steam’s verification service over HTTPS.";
        switch(webError.Status){
            case WebExceptionStatus.NameResolutionFailure:
                return "Nexus could not resolve steamcommunity.com.";
            case WebExceptionStatus.ProxyNameResolutionFailure:
                return "Nexus could not resolve the network proxy for Steam verification.";
            case WebExceptionStatus.TrustFailure:
                return "Nexus could not validate Steam’s HTTPS certificate.";
            case WebExceptionStatus.SecureChannelFailure:
                return "Nexus could not establish a TLS connection to Steam.";
            default:
                return "Nexus could not reach Steam’s verification service over HTTPS ("+webError.Status+").";
        }
    }
    sealed class SteamVerificationHttpException : HttpRequestException {
        public readonly HttpStatusCode StatusCode;
        public SteamVerificationHttpException(HttpStatusCode statusCode){StatusCode=statusCode;}
    }
    static async Task<string> VerifySteam(System.Collections.Specialized.NameValueCollection f,string callback){
        var id=Regex.Match(f["openid.claimed_id"]??"",@"\Ahttps?://steamcommunity\.com/openid/id/([0-9]{17})\z");
        var signed=(f["openid.signed"]??"").Split(',');
        if(!id.Success || f["openid.mode"]!="id_res" || f["openid.op_endpoint"]!=SteamEndpoint ||
            f["openid.ns"]!=OpenNamespace || f["openid.return_to"]!=callback ||
            f["openid.identity"]!=f["openid.claimed_id"] ||
            !new[]{"claimed_id","identity","op_endpoint","return_to","response_nonce","assoc_handle"}.All(signed.Contains))
            throw new InvalidDataException();
        foreach(string key in f)if(key==null||!key.StartsWith("openid.")||f.GetValues(key).Length!=1)throw new InvalidDataException();
        DateTime nonce;
        var nonceValue=f["openid.response_nonce"]??"";
        if(nonceValue.Length<20||!DateTime.TryParseExact(nonceValue.Substring(0,20),"yyyy-MM-dd'T'HH:mm:ss'Z'",CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out nonce)
          ||Math.Abs((DateTime.UtcNow-nonce).TotalMinutes)>5)throw new InvalidDataException();
        f["openid.mode"]="check_authentication";
        using(var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}))
        using(var form=new FormUrlEncodedContent(f.AllKeys.ToDictionary(k=>k,k=>f[k]))){
            http.Timeout=TimeSpan.FromSeconds(15);
            using(var response=await http.PostAsync(SteamEndpoint,form)){
                if(!response.IsSuccessStatusCode)throw new SteamVerificationHttpException(response.StatusCode);
                var result=await response.Content.ReadAsStringAsync();
                if(!result.Split(new[]{'\r','\n'}).Contains("is_valid:true"))throw new InvalidDataException();
            }
        }
        return id.Groups[1].Value;
    }
    static HttpClient SteamClient(string key){
        var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
        client.Timeout=TimeSpan.FromSeconds(20);
        client.MaxResponseContentBufferSize=8388608;
        client.DefaultRequestHeaders.Add("x-webapi-key",key);
        return client;
    }
    class SteamMetric {public string name{get;set;}public double value{get;set;}}
    class SteamUnlock {
        public string apiname{get;set;}
        public string name{get;set;}
        public string description{get;set;}
        public int achieved{get;set;}
        public long unlocktime{get;set;}
    }
    class SteamProgress {
        public string steamID{get;set;}
        public List<SteamMetric> stats{get;set;}
        public List<SteamUnlock> achievements{get;set;}
    }
    class SteamProgressResponse {public SteamProgress playerstats{get;set;}}
    async Task<SteamProgress> ReadProgress(HttpClient client,string method,string identity,int appid){
        try{
            var url="https://api.steampowered.com/ISteamUserStats/"+method+"/?steamid="+identity+"&appid="+appid+"&l=english";
            var progress=json.Deserialize<SteamProgressResponse>(await client.GetStringAsync(url)).playerstats;
            if(progress!=null && progress.steamID==identity)return progress;
        }catch(Exception){/* Some games publish only one of the two datasets. */}
        return new SteamProgress();
    }
    readonly HashSet<string> pendingStats=new HashSet<string>();
    async void LoadSteamStats(int appid){
        string identity=loadedIdentity;
        int generation=identityGeneration;
        if(appid<=0 || identity=="" || identity!=SteamIdentity())return;
        var key=SteamApiKey();
        if(String.IsNullOrEmpty(key))return;
        if(!syncedGames.Any(g=>g.appid==appid) && !installed.Values.Any(g=>g.steamId==appid.ToString()))return;
        string token=generation+":"+appid;
        if(!pendingStats.Add(token))return;
        try{
            using(var client=SteamClient(key)){
                var metrics=ReadProgress(client,"GetUserStatsForGame/v2",identity,appid);
                var unlocks=ReadProgress(client,"GetPlayerAchievements/v1",identity,appid);
                await Task.WhenAll(metrics,unlocks);
                if(IsDisposed || generation!=identityGeneration || identity!=SteamIdentity())return;
                var stats=metrics.Result.stats??new List<SteamMetric>();
                var achievements=unlocks.Result.achievements??new List<SteamUnlock>();
                Send(new{steamStats=appid,identity,stats,achievements,
                    statsError=metrics.Result.stats==null && unlocks.Result.achievements==null?
                        "Steam did not return player stats or achievements. Check game support and Steam privacy settings.":""});
            }
        }catch(Exception){
            if(!IsDisposed && generation==identityGeneration && identity==SteamIdentity())
                Send(new{steamStats=appid,identity,stats=new SteamMetric[0],achievements=new SteamUnlock[0],
                    statsError="Steam player progress is unavailable."});
        }finally{pendingStats.Remove(token);}
    }
    void RefreshVisibleLibrary(){
        var now=DateTime.UtcNow;
        if(now-lastScanStarted>=TimeSpan.FromSeconds(15))ScanGames(false);
        if(loadedIdentity!="" && now-lastSteamSync>=TimeSpan.FromMinutes(1))SyncSteam(false);
    }
    void RefreshLibraries(bool requested){
        ScanGames(requested);
        SyncSteam(requested);
        foreach(var platform in new[]{"Epic","GOG"}){
            var connection=GetStoreConnection(platform);
            if(connection.Account!=null && !connection.NeedsLogin)RunStoreAccount(platform,false);
        }
    }
    int? steamSyncGeneration;
    DateTime lastSteamSync;
    async void SyncSteam(bool requested=true){
        var id=SteamIdentity();
        int generation=identityGeneration;
        var key=SteamApiKey();
        if(id==""||String.IsNullOrEmpty(key)||steamSyncGeneration==generation)return;
        steamSyncGeneration=generation;
        lastSteamSync=DateTime.UtcNow;
        try{
            using(var http=SteamClient(key)){
                string body=await http.GetStringAsync("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?steamid="+id+"&include_appinfo=1&include_played_free_games=1");
                if(IsDisposed||generation!=identityGeneration||SteamIdentity()!=id)return;
                var result=json.Deserialize<OwnedResponse>(body);
                var response=result.response;
                if(response==null || response.games==null && response.game_count!=0)throw new InvalidDataException();
                var games=response.games??new List<OwnedGame>();
                try{
                    var recent=await http.GetStringAsync("https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v1/?steamid="+id);
                    var activity=json.Deserialize<RecentResponse>(recent).response;
                    if(activity!=null && activity.total_count.HasValue && (activity.total_count==0 || activity.games!=null)){
                        var times=(activity.games??new List<OwnedGame>()).ToDictionary(g=>g.appid,g=>g.playtime_2weeks);
                        foreach(var game in games){
                            int? minutes;
                            if(times.TryGetValue(game.appid,out minutes))game.playtime_2weeks=minutes;
                            else if(activity.total_count==times.Count)game.playtime_2weeks=0;
                        }
                    }
                }catch(Exception){/* Keep any recent playtime reported by GetOwnedGames. */}
                if(IsDisposed||generation!=identityGeneration||SteamIdentity()!=id)return;
                var library=json.Serialize(games);
                bool changed=library!=json.Serialize(syncedGames);
                syncedGames=games;
                if(changed || !steamLibraryFresh)Send(new{steamOwned=syncedGames,identity=id});
                steamLibraryFresh=true;
                if(!changed && File.Exists(OwnedFile))return;
                try{
                    File.WriteAllText(OwnedFile,json.Serialize(new OwnedCache{identity=id,games=syncedGames}));
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
        }catch(Exception){if(!IsDisposed && requested && generation==identityGeneration)Send(new{launchNotice="Library sync unavailable. Check your Steam API key and game privacy settings."});}
        finally{if(steamSyncGeneration==generation)steamSyncGeneration=null;}
    }
    class OwnedResponse {public Owned response{get;set;}}
    class Owned {public int? game_count{get;set;}public List<OwnedGame> games{get;set;}}
    class RecentResponse {public Recent response{get;set;}}
    class Recent:Owned {public int? total_count{get;set;}}
    class OwnedGame {public int appid{get;set;}public string name{get;set;}public int playtime_forever{get;set;}public int? playtime_2weeks{get;set;}public long rtime_last_played{get;set;}}
}
