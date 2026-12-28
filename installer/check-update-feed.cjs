// Stands in for GitHub's release service. Serves obj/feed/latest.json, and the download through a redirect.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const feed=path.join(__dirname,"../obj/feed");
http.createServer((request,response)=>{
  if(request.url==="/repositories/1514865054/releases/latest" && fs.existsSync(feed+"/latest.json"))return response.end(fs.readFileSync(feed+"/latest.json"));
  if(request.url==="/repos/owner/nexus/releases/assets/1")return response.writeHead(302,{location:"http://127.0.0.1:18990/file"}).end();
  if(request.url==="/file")return response.end(fs.readFileSync(feed+"/Nexus-Setup.exe"));
  response.writeHead(404).end();
}).listen(18990,"127.0.0.1");
