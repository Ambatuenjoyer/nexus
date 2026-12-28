using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;

static class CatalogTransport {
    static readonly object steamBackoffLock=new object();
    static DateTime steamRetryAfter;
    internal static bool SteamRequestsPaused {
        get {lock(steamBackoffLock)return DateTime.UtcNow<steamRetryAfter;}
    }
    internal static void PauseSteamRequests(DateTime? retryAfter=null) {
        var fallback=DateTime.UtcNow.AddMinutes(5);
        var until=retryAfter.HasValue && retryAfter.Value>fallback?retryAfter.Value:fallback;
        lock(steamBackoffLock)if(until>steamRetryAfter)steamRetryAfter=until;
    }
    static readonly HttpClient catalogHttp = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false, AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate
    }) {
        Timeout=TimeSpan.FromSeconds(12), MaxResponseContentBufferSize=4*1024*1024
    };

    internal static async System.Threading.Tasks.Task<string> Fetch(string url) {
        string body=null;
        Uri uri;
        if(url!=null && url.Length<=4096 &&
            Uri.TryCreate(url,UriKind.Absolute,out uri) &&
            uri.Scheme==Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length==0 &&
            ((uri.Host=="steamcharts.com" && Regex.IsMatch(uri.AbsolutePath,@"\A/app/[0-9]+/chart-data\.json\z")) ||
             (uri.Host=="www.twitch.tv" && Regex.IsMatch(uri.AbsolutePath,@"\A/directory/category/[a-z0-9-]+\z")) ||
             (uri.Host=="twitchtracker.com" && Regex.IsMatch(uri.AbsolutePath,@"\A/games/[0-9]+\z")) ||
             (uri.Host=="www.twitchmetrics.net" && Regex.IsMatch(uri.AbsolutePath,@"\A/g/[0-9]+-[a-z0-9-]+\z")) ||
             (uri.Host=="steamcommunity.com" && Regex.IsMatch(uri.AbsolutePath,@"\A/app/[0-9]+/reviews/\z")) ||
             (uri.Host=="reviews.gog.com" && Regex.IsMatch(uri.AbsolutePath,@"\A/v1/products/[0-9]+/reviews\z")) ||
             (uri.Host=="store.steampowered.com" &&
              (uri.AbsolutePath=="/search/results/" || uri.AbsolutePath=="/api/appdetails" ||
               (uri.Query=="?l=english" && Regex.IsMatch(uri.AbsolutePath,@"\A/app/[1-9][0-9]{0,9}/\z")) ||
               uri.AbsolutePath=="/api/dlcforapp/" || Regex.IsMatch(uri.AbsolutePath,@"\A/appreviews/[0-9]+\z"))) ||
             (uri.Host=="api.steampowered.com" && (uri.AbsolutePath=="/ISteamUserStats/GetNumberOfCurrentPlayers/v1/" ||
              uri.AbsolutePath=="/ISteamNews/GetNewsForApp/v2/" ||
              (uri.AbsolutePath=="/ISteamChartsService/GetMostPlayedGames/v1/" && uri.Query.Length==0))) ||
             (uri.Host=="catalog.gog.com" && uri.AbsolutePath=="/v1/catalog") ||
             (uri.Host=="api.gog.com" && Regex.IsMatch(uri.AbsolutePath,@"\A/products/[0-9]+(?:/prices)?\z")))) {
            bool steam=uri.Host=="store.steampowered.com" || uri.Host=="api.steampowered.com" || uri.Host=="steamcommunity.com";
            if(steam && SteamRequestsPaused)return null;
            try {
                using(var request=new HttpRequestMessage(HttpMethod.Get,uri)) {
                    if(uri.Host=="store.steampowered.com" && uri.AbsolutePath=="/search/results/"){
                        // Steam serves this endpoint as a storefront AJAX request.
                        request.Headers.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36");
                        request.Headers.Accept.ParseAdd("application/json");
                        request.Headers.Referrer=new Uri("https://store.steampowered.com/search/");
                        request.Headers.Add("X-Requested-With","XMLHttpRequest");
                    }
                    using(var response=await catalogHttp.SendAsync(request)) {
                        if(steam && (response.StatusCode==HttpStatusCode.Forbidden || (int)response.StatusCode==429)){
                            var retry=response.Headers.RetryAfter;
                            DateTime? until=null;
                            if(retry!=null){
                                if(retry.Date.HasValue)until=retry.Date.Value.UtcDateTime;
                                else if(retry.Delta.HasValue)until=DateTime.UtcNow+retry.Delta.Value;
                            }
                            PauseSteamRequests(until);
                            return null;
                        }
                        response.EnsureSuccessStatusCode();
                        body=await response.Content.ReadAsStringAsync();
                        if(steam && body.IndexOf("<title>Access Denied</title>",StringComparison.OrdinalIgnoreCase)>=0){
                            PauseSteamRequests();
                            return null;
                        }
                    }
                }
            } catch(HttpRequestException) {
                // The Store offers a retry and direct storefront link.
            } catch(OperationCanceledException) {
                // Report timeout through the same Store status.
            } catch(IOException) {
                // The provider connection was interrupted.
            }
        }
        return body;
    }
}
