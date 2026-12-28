function reviewNode(tag,text,cls){
  const el=document.createElement(tag);
  el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function reviewBlock(container,heading,href){
  container.replaceChildren();
  container.classList.add("reviewFeed");
  const head=reviewNode("div","","reviewHead");
  head.append(reviewNode("strong",heading));
  if(href){
    const link=document.createElement("a");
    followCatalogLink(link,href,"All reviews ↗");
    head.append(link);
  }
  container.append(head);
}
function reviewExcerpt(container,body,label,href){
  const text=body?.replace(/\s+/g," ").trim();
  if(!text)return false;
  const quote=reviewNode("blockquote","","reviewExcerpt");
  if(label)quote.append(reviewNode("b",label));
  const short=Array.from(text).slice(0,240).join("");
  quote.append(reviewNode("p",short+(short.length<text.length?"…":"")));
  if(href){
    const link=document.createElement("a");
    followCatalogLink(link,href,"Read review ↗");
    quote.append(link);
  }
  container.append(quote);
  return true;
}
function loadCriticReviews(container,raw){
  container.replaceChildren();
  if(typeof raw?.reviews!=="string")return;
  const text=storeDescription(raw.reviews);
  if(!text)return;
  reviewBlock(container,"Press excerpts on Steam");
  for(const item of text.split(/\n\s*\n/).filter(Boolean).slice(0,2))reviewExcerpt(container,item);
}
async function loadGameReviews(container,game,provider,signal,ratingsPanel){
  if(!container || !/^\d+$/.test(game.id))return;
  const isSteam=provider==="Steam";
  const base="https://steamcommunity.com/app/"+game.id+"/reviews/";
  const href=isSteam?base:providerProductLink("GOG",game.url);
  reviewBlock(container,provider+" player reviews",href);
  const status=reviewNode("small","Loading reviews…");
  container.append(status);
  try{
    let shown=0;
    if(isSteam){
      const html=await catalogRequest(new URL(base+"?browsefilter=toprated&filterLanguage=english&l=english"),signal,"text");
      if(signal.aborted || !status.parentNode)return;
      const template=document.createElement("template");
      template.innerHTML=html;
      for(const card of template.content.querySelectorAll(".apphub_Card")){
        const body=card.querySelector(".apphub_CardTextContent");
        if(!body)continue;
        const date=body.querySelector(".date_posted");
        const label=[card.querySelector(".title")?.textContent.trim(),date?.textContent.trim()].filter(Boolean).join(" · ");
        body.querySelectorAll(".date_posted,script,style").forEach(el=>el.remove());
        const source=catalogLink(card.dataset.modalContentUrl,["steamcommunity.com"]);
        if(reviewExcerpt(container,body.textContent,label,source))shown++;
        if(shown>=2)break;
      }
    }else{
      const data=await catalogRequest(new URL("https://reviews.gog.com/v1/products/"+game.id+"/reviews?language=en-US"),signal);
      if(signal.aborted || !status.parentNode)return;
      if(Number.isFinite(data.overallAvgRating) && data.ratingCount>0){
        if(ratingsPanel){
          const badge=reviewNode("b","GOG · "+data.overallAvgRating.toFixed(1)+" / 5","gogScore");
          badge.title=data.ratingCount.toLocaleString()+" ratings";
          ratingsPanel.append(badge);
        }
        status.before(reviewNode("small",data.overallAvgRating.toFixed(1)+" / 5 · "+data.ratingCount.toLocaleString()+" ratings"));
      }
      for(const row of data._embedded?.items||[]){
        const value=row.rating?.value;
        const label=[Number.isFinite(value)?value+" / 5":"",row.content?.title].filter(Boolean).join(" · ");
        if(typeof row.content?.description==="string" && reviewExcerpt(container,row.content.description,label))shown++;
        if(shown>=2)break;
      }
    }
    if(shown)status.remove();
    else status.textContent="No public excerpts available here.";
  }catch{
    status.textContent="Review excerpts unavailable.";
  }
}
