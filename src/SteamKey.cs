using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

partial class BrowserHost {
    string SteamApiKey(){
        // The isolated smoke-test profile must never load the user's credentials.
        if(test)return "";
        var file=Path.Combine(root,"steam-key.dat");
        try {
            if(File.Exists(file)){
                var bytes=ProtectedData.Unprotect(File.ReadAllBytes(file),null,DataProtectionScope.CurrentUser);
                try {
                    var value=Encoding.ASCII.GetString(bytes);
                    if(Regex.IsMatch(value,@"\A[0-9a-fA-F]{32}\z"))return value;
                } finally { Array.Clear(bytes,0,bytes.Length); }
            }
        } catch(CryptographicException){} catch(IOException){} catch(UnauthorizedAccessException){}
        return Environment.GetEnvironmentVariable("NEXUS_STEAM_WEB_API_KEY")??"";
    }
}
