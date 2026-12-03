/* ====== VUL HIER JE SUPABASE GEGEVENS IN ====== */
const SUPABASE_URL = 'https://rosywmsurkfccosyftsp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xr-ZYy0j6epvj_OIUQc57Q_3ps2bBFM';
/* ============================================== */

const EMOJIS=['😀','😂','😍','😎','😭','😡','👍','👎','👏','🔥','💯','🎉','😱','🤔','🙌','💪','🏆','🥳','😴','🤯','💖','👀','🙏','😅'];
const CHAT=EMOJIS;
const ERR={not_logged_in:'Niet ingelogd.',nick_invalid:'Nickname: 3–16 tekens, alleen letters, cijfers en _.',nick_blocked:'Die nickname is niet toegestaan.',nick_already_set:'Je hebt al een nickname.',nick_taken:'Die nickname is al bezet.',no_nick:'Kies eerst een nickname.',name_invalid:'Lobbynaam: 3–24 tekens, geen rare tekens of scheldwoorden.',rate_limit:'Rustig aan, probeer het zo opnieuw.',lobby_not_found:'Lobby niet gevonden.',lobby_started:'Dat spel is al begonnen.',lobby_full:'Die lobby is vol.',cannot_start:'Starten kan nu niet (host + 2 spelers nodig).',too_fast:'Niet zo snel!',not_member:'Je zit niet in deze lobby.',emoji_invalid:'Die emoji mag niet.',cheat:'Score ongeldig.',too_early:'Te vroeg ingestuurd.',too_late:'Te laat ingestuurd.',already_submitted:'Score al ingestuurd.',not_playing:'Er loopt geen spel.'};

const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function show(id){['s-load','s-nick','s-home','s-lobby'].forEach(x=>$(x).classList.toggle('hidden',x!==id))}
let toastT;function toast(m){const t=$('toast');t.textContent=m;t.classList.remove('hidden');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.add('hidden'),3000)}

/* ---------- mini-client voor Supabase (geen externe library) ---------- */
let sess=null;
try{sess=JSON.parse(localStorage.getItem('tik_sess')||'null')}catch(e){}
function saveSess(j){
  sess={access_token:j.access_token,refresh_token:j.refresh_token,exp:Date.now()+Math.max(60,(j.expires_in||3600)-60)*1000,uid:j.user.id};
  try{localStorage.setItem('tik_sess',JSON.stringify(sess))}catch(e){}
}
async function authCall(path,body){
  const r=await fetch(SUPABASE_URL+'/auth/v1/'+path,{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json();if(!r.ok)throw j;return j;
}
async function ensureSession(){
  if(sess&&Date.now()<sess.exp)return;
  if(sess){try{saveSess(await authCall('token?grant_type=refresh_token',{refresh_token:sess.refresh_token}));return}catch(e){}}
  saveSess(await authCall('signup',{}));          // anonieme sessie, geen gegevens nodig
}
async function api(path,opt){
  opt=opt||{};await ensureSession();
  const r=await fetch(SUPABASE_URL+'/rest/v1/'+path,{method:opt.method||'GET',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+sess.access_token,'Content-Type':'application/json'},body:opt.body});
  const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}
  if(r.status===401){sess=null;try{localStorage.removeItem('tik_sess')}catch(e){}throw {message:'auth'}}
  if(!r.ok)throw {message:(j&&j.message)||'http_'+r.status};
  return j;
}
const q=(table,params)=>api(table+'?'+params);
async function rpc(name,args){
  try{return await api('rpc/'+name,{method:'POST',body:JSON.stringify(args||{})})}
  catch(e){toast(ERR[e.message]||'Er ging iets mis, probeer opnieuw.');throw e}
}

/* ---------- staat ---------- */
let me=null,uid=null,offset=0,lobby=null,players=[],homeTimer=null,lobbyPoll=null,gameTimer=null,polling=false;
let gameKey=null,submitted=false,finishCalled=false,lastMsgId=0,lastEmoji=0,sel='tik',G=null,ctrl=[],gStarted=false,meFor=null,pickSig='';

/* ---------- start ---------- */
(async function init(){
  if(SUPABASE_URL.includes('JOUW')){$('s-load').textContent='Vul eerst SUPABASE_URL en SUPABASE_ANON_KEY in app.js in.';return}
  try{
    await ensureSession();uid=sess.uid;
    const t0=Date.now();const st=await rpc('server_time');
    offset=new Date(st).getTime()-(t0+Date.now())/2;
    await loadMe();
    me?goHome():show('s-nick');
  }catch(e){$('s-load').textContent='Verbinden mislukt. Ververs de pagina en controleer je Supabase-gegevens en of anonieme login aan staat.'}
})();
async function loadMe(){const d=await q('players','select=*&id=eq.'+uid);me=d[0]||null}

$('nickBtn').onclick=async()=>{
  const go=()=>api('rpc/set_nickname',{method:'POST',body:JSON.stringify({p_nick:$('nick').value})});
  try{
    try{await go()}catch(e){
      if(ERR[e.message])throw e;
      // onbekende fout: vaak een oude sessie van een verwijderde speler -> opnieuw inloggen en nog één keer proberen
      sess=null;try{localStorage.removeItem('tik_sess')}catch(_){}
      await go();
    }
    uid=sess.uid;await loadMe();goHome();
  }catch(e){toast(ERR[e.message]||'Er ging iets mis, probeer opnieuw.')}
};
$('nick').onkeydown=e=>{if(e.key==='Enter')$('nickBtn').click()};

/* ---------- home ---------- */
function goHome(){
  stopLobby();show('s-home');refreshHome();clearInterval(homeTimer);homeTimer=setInterval(refreshHome,4000);
}
async function refreshHome(){
  try{
    const top=await q('players','select=nickname,total_score,best_score&order=total_score.desc&limit=3');
    $('top3').innerHTML=top.length?top.map((p,i)=>`<div class="pod"><div class="rk">${i+1}</div><div class="nm">${esc(p.nickname)}</div><div class="sc">${p.total_score}</div><small class="sub">beste: ${p.best_score}</small></div>`).join(''):'<div class="card" style="grid-column:1/-1">Nog geen scores. Wees de eerste!</div>';
    $('me').textContent=me?`Jij speelt als ${me.nickname} · totaal ${me.total_score} punten`:'';
  }catch(e){}
}
$('createBtn').onclick=async()=>{try{const id=await rpc('create_lobby',{p_name:$('lname').value});$('lname').value='';openLobby(id)}catch(e){}};
$('joinBtn').onclick=()=>joinCode($('jcode').value);
$('jcode').onkeydown=e=>{if(e.key==='Enter')$('joinBtn').click()};
async function joinCode(c){try{const id=await rpc('join_lobby',{p_code:c});openLobby(id)}catch(e){}}

/* ---------- lobby (ververst elke 1,5 sec, geen websockets) ---------- */
function stopLobby(){clearInterval(lobbyPoll);clearInterval(gameTimer);stopGame();gameKey=null;lobby=null;lastMsgId=0;pickSig=''}
async function openLobby(id){
  clearInterval(homeTimer);stopLobby();show('s-lobby');
  $('chat').innerHTML='';submitted=false;finishCalled=false;
  await pollLobby(id);
  lobbyPoll=setInterval(()=>pollLobby(id),1500);
}
async function pollLobby(id){
  if(polling)return;polling=true;
  try{
    const [l,p,m]=await Promise.all([
      q('lobbies','select=*&id=eq.'+id),
      q('lobby_players','select=*&lobby_id=eq.'+id+'&order=joined_at.asc'),
      q('messages','select=*&lobby_id=eq.'+id+'&id=gt.'+lastMsgId+'&order=id.asc&limit=50')
    ]);
    m.forEach(addMsg);
    if(!l[0]||!p.some(x=>x.player_id===uid)){toast('Lobby gesloten.');polling=false;goHome();return}
    lobby=l[0];players=p;render();syncGame();
  }catch(e){}
  polling=false;
}
function render(){
  $('lTitle').textContent=lobby.name;$('lCode').textContent=lobby.code;
  const fin=lobby.status==='finished';
  const list=[...players];if(fin)list.sort((a,b)=>(b.taps==null?-1:b.taps)-(a.taps==null?-1:a.taps));
  $('players').innerHTML=list.map((p,i)=>`<div class="item ${fin&&i===0?'rank1':''}"><span>${fin&&i===0?'<span class="win">Winnaar</span> ':''}${esc(p.nickname)}${p.player_id===lobby.host_id?' <small>(host)</small>':''}</span><b>${p.taps==null?(lobby.status==='playing'?'…':''):p.taps}</b></div>`).join('');
  const host=lobby.host_id===uid;
  $('startBtn').classList.toggle('hidden',!(host&&lobby.status==='waiting'));
  $('startBtn').disabled=players.length<2;
  $('rematchBtn').classList.toggle('hidden',!(host&&fin));
  $('gameBox').classList.toggle('hidden',lobby.status==='waiting');
}
$('startBtn').onclick=async()=>{
  try{await api('rpc/set_duration',{method:'POST',body:JSON.stringify({p_lobby:lobby.id,p_secs:120})})}catch(e){}   // optioneel (tank-extra.sql): zonder deze functie duurt het spel 20 s
  rpc('start_game',{p_lobby:lobby.id}).then(()=>pollLobby(lobby.id)).catch(()=>{});
};
$('rematchBtn').onclick=()=>rpc('rematch',{p_lobby:lobby.id}).then(()=>pollLobby(lobby.id)).catch(()=>{});
$('leaveBtn').onclick=async()=>{try{await rpc('leave_lobby')}catch(e){}try{await loadMe()}catch(e){}goHome()};
// bij sluiten van het tabblad netjes de lobby verlaten
addEventListener('pagehide',()=>{
  if(lobby&&sess)try{fetch(SUPABASE_URL+'/rest/v1/rpc/leave_lobby',{method:'POST',keepalive:true,headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+sess.access_token,'Content-Type':'application/json'},body:'{}'})}catch(e){}
});

/* ---------- Tank-maze: één groot spel, live via de Supabase Realtime-websocket ---------- */
function rng(str){let h=2166136261;for(const ch of str){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return()=>{h|=0;h=h+0x6D2B79F5|0;let t=Math.imul(h^h>>>15,1|h);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const setScore=n=>{$('gTaps').textContent=n};
function stopGame(){if(G)G.stop();G=null;gStarted=false;$('stage').innerHTML=''}
function syncGame(){
  if(lobby.status==='playing'&&gameKey!==lobby.starts_at){
    gameKey=lobby.starts_at;submitted=false;finishCalled=false;stopGame();setScore(0);
    clearInterval(gameTimer);gameTimer=setInterval(tick,100);tick();
  }
  if(lobby.status==='waiting'){gameKey=null;clearInterval(gameTimer);stopGame()}
  if(lobby.status==='finished'){
    clearInterval(gameTimer);stopGame();$('gTime').textContent='Einde';
    $('stage').innerHTML='<div class="end">Ronde afgelopen.<br>Bekijk de uitslag hieronder.</div>';
    if(meFor!==lobby.starts_at){meFor=lobby.starts_at;loadMe().catch(()=>{})}
  }
}
function tick(){
  if(!lobby||!lobby.starts_at)return;
  const now=Date.now()+offset,s=new Date(lobby.starts_at).getTime(),e=new Date(lobby.ends_at).getTime(),st=$('stage');
  const ended=now>=e||(G&&G.over&&now>=e-1500);   // submit_taps mag pas vanaf 2 s vóór het einde
  if(!submitted){
    if(!ended){
      if(!gStarted){gStarted=true;st.innerHTML='';G=tank(st,lobby.id,lobby.starts_at,s,setScore)}
      $('gTime').textContent=now<s?'Maak je klaar':G&&G.over?'Spel voorbij':Math.max(0,Math.ceil((e-now)/1000))+' s';
    }else{
      submitted=true;const sc=Math.max(0,Math.min(240,Math.floor(G?G.score():0)));
      stopGame();st.innerHTML='<div class="end">Kills: '+sc+'<br>Insturen…</div>';$('gTime').textContent='Einde';
      rpc('submit_taps',{p_lobby:lobby.id,p_taps:sc}).then(()=>pollLobby(lobby.id)).catch(()=>{});
    }
  }
  if(now>e+12500&&!finishCalled&&lobby.status==='playing'){finishCalled=true;rpc('finish_lobby',{p_lobby:lobby.id}).catch(()=>{})}
}
function rt(topic,onmsg){
  const ws=new WebSocket(SUPABASE_URL.replace('https','wss')+'/realtime/v1/websocket?apikey='+SUPABASE_ANON_KEY+'&vsn=1.0.0'),T='realtime:'+topic;let ref=0,hb;
  const send=(t,ev,p)=>{if(ws.readyState===1)ws.send(JSON.stringify({topic:t,event:ev,payload:p,ref:String(++ref)}))};
  ws.onopen=()=>{send(T,'phx_join',{config:{broadcast:{self:false,ack:false},presence:{key:''},private:false},access_token:sess.access_token});hb=setInterval(()=>send('phoenix','heartbeat',{}),20000)};
  ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.event==='broadcast')onmsg(m.payload.payload)}catch(_){}};
  return{send:p=>send(T,'broadcast',{type:'broadcast',event:'g',payload:p}),close(){clearInterval(hb);try{ws.close()}catch(_){}}};
}
const COL=['#34d399','#f43f5e','#60a5fa','#fbbf24','#a78bfa','#fb923c','#22d3ee','#f472b6','#a3e635','#e879f9','#94a3b8','#facc15'];
const SP=[[0,0],[12,8],[12,0],[0,8],[6,4],[0,4],[12,4],[6,0],[6,8],[3,2],[9,6],[3,6]];
function tank(st,lid,seed,start,set){
  const CW=13,CH=9,GW=27,GH=19,T=15,W=GW*T,H=GH*T,R=rng(seed+'maze');
  const sol=Array.from({length:GH},()=>Array(GW).fill(1)),seen=new Set(['0,0']),stk=[[0,0]];sol[1][1]=0;
  while(stk.length){const[cx,cy]=stk[stk.length-1];
    const nb=[[1,0],[-1,0],[0,1],[0,-1]].map(d=>[cx+d[0],cy+d[1],d[0],d[1]]).filter(n=>n[0]>=0&&n[1]>=0&&n[0]<CW&&n[1]<CH&&!seen.has(n[0]+','+n[1]));
    if(!nb.length){stk.pop();continue}
    const[nx,ny,dx,dy]=nb[Math.floor(R()*nb.length)];seen.add(nx+','+ny);
    sol[2*cy+1+dy][2*cx+1+dx]=0;sol[2*ny+1][2*nx+1]=0;stk.push([nx,ny])}
  for(let i=0;i<45;i++){const x=1+Math.floor(R()*(GW-2)),y=1+Math.floor(R()*(GH-2));if(x%2!==y%2)sol[y][x]=0}   // extra doorgangen
  const free=(x,y)=>[[-5,-5],[5,-5],[-5,5],[5,5]].every(o=>!sol[Math.floor((y+o[1])/T)][Math.floor((x+o[0])/T)]);
  const roster=players.map((p,i)=>{const x=(2*SP[i%12][0]+1)*T+T/2,y=(2*SP[i%12][1]+1)*T+T/2,a=Math.atan2(H/2-y,W/2-x);return{id:p.player_id,n:p.nickname,k:0,al:true,x,y,tx:x,ty:y,a,ta:a,col:COL[i%12]}});
  const me=roster.find(r=>r.id===uid)||{k:0,al:false},K={l:0,r:0,u:0,d:0,f:0},bul=[];
  let over=false,win='',lastF=0,lastS=0,lastB=0,run=true,raf=0,prev=performance.now();
  st.innerHTML='<canvas width="'+W+'" height="'+H+'"></canvas><div class="tb"></div><div class="ctl"><button type="button" data-k="l">◀</button><button type="button" data-k="u">▲</button><button type="button" data-k="d">▼</button><button type="button" data-k="r">▶</button><button type="button" data-k="f">VUUR</button></div>';
  const x=st.firstChild.getContext('2d'),tb=st.children[1];
  function kill(v,by){const r=roster.find(q=>q.id===v);if(!r||!r.al)return;r.al=false;
    const b=roster.find(q=>q.id===by);if(b){b.k++;if(b.id===uid)set(b.k)}
    const al=roster.filter(q=>q.al);if(roster.length>1&&al.length<=1&&!over){over=true;win=al[0]?al[0].n:'niemand'}}
  const shoot=(o,px,py,a)=>bul.push({x:px,y:py,vx:Math.cos(a)*170,vy:Math.sin(a)*170,o,l:2.5});
  const net=rt('tank-'+lid,m=>{
    if(m.t==='s'){const r=roster.find(q=>q.id===m.i);if(r&&r!==me&&r.al){r.tx=m.x;r.ty=m.y;r.ta=m.a}}
    else if(m.t==='f')shoot(m.i,m.x,m.y,m.a);
    else if(m.t==='d')kill(m.v,m.by)});
  const die=by=>{net.send({t:'d',v:uid,by});kill(uid,by)};
  function loop(){
    if(!run)return;const t=performance.now(),dt=Math.min(.05,(t-prev)/1e3);prev=t;const now=Date.now()+offset,go=now>=start;
    if(go&&!over&&me.al){
      me.a+=(K.r-K.l)*3*dt;const m=(K.u-K.d)*55*dt,nx=me.x+Math.cos(me.a)*m,ny=me.y+Math.sin(me.a)*m;
      if(free(nx,me.y))me.x=nx;if(free(me.x,ny))me.y=ny;
      if(K.f&&now-lastF>500){lastF=now;const px=me.x+Math.cos(me.a)*9,py=me.y+Math.sin(me.a)*9;shoot(uid,px,py,me.a);net.send({t:'f',i:uid,x:px,y:py,a:me.a})}
      if(now-lastS>100){lastS=now;net.send({t:'s',i:uid,x:me.x,y:me.y,a:me.a})}
    }
    for(const r of roster)if(r!==me){r.x+=(r.tx-r.x)*.3;r.y+=(r.ty-r.y)*.3;r.a+=Math.atan2(Math.sin(r.ta-r.a),Math.cos(r.ta-r.a))*.3}
    for(let i=bul.length-1;i>=0;i--){const b=bul[i];b.x+=b.vx*dt;b.y+=b.vy*dt;b.l-=dt;
      if(b.l<=0||sol[Math.floor(b.y/T)][Math.floor(b.x/T)]){bul.splice(i,1);continue}
      if(go&&me.al&&!over&&b.o!==uid&&Math.hypot(b.x-me.x,b.y-me.y)<6){bul.splice(i,1);die(b.o)}}
    x.fillStyle='#0b0f1a';x.fillRect(0,0,W,H);x.fillStyle='#26324f';
    for(let j=0;j<GH;j++)for(let i=0;i<GW;i++)if(sol[j][i])x.fillRect(i*T,j*T,T,T);
    x.fillStyle='#fff';for(const b of bul){x.beginPath();x.arc(b.x,b.y,2,0,7);x.fill()}
    for(const r of roster){if(!r.al)continue;x.save();x.translate(r.x,r.y);x.rotate(r.a);x.fillStyle=r.col;x.fillRect(-6,-5,12,10);x.fillStyle='#fff';x.fillRect(0,-1.5,10,3);x.restore();
      x.fillStyle='#cbd5e1';x.font='8px sans-serif';x.textAlign='center';x.fillText(r.n,r.x,r.y-9);
      if(r===me){x.strokeStyle='#fff';x.beginPath();x.arc(r.x,r.y,9,0,7);x.stroke()}}
    const msg=now<start?Math.ceil((start-now)/1000):over?'Winnaar: '+win:!me.al?'Toeschouwer':'';
    if(msg!==''){x.fillStyle='rgba(11,15,26,.7)';x.fillRect(W/2-90,H/2-20,180,36);x.fillStyle='#fff';x.font='700 20px sans-serif';x.fillText(msg,W/2,H/2+6)}
    if(t-lastB>400){lastB=t;tb.innerHTML=roster.slice().sort((a,b)=>b.k-a.k).map(r=>`<span class="${r.al?'':'dead'}"><i style="background:${r.col}"></i>${esc(r.n)} ${r.k}</span>`).join('')}
    raf=requestAnimationFrame(loop)}
  st.querySelectorAll('.ctl button').forEach(b=>{const k=b.dataset.k,f=v=>e=>{e.preventDefault();K[k]=v};b.onpointerdown=f(1);b.onpointerup=b.onpointerleave=b.onpointercancel=f(0);b.oncontextmenu=e=>e.preventDefault()});
  const KM={ArrowLeft:'l',a:'l',ArrowRight:'r',d:'r',ArrowUp:'u',w:'u',ArrowDown:'d',s:'d',' ':'f'};
  const kd=e=>{const k=KM[e.key];if(k){K[k]=e.type==='keydown'?1:0;e.preventDefault()}};
  addEventListener('keydown',kd);addEventListener('keyup',kd);raf=requestAnimationFrame(loop);
  return{score:()=>me.k,get over(){return over},stop(){run=false;cancelAnimationFrame(raf);removeEventListener('keydown',kd);removeEventListener('keyup',kd);net.close()}};
}

/* ---------- emoji-chat ---------- */
$('pad').innerHTML=CHAT.map(e=>`<button type="button" aria-label="Stuur ${e}">${e}</button>`).join('');
$('pad').querySelectorAll('button').forEach(b=>b.onclick=async()=>{
  if(!lobby||Date.now()-lastEmoji<1100)return;lastEmoji=Date.now();
  try{await rpc('send_emoji',{p_lobby:lobby.id,p_emoji:b.textContent});pollLobby(lobby.id)}catch(e){}
});
function addMsg(m){
  lastMsgId=Math.max(lastMsgId,m.id);
  if(!CHAT.includes(m.emoji))return;           // extra check aan clientkant
  const c=$('chat'),d=document.createElement('div');
  const b=document.createElement('b');b.textContent=m.nickname+': ';
  d.append(b,document.createTextNode(m.emoji));c.appendChild(d);
  while(c.children.length>40)c.removeChild(c.firstChild);c.scrollTop=c.scrollHeight;
}
