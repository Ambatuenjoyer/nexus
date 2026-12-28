// Twelve made-up games and their artwork for the pictures in the README. Everything is drawn here, so no real game's
// pictures end up in the repository.
const games=[
  {id:9000001,name:"Lantern Tide",hours:64,days:0,genre:"Adventure",motif:"lighthouse",font:"Caladea",sky:["#0b1a3a","#28507f","#f0a868"],land:["#33587c","#1c3a5c","#0a1a30"],sun:"#ffe2ad",water:true,stars:true},
  {id:9000002,name:"Velvet Rally",hours:41,days:1,genre:"Racing",motif:"car",font:"Inter Display",sky:["#2b0f4d","#c2316f","#ffb35c"],land:["#7c2468","#4a1552","#1c0828"],sun:"#ffe08a",big:true},
  {id:9000003,name:"The Quiet Reactor",hours:28,days:2,genre:"Puzzle",motif:"reactor",font:"JetBrains Mono",sky:["#07211f","#1f6a5c","#cfe6a0"],land:["#2a6b5e","#12433d","#06201e"],sun:"#f3ffd0"},
  {id:9000004,name:"Northbound 88",hours:19,days:4,genre:"Simulation",motif:"train",font:"Inter Display",sky:["#16233f","#5a7fae","#f3d9d6"],land:["#8fa9c9","#4e6b93","#1c2c49"],sun:"#ffffff",snow:true},
  {id:9000005,name:"Duskwarden",hours:112,days:6,genre:"RPG",motif:"castle",font:"DejaVu Serif",sky:["#170d26","#5b2a57","#ea7a4c"],land:["#4b2550","#2b1535","#100818"],sun:"#ffcf8f",stars:true,birds:true},
  {id:9000006,name:"Moss & Marrow",hours:33,days:8,genre:"RPG",motif:"tree",font:"Bitstream Charter",sky:["#0c2418","#2f7045","#e4dc8c"],land:["#2f6b46","#174428","#081d12"],sun:"#fbf6b8"},
  {id:9000007,name:"Orbit Janitor",hours:22,days:10,genre:"Simulation",motif:"station",font:"JetBrains Mono",sky:["#03040d","#101a3f","#2c3b78"],land:["#26346b","#151d45","#070a1c"],sun:"#9fc4ff",stars:true,planet:true},
  {id:9000008,name:"Saltglass",hours:15,days:20,genre:"Adventure",motif:"crystals",font:"Caladea",sky:["#1f3f5e","#e08a72","#ffe0b0"],land:["#cf8468","#8f4b4c","#3a1d2b"],sun:"#fff3d6",big:true},
  {id:9000009,name:"Neon Orchard",hours:47,days:24,genre:"Action",motif:"city",font:"Inter Display",sky:["#080b22","#2a1c66","#ff4fa3"],land:["#3a2482","#1d1550","#0a0822"],sun:"#ff9ad0",stars:true,water:true},
  {id:9000010,name:"Paper Harbor",hours:9,days:31,genre:"Puzzle",motif:"boat",font:"Bitstream Charter",sky:["#2c7a86","#8fd0c4","#fdeec4"],land:["#5fa8a3","#2f7780","#154a57"],sun:"#ffffff",water:true,birds:true},
  {id:9000011,name:"Kite & Cinder",hours:0,days:null,genre:"Action",motif:"volcano",font:"DejaVu Serif",sky:["#1c0a12","#8a2230","#ff9a4a"],land:["#6b1e2b","#3b1019","#15060a"],sun:"#ffd27a",kites:true},
  {id:9000012,name:"Tiny Monsoon",hours:0,days:null,genre:"Strategy",motif:"umbrella",font:"Inter Display",sky:["#15263a","#3d6c8c","#b9d8dc"],land:["#3f7088","#23475d","#0e2230"],sun:"#e8f6f8",rain:true},
];
const random=seed=>()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296};
const n=value=>Math.round(value*10)/10;

// A rough mountain line from left to right, closed at the bottom.
function ridge(next,w,h,base,height,steps){
  let line=[0,0];
  for(let size=1;line.length<steps;size*=.52)
    line=line.flatMap((y,i)=>i?[(line[i-1]+y)/2+(next()-.5)*size,y]:[y]);
  return `M0 ${h} `+line.map((y,i)=>`L${n(i/(line.length-1)*w)} ${n(base-(y+.35)*height)}`).join(" ")+` L${w} ${h}Z`;
}

// Silhouettes stand on 0,0 and are about 300 high.
const motifs={
  lighthouse:c=>`<path fill="${c.dark}" d="M-190 40Q-120-18-30-20H50Q130-12 200 40Z"/><path fill="${c.mid}" d="M-34-18-20-232H20L34-18Z"/>
    <path fill="${c.sun}" opacity=".85" d="M-31-66-29-104H29L31-66ZM-25.500-150-23-186H23L25.500-150Z"/><path fill="${c.dark}" d="M-32-232H32V-242H-32ZM-19-276H19L0-300ZM-19-242H-15V-276H-19ZM15-242H19V-276H15Z"/>
    <rect fill="${c.sun}" x="-15" y="-276" width="30" height="34"/><path fill="url(#beam)" d="M-10-262-900-420V-120Z"/><circle fill="url(#glow)" cy="-259" r="120"/>`,
  car:c=>`<path fill="${c.dark}" d="M-700 60 -60-4H120L900 60Z"/><path fill="${c.sun}" opacity=".7" d="M20 60 26 24H34L40 60ZM27 16 29 0H31L33 16Z"/>
    <g transform="translate(-20 4) scale(1.250)"><path fill="${c.dark}" d="M-150 0Q-156-34-120-42L-66-50Q-30-86 24-84 62-82 92-48L138-40Q156-32 152 0Z"/><path fill="${c.haze}" opacity=".8" d="M-50-50Q-22-74 12-75V-50ZM22-75Q52-74 76-49H22Z"/>
    <circle cx="-92" r="25" fill="#08060c"/><circle cx="94" r="25" fill="#08060c"/><circle cx="-92" r="11" fill="${c.mid}"/><circle cx="94" r="11" fill="${c.mid}"/><path fill="${c.sun}" d="M-152-28-132-33-134-20-153-18Z"/><path fill="url(#beam)" transform="translate(-140-24) scale(.5)" d="M0 0-800-70V130Z"/></g>`,
  reactor:c=>[[-120,1],[70,.78]].map(([x,s])=>`<g transform="translate(${x}) scale(${s})"><path fill="url(#steam)" d="M-50-280Q-130-380-60-450 40-540 180-500 100-440 120-380 130-310 50-280Z"/><path fill="${c.dark}" d="M-100 30Q-52-120-62-280H62Q52-120 100 30Z"/><path fill="${c.haze}" opacity=".35" d="M30-280H62Q52-120 100 30H60Q26-120 30-280Z"/></g>`).join("")+
    `<path fill="${c.dark}" d="M-260 30V-40H-190V-70H-176V-40H190V-110H206V-40H240V30Z"/>`+[-240,-215,130,155,180].map(x=>`<rect x="${x}" y="-22" width="12" height="14" fill="${c.sun}"/>`).join(""),
  train:c=>`<path fill="${c.dark}" d="M-1500 10H1500V60H-1500Z"/><path stroke="${c.dark}" stroke-width="7" d="M-1500-150H1500"/>`+Array.from({length:12},(_,i)=>`<path fill="${c.dark}" d="M${-1210+i*220}-190h8V20h-8zM${-1230+i*220}-168h48v7h-48z"/>`).join("")+
    [0,1,2,3].map(i=>`<g transform="translate(${-90+i*262})"><path fill="${c.mid}" d="${i?"M-126 0V-104H126V0Z":"M-126 0V-34Q-104-96-40-104H126V0Z"}"/><path fill="${c.dark}" d="M-120 0H126V-22H-120Z"/>`+[-64,-20,24,68].map(x=>`<rect x="${x}" y="-80" width="32" height="30" rx="4" fill="${c.sun}"/>`).join("")+`</g>`).join("")+`<path fill="url(#beam)" transform="translate(-210-32) scale(.7)" d="M0 0-800-60V90Z"/>`,
  castle:c=>`<path fill="${c.dark}" d="M-330 60Q-200-30-120-40H140Q240-20 340 60Z"/><path fill="${c.dark}" d="M-130-30V-150H-112V-162H-98V-150H-84V-162H-70V-150H-50V-250H-58L-22-322 14-250H6V-130H40V-196H34L66-262 98-196H92V-120H120V-134H134V-120H150V-30Z"/>`+
    [[-28,-226],[-28,-176],[60,-172],[-96,-116],[118,-88],[4,-92]].map(([x,y])=>`<path fill="${c.sun}" d="M${x} ${y}q6-10 12 0v18h-12z"/>`).join("")+`<path fill="${c.sun}" opacity=".9" d="M-14-30V-56Q0-74 14-56V-30Z"/><path stroke="${c.dark}" stroke-width="4" d="M-22-320V-352"/><path fill="${c.haze}" d="M-20-352 16-342-20-332Z"/>`,
  tree:c=>`<path fill="${c.dark}" d="M-70 40Q-24-20-30-130-60-170-110-184-60-186-26-160-20-210-52-250-8-226 0-176 26-220 72-236 34-196 26-150 60-166 104-160 50-140 30-110 26-10 80 40Z"/>`+
    [[-110,-220,72],[-40,-280,88],[50,-270,82],[112,-196,66],[0,-216,70]].map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c.dark}"/><circle cx="${x+10}" cy="${y-14}" r="${r*.78}" fill="${c.mid}" opacity=".75"/>`).join("")+
    [[-150,-90],[-70,-60],[96,-100],[150,-60],[40,-40],[-190,-180],[190,-220]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="26" fill="url(#glow)"/><circle cx="${x}" cy="${y}" r="4" fill="${c.sun}"/>`).join(""),
  station:c=>`<g transform="translate(0-190) rotate(-16)"><path fill="#8da2d8" d="M-34-26H34V26H-34Z"/><path fill="#5e70a8" d="M-34 4H34V26H-34Z"/><ellipse rx="150" ry="40" fill="none" stroke="#aebde8" stroke-width="13"/><path stroke="#7f92cb" stroke-width="7" d="M-140 0H140"/><path fill="#dfe8ff" d="M-14-26H14V-74H-14Z"/><circle cy="-80" r="17" fill="#c5d2f5"/>
    <path fill="#3d62c9" d="M-300-34H-170V34H-300ZM170-34H300V34H170Z"/><path stroke="#9db8ff" stroke-width="2" d="M-268-34V34M-235-34V34M-202-34V34M202-34V34M235-34V34M268-34V34M-300 0H-170M170 0H300"/></g>`,
  crystals:c=>`<path fill="${c.dark}" d="M-360 60Q-160-26 0-22T360 60Z"/>`+[[-150,170,34,-14],[-84,250,42,-6],[0,320,54,2],[84,220,40,9],[150,140,30,18]].map(([x,t,b,a])=>`<g transform="translate(${x}) rotate(${a})"><path fill="#f7c9b0" opacity=".9" d="M${-b} 20V${-t+44}L0 ${-t}V20Z"/><path fill="#b9606a" opacity=".95" d="M0 20V${-t}L${b} ${-t+44}V20Z"/><path fill="#fff" opacity=".45" d="M${-b+8} 0V${-t+54}L-8 ${-t+30}V0Z"/></g>`).join(""),
  city:c=>{const next=random(77);return Array.from({length:17},(_,i)=>{const x=-400+i*48,t=90+next()*230,b=40+next()*22;let s=`<rect x="${x}" y="${-t}" width="${b}" height="${t+10}" fill="${i%3?c.dark:c.mid}"/>`;
    for(let y=-t+14;y<-14;y+=17)for(let k=8;k<b-9;k+=13)if(next()>.52)s+=`<rect x="${n(x+k)}" y="${n(y)}" width="6" height="8" fill="${next()>.45?"#ff7cc4":"#6ce5ff"}" opacity=".85"/>`;return s}).join("")+`<circle cx="60" cy="-170" r="150" fill="url(#glow)"/>`},
  boat:c=>`<path fill="#fffdf4" d="M-6-46V-268L-128-46Z"/><path fill="#f3d8b4" d="M6-46V-238L104-46Z"/><path fill="#e8604c" d="M-160-36H150L104 22H-112Z"/><path fill="#b9402f" d="M-8-36H150L104 22H-8Z"/><path fill="#fff" opacity=".25" d="M-170 34H160L120 40H-120Z"/>`,
  volcano:c=>`<path fill="${c.dark}" d="M-560 70-90-270Q-60-250-30-262 10-246 60-270L560 70Z"/><path fill="#ffb347" d="M-84-266Q-60-250-30-260 10-246 54-266L40-236 52-150 26-196 8-96-14-206-40-130-46-220Z"/><circle cx="-14" cy="-300" r="230" fill="url(#glow)"/><path fill="url(#steam)" d="M-70-280Q-150-380-60-470 60-560 190-500 90-440 110-360 90-300 40-280Z"/>`,
  umbrella:c=>`<path fill="${c.dark}" d="M-360 60Q-160-16 0-14T360 60Z"/><path fill="none" stroke="#f1e9d8" stroke-width="9" stroke-linecap="round" d="M0-250V-20Q0 10 26 6 42 0 38-20"/><path fill="#f2b134" d="M-180-140Q-160-272 0-280 160-272 180-140 150-166 120-140 90-166 60-140 30-166 0-140-30-166-60-140-90-166-120-140-150-166-180-140Z"/><path fill="#d98a1c" d="M0-280Q160-272 180-140 150-166 120-140 90-166 60-140 60-230 0-280Z"/>`,
};

function scene(game,w,h){
  const next=random(game.id*7), [top,middle,horizon]=game.sky, [far,mid,dark]=game.land;
  const tall=h>w, x=w*(tall?.52:.7), ground=h*(tall?.8:.84), size=(tall?w/600*.92:h/620)*1.25;
  const sunX=x-(tall?w*.16:w*.1), sunY=ground-h*(tall?.4:.5), sunR=(game.big?.2:.1)*(tall?w:h);
  const colors={sun:game.sun,haze:horizon,mid,dark};
  const dot=(count,draw)=>Array.from({length:count},draw).join("");
  const back=ground-h*.02;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".55" stop-color="${middle}"/><stop offset=".86" stop-color="${horizon}"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="${game.sun}" stop-opacity=".75"/><stop offset=".35" stop-color="${game.sun}" stop-opacity=".25"/><stop offset="1" stop-color="${game.sun}" stop-opacity="0"/></radialGradient>
    <linearGradient id="beam"><stop stop-color="${game.sun}" stop-opacity="0"/><stop offset="1" stop-color="${game.sun}" stop-opacity=".6"/></linearGradient>
    <linearGradient id="steam" x2="0" y2="1"><stop stop-color="${horizon}" stop-opacity="0"/><stop offset="1" stop-color="${horizon}" stop-opacity=".75"/></linearGradient>
    <linearGradient id="fog" x2="0" y2="1"><stop stop-color="${horizon}" stop-opacity="0"/><stop offset="1" stop-color="${horizon}" stop-opacity=".38"/></linearGradient>
    <linearGradient id="water" x2="0" y2="1"><stop stop-color="${horizon}"/><stop offset=".25" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <filter id="paint" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .5 0"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="${n(h/46)}"/></filter></defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    ${game.stars?dot(150,()=>`<circle cx="${n(next()*w)}" cy="${n(next()*h*.6)}" r="${n(.5+next()*1.7)}" fill="#fff" opacity="${n(.2+next()*.7)}"/>`):""}
    ${game.planet?`<circle cx="${x+size*60}" cy="${ground+h*.62}" r="${h*(tall?.62:.95)}" fill="${far}"/><circle cx="${x+size*60}" cy="${ground+h*.64}" r="${h*(tall?.62:.95)}" fill="${mid}"/><circle cx="${sunX}" cy="${sunY}" r="${h*.35}" fill="url(#glow)"/>`
    :`<circle cx="${sunX}" cy="${sunY}" r="${sunR*3.4}" fill="url(#glow)"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${game.sun}"/>
    <g filter="url(#soft)" fill="${horizon}" opacity=".34">${dot(9,()=>`<ellipse cx="${n(next()*w)}" cy="${n(h*(.12+next()*.45))}" rx="${n(h*(.12+next()*.3))}" ry="${n(h*(.012+next()*.022))}"/>`)}</g>
    <path d="${ridge(next,w,h,back,h*.3,200)}" fill="${far}" opacity=".75"/><rect y="${ground-h*.3}" width="${w}" height="${h*.3}" fill="url(#fog)"/>
    <path d="${ridge(next,w,h,back+h*.02,h*.17,260)}" fill="${far}"/><rect y="${ground-h*.2}" width="${w}" height="${h*.22}" fill="url(#fog)"/>`}
    ${game.water?`<rect y="${ground}" width="${w}" height="${h-ground}" fill="url(#water)"/>${dot(46,()=>{const y=ground+next()*(h-ground),r=(.3+(y-ground)/(h-ground))*h*.09;return `<rect x="${n(sunX+(next()-.5)*w*.34-r/2)}" y="${n(y)}" width="${n(r)}" height="2.500" rx="1" fill="${game.sun}" opacity="${n(.2+next()*.5)}"/>`})}`:""}
    ${game.kites?dot(7,(_,i)=>{const kx=x-w*.3+i*w*.085,ky=h*((tall?.32:.12)+next()*.26),k=h*.03;return `<path fill="${i%2?"#ffd98a":"#ff6a4d"}" d="M${n(kx)} ${n(ky-k)}l${n(k*.7)} ${n(k)}l${n(-k*.7)} ${n(k*1.5)}l${n(-k*.7)} ${n(-k*1.5)}z"/><path fill="none" stroke="#ffd98a" opacity=".6" stroke-width="1.500" d="M${n(kx)} ${n(ky+k*1.5)}q${n(k)} ${n(k*1.5)} 0 ${n(k*3)}t0 ${n(k*3)}"/>`}):""}
    <g transform="translate(${n(x)} ${n(ground)}) scale(${n(size*100)/100})">${motifs[game.motif](colors)}</g>
    ${game.water||game.planet?"":`<path d="${ridge(next,w,h,ground+h*.09,h*.08,200)}" fill="${dark}"/>`}
    ${game.birds?dot(9,()=>{const bx=x-w*.22+next()*w*.3,by=h*(.14+next()*.25),b=h*.014;return `<path fill="none" stroke="${dark}" stroke-width="2.500" d="M${n(bx-b)} ${n(by-b*.6)}q${n(b*.6)} 0 ${n(b)} ${n(b*.6)}q${n(b*.4)} ${n(-b*.6)} ${n(b)} ${n(-b*.6)}"/>`}):""}
    ${game.snow?dot(170,()=>`<circle cx="${n(next()*w)}" cy="${n(next()*h)}" r="${n(1+next()*2.6)}" fill="#fff" opacity="${n(.25+next()*.6)}"/>`):""}
    ${game.rain?dot(170,()=>{const rx=next()*w,ry=next()*h,r=14+next()*26;return `<path stroke="#dff2f6" stroke-width="1.500" opacity="${n(.15+next()*.35)}" d="M${n(rx)} ${n(ry)}l${n(-r*.25)} ${n(r)}"/>`}):""}
    <rect width="${w}" height="${h}" filter="url(#paint)" opacity=".16" style="mix-blend-mode:overlay"/>`;
}
const words=game=>{
  const parts=game.name.toUpperCase().split(" "), lines=[];
  // "The" and "&" stay with the next word.
  for(let i=0;i<parts.length;i++)lines.push(["THE","&"].includes(parts[i])?parts[i]+" "+parts[++i]:parts[i]);
  return lines;
};
function title(game,x,y,width,anchor){
  const lines=words(game), longest=Math.max(...lines.map(line=>line.length));
  const size=Math.min(width/longest/(game.font==="JetBrains Mono"?.62:game.font==="DejaVu Serif"?.92:.76),width*.19);
  return `<g font-family="${game.font}" font-weight="800" font-size="${n(size)}" text-anchor="${anchor}" fill="#fff" stroke="${game.land[2]}" stroke-opacity=".55" stroke-width="${n(size*.09)}" paint-order="stroke" stroke-linejoin="round" letter-spacing="${n(size*.02)}">`+
    lines.map((line,i)=>`<text x="${x}" y="${n(y+size*(.8+i*.98))}">${line.replace("&","&amp;")}</text>`).join("")+"</g>";
}
module.exports={games,
  // The same sizes as Steam's pictures.
  library_hero:game=>({width:1920,height:620,svg:scene(game,1920,620)+"</svg>"}),
  header:game=>({width:920,height:430,svg:scene(game,920,430)+"</svg>"}),
  library_600x900:game=>({width:600,height:900,svg:scene(game,600,900)+title(game,300,60,520,"middle")+"</svg>"}),
  logo:game=>({width:640,height:260,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="260">${title(game,8,20,620,"start")}</svg>`}),
};
