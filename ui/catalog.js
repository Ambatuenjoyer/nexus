const catalogSources = {
  Steam: {
    endpoint: "https://store.steampowered.com/search/results/",
    browse: "https://store.steampowered.com/search/",
    sort: ["_ASC", "Name_ASC", "Price_ASC", "Price_DESC", "Released_DESC"]
  },
  GOG: {
    endpoint: "https://catalog.gog.com/v1/catalog",
    browse: "https://www.gog.com/en/games",
    sort: ["desc:trending", "asc:title", "asc:price", "desc:price", "desc:releaseDate"]
  }
};
const catalogSize = 48;
let catalogSerial = 0;

function catalogRequest(url, signal, format="json") {
  if (signal.aborted) return Promise.reject(signal.reason);
  const host = ["https://launcher.nexus.example","https://nexus.example"].includes(location.origin) && window.chrome?.webview;
  if (!host) return fetch(url, {credentials:"omit", signal}).then(response => {
    if (!response.ok) throw Error("Catalog request failed");
    return format==="text"?response.text():response.json();
  });
  return new Promise((resolve, reject) => {
    const id = ++catalogSerial;
    function cleanup() {
      signal.removeEventListener("abort", cancel);
      host.removeEventListener("message", receive);
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    function receive({data}) {
      if (data.catalogId !== id) return;
      cleanup();
      if (!data.catalogBody) return reject(Error("Catalog request failed"));
      try {resolve(format==="text"?data.catalogBody:JSON.parse(data.catalogBody))} catch (error) {reject(error)}
    }
    host.addEventListener("message", receive);
    signal.addEventListener("abort", cancel, {once:true});
    host.postMessage({op:"catalog", id, url:url.href});
  });
}

function catalogUrl(state) {
  const {provider, term, sort, number, deals} = state;
  const source = catalogSources[provider];
  const url = new URL(source.endpoint);
  const params = provider === "Steam"
    ? {...(term ? {term} : {}), start:(number-1)*catalogSize, count:catalogSize, sort_by:source.sort[sort],
       category1:998, infinite:1, ignore_preferences:1, l:"english", cc:"de"}
    : {limit:catalogSize, page:number, order:source.sort[sort], productType:"in:game,pack", locale:"en-US",
       countryCode:"DE", currencyCode:"EUR"};
  if (provider==="Steam"){
    if(deals)params.specials=1;
    if(state.genre)params.tags=state.genre;
    if(state.exclude)params.untags=state.exclude;
    if(state.hideFree)params.hidef2p=1;
    if(state.mode)params.category2=state.mode;
    if(state.type)params.category1=state.type;
    if(state.price)params.maxprice=state.price;
  }else{
    if(state.genre)params.genres="in:"+state.genre;
    if(state.type)params.productType="in:"+state.type;
    if(state.price)params.price="between:0,"+(state.price==="free"?"0":state.price);
  }
  if (provider === "GOG") {
    if (deals) params.discounted = "eq:true";
    if (term) params.query = "like:"+term;
  }
  const search = new URLSearchParams(params).toString();
  url.search = provider==="Steam" ? search.replace(/\+/g,"%20") : search;
  return url;
}

function readCatalog(data, provider) {
  if (provider === "GOG") {
    if (!Array.isArray(data.products) || !Number.isInteger(data.pages)) throw Error("Unexpected GOG response");
    return {
      total:data.productCount,
      pages:data.pages,
      rows:data.products.map(g => ({
        id:String(g.id), title:g.title, url:g.storeLink || "https://www.gog.com/en/game/"+encodeURIComponent(g.slug),
        image:g.coverHorizontal || g.coverVertical, release:(g.storeReleaseDate || g.releaseDate || "").toString().slice(0,10),
        price:g.price?.final || "", original:g.price?.base || "", discount:g.price?.discount,
        genres:g.genres?.map(genre=>genre.name), developers:g.developers, publishers:g.publishers, platforms:g.operatingSystems,
        kind:g.productType
      }))
    };
  }
    const total = Number(data.total_count);
  if (!Number.isInteger(total) || (total > 0 && typeof data.results_html !== "string")) {
    throw Error("Unexpected Steam response");
  }
  const template = document.createElement("template");
  template.innerHTML = data.results_html || "";
  const rows = [...template.content.querySelectorAll(".search_result_row")].map(row => {
    const rating=row.querySelector(".search_review_summary")?.getAttribute("data-tooltip-html")
      ?.match(/(\d{1,3})% of the ([\d,]+) user reviews/i);
    const value = selector => row.querySelector(selector)?.textContent.trim() || "";
    return {
      id:row.getAttribute("data-ds-appid") || row.getAttribute("href")?.match(/\/app\/(\d+)/)?.[1],
      title:value(".title"), url:row.getAttribute("href"), image:row.querySelector("img")?.getAttribute("src"),
      release:value(".search_released"), price:value(".discount_final_price") || value(".search_price"),
      tags:(row.getAttribute("data-ds-tagids")?.match(/\d+/g)||[]).map(Number),
      review:rating?rating[1]+"% positive · "+rating[2]+" Steam reviews":"",
      original:value(".discount_original_price"), discount:value(".discount_pct")
    };
  });
  if (total && !rows.length) throw Error("Missing Steam results");
  return {total, pages:Math.ceil(total/catalogSize), rows};
}

function catalogLink(raw, hosts) {
  try {
    const url = new URL(raw, "https://www.gog.com");
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        typeof raw === "string" && raw && hosts.some(host => url.hostname === host || url.hostname.endsWith("."+host))) {
      return url.href;
    }
  } catch {}
  return "";
}

function followCatalogLink(link, url, title) {
  link.href = url;
  link.textContent = title;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
}
async function steamPlayerCount(id,signal) {
  const url=new URL("https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/");
  url.searchParams.set("appid",id);
  const count=(await catalogRequest(url,signal)).response?.player_count;
  if(!Number.isSafeInteger(count) || count<0)throw Error("Steam player count unavailable");
  return count;
}
const steamTags={
  Singleplayer:4182,Indie:492,Action:19,Casual:597,Adventure:21,Action:19, Adventure:21, RPG:122, Strategy:9, Simulation:599, Racing:699, Sports:701, Puzzle:1664, Shooter:1774, Horror:1667, Indie:492,
  "Free to Play":113,Multiplayer:3859,"Open World":1695,"Co-op":1685,
  "Online Co-Op":3843,"Story Rich":1742,"First-Person":3839,"Third Person":1697,
  "2D":3871,"3D":4195,Survival:1662,FPS:1663,Fantasy:1684,"Sci-fi":3942,
  "Anime":4085,"Pixel Graphics":3964,"Turn-Based Strategy":1741,"Action RPG":4231,
  "Dark Fantasy":4604,"Roguelike":1716,"Roguelite":3959,Sandbox:3810,
  Relaxing:1654,"Atmospheric":4166,"Great Soundtrack":1756,"Exploration":3834,
  "Local Multiplayer":7368,Platformer:1625,Arcade:1773,"Early Access":493,
  "Massively Multiplayer":128,"City Builder":4328,"Base Building":7332,
  "Controller":7481,"VR":21978,"Card Game":1666,"Souls-like":29482,
  "Mystery":5716,"Visual Novel":3799,"Historical":3987,"Stealth":1687,
  "Hack and Slash":1646,"Beat 'em up":4158,"Zombies":1659,Space:1755,
  "Building":1643,"Family Friendly":5350,"Funny":4136,"Physics":3968,
  "Post-apocalyptic":3835,"Cyberpunk":4115,"Dungeon Crawler":1720,"MMORPG":1754,
  "Crafting":1702,"Choices Matter":6426,"Walking Simulator":5900,"Management":12472
};

function safeStoreImage(url) {
  return catalogLink(url,["akamaihd.net","steamstatic.com","gog-statics.com","ytimg.com","gog.com"]);
}

function productDetailsUrl(provider,id) {
  if (provider === "Steam") {
    const url = new URL("https://store.steampowered.com/api/appdetails");
    url.search = new URLSearchParams({appids:id,cc:"de",l:"english"});
    return url;
  }
  const url = new URL("https://api.gog.com/products/"+id);
  url.search = new URLSearchParams({expand:"description,screenshots,videos,expanded_dlcs",locale:"en-US"});
  return url;
}

function providerProductLink(provider, raw) {
  return catalogLink(raw,provider==="Steam" ? ["store.steampowered.com"] : ["gog.com"]);
}

function storeDescription(html) {
  const template = document.createElement("template");
  template.innerHTML = typeof html === "string" ? html.replace(/<\/(p|li|h[1-6]|div)>|<br\s*\/?>/gi,"$&\n") : "";
  template.content.querySelectorAll("style,script").forEach(element=>element.remove());
  return template.content.textContent.trim().replace(/\n\s*\n/g,"\n\n");
}

function productData(provider,data) {
  if (provider==="Steam") {
    const videos = (data.movies || []).map(movie=>({
      name:movie.name || "Trailer", thumb:movie.thumbnail,
      video:catalogLink(movie.mp4?.max || movie.webm?.max || movie.hls_h264,["steamstatic.com","akamaihd.net"])
    })).filter(media=>media.video);
    const screens = (data.screenshots || []).map(screen=>({image:screen.path_full,thumb:screen.path_thumbnail}));
    return {
      image:data.header_image, description:storeDescription(data.short_description),
      about:storeDescription(data.about_the_game || data.detailed_description),
      genres:data.genres?.map(genre=>genre.description), developers:data.developers, publishers:data.publishers,
      platforms:Object.keys(data.platforms || {}).filter(os=>data.platforms[os]), release:data.release_date?.date,
      media:[...videos,...screens], hasDlc:data.dlc?.length>0
    };
  }
  const videos = (data.videos || []).map((video,index)=>{
    const url = catalogLink(video.video_url,["youtube.com"]);
    const id = url && new URL(url).pathname.match(/^\/embed\/([\w-]{11})$/)?.[1];
    return {name:"Trailer "+(index+1),thumb:video.thumbnail_url,
      embed:id ? "https://www.youtube-nocookie.com/embed/"+id : ""};
  }).filter(media=>media.embed);
  const screens = (data.screenshots || []).map(screen=>({
    image:screen.formatted_images?.find(img=>img.formatter_name==="ggvgl")?.image_url ||
      screen.formatter_template_url?.replace("{formatter}","ggvgl"),
    thumb:screen.formatted_images?.[0]?.image_url
  }));
  const description = data.description || {};
  const dlc = Array.isArray(data.expanded_dlcs) ? data.expanded_dlcs : Object.values(data.expanded_dlcs || {});
  return {
    image:data.images?.logo2x || data.images?.logo,
    description:storeDescription(description.lead),
    about:storeDescription(description.full) || storeDescription(description.lead),
    media:[...videos,...screens],
    dlc:dlc.filter(item=>item?.id && item.title).map(item=>({
      id:String(item.id), title:item.title, url:item.links?.product_card, kind:"dlc"
    }))
  };
}

async function steamReviewFor(game,signal){
  if(game.review)return game.review;
  const url=catalogUrl({provider:"Steam",term:game.title,sort:0,number:1,deals:false});
  if(game.kind==="dlc")url.searchParams.set("category1",21);
  const rows=readCatalog(await catalogRequest(url,signal),"Steam").rows;
  return rows.find(row=>String(row.id)===String(game.id))?.review || "";
}

function sameStoreTitle(title) {
  return title.normalize("NFC").toLocaleLowerCase("en").replace(/[™®©]/g,"")
    .replace(/[‘’]/g,"'").replace(/[‐‑–—]/g,"-").replace(/\s+/g," ").trim();
}

async function compareProduct(game, provider, signal) {
  const other = provider==="Steam" ? "GOG" : "Steam";
  const url = catalogUrl({provider:other,term:game.title.replace(/[™®©]/g,""),sort:0,number:1,deals:false});
  if (game.kind==="dlc") {
    if (other==="Steam") url.searchParams.set("category1",21);
    else url.searchParams.set("productType","in:dlc");
  }
  const data = await catalogRequest(url,signal);
  const {rows} = readCatalog(data,other);
  const matches = rows.filter(row=>row.title && sameStoreTitle(row.title)===sameStoreTitle(game.title) &&
    providerProductLink(other,row.url) && (other!=="Steam" || /^\d+$/.test(row.id)));
  return matches.length===1 ? matches[0] : null;
}
