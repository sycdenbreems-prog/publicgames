/* ====== VUL HIER JE SUPABASE GEGEVENS IN ====== */
const SUPABASE_URL = 'https://rosywmsurkfccosyftsp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xr-ZYy0j6epvj_OIUQc57Q_3ps2bBFM';
/* ============================================== */

const EMOJIS=['😀','😂','😍','😎','😭','😡','👍','👎','👏','🔥','💯','🎉','😱','🤔','🙌','💪','🏆','🥳','😴','🤯','💖','👀','🙏','😅'];
const GE={tik:'💪',react:'👀',calc:'🤔',race:'🏆'};   // gereserveerde emoji's: de host kiest hiermee het spel (geen SQL-wijziging nodig)
const CHAT=EMOJIS.filter(e=>!Object.values(GE).includes(e));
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
    const since=encodeURIComponent(new Date(Date.now()-3600e3).toISOString());
    const [top,ls]=await Promise.all([
      q('players','select=nickname,total_score,best_score&order=total_score.desc&limit=3'),
      q('lobbies','select=id,code,name,max_players&status=eq.waiting&created_at=gt.'+since+'&order=created_at.desc&limit=20')
    ]);
    $('top3').innerHTML=top.length?top.map((p,i)=>`<div class="pod"><div class="rk">${i+1}</div><div class="nm">${esc(p.nickname)}</div><div class="sc">${p.total_score}</div><small class="sub">beste: ${p.best_score}</small></div>`).join(''):'<div class="card" style="grid-column:1/-1">Nog geen scores. Wees de eerste!</div>';
    const counts={};
    if(ls.length){const lp=await q('lobby_players','select=lobby_id&lobby_id=in.('+ls.map(x=>x.id).join(',')+')');lp.forEach(r=>counts[r.lobby_id]=(counts[r.lobby_id]||0)+1)}
    $('lobbies').innerHTML=ls.length?ls.map(x=>`<div class="item"><div><b>${esc(x.name)}</b><br><small>${counts[x.id]||0}/${x.max_players} spelers · ${esc(x.code)}</small></div><button data-c="${esc(x.code)}">Join</button></div>`).join(''):'<p class="sub">Geen open lobbies. Maak er zelf een!</p>';
    $('lobbies').querySelectorAll('button').forEach(b=>b.onclick=()=>joinCode(b.dataset.c));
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
    const [l,p,m,c]=await Promise.all([
      q('lobbies','select=*&id=eq.'+id),
      q('lobby_players','select=*&lobby_id=eq.'+id+'&order=joined_at.asc'),
      q('messages','select=*&lobby_id=eq.'+id+'&id=gt.'+lastMsgId+'&order=id.asc&limit=50'),
      q('messages','select=emoji,player_id,created_at&lobby_id=eq.'+id+'&emoji=in.('+Object.values(GE).map(x=>encodeURIComponent(x)).join(',')+')&order=id.desc&limit=30')
    ]);
    m.forEach(addMsg);
    if(!l[0]||!p.some(x=>x.player_id===uid)){toast('Lobby gesloten.');polling=false;goHome();return}
    lobby=l[0];players=p;ctrl=c.filter(x=>x.player_id===l[0].host_id);
    sel=(ctrl[0]&&Object.keys(GE).find(k=>GE[k]===ctrl[0].emoji))||'tik';
    render();syncGame();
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
  $('pick').classList.toggle('hidden',lobby.status==='playing');renderPick(host);
}
$('startBtn').onclick=()=>rpc('start_game',{p_lobby:lobby.id}).then(()=>pollLobby(lobby.id)).catch(()=>{});
$('rematchBtn').onclick=()=>rpc('rematch',{p_lobby:lobby.id}).then(()=>pollLobby(lobby.id)).catch(()=>{});
$('leaveBtn').onclick=async()=>{try{await rpc('leave_lobby')}catch(e){}try{await loadMe()}catch(e){}goHome()};
// bij sluiten van het tabblad netjes de lobby verlaten
addEventListener('pagehide',()=>{
  if(lobby&&sess)try{fetch(SUPABASE_URL+'/rest/v1/rpc/leave_lobby',{method:'POST',keepalive:true,headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+sess.access_token,'Content-Type':'application/json'},body:'{}'})}catch(e){}
});

/* ---------- spellen (elke score = geheel getal 0–240, hoger is beter; past bij submit_taps) ---------- */
const GAMES={tik:['Tik-race','Tik zo vaak mogelijk.'],react:['Reactie','Tik de cirkels snel aan.'],calc:['Rekenrace','Los zoveel mogelijk sommen op.'],race:['Baan-race','Ontwijk de blokken, tik links of rechts.']};
let gid='tik';
function rng(str){let h=2166136261;for(const ch of str){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return()=>{h|=0;h=h+0x6D2B79F5|0;let t=Math.imul(h^h>>>15,1|h);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function renderPick(host){
  const sg=lobby.id+sel+host+lobby.status;if(sg===pickSig)return;pickSig=sg;
  const pk=$('pick'),can=host&&lobby.status!=='playing';
  pk.innerHTML=Object.keys(GAMES).map(k=>`<button type="button" class="gp${k===sel?' on':''}" data-k="${k}" ${can?'':'disabled'}><b>${GAMES[k][0]}</b><small>${GAMES[k][1]}</small></button>`).join('');
  pk.querySelectorAll('button').forEach(b=>b.onclick=()=>{if(b.dataset.k!==sel)rpc('send_emoji',{p_lobby:lobby.id,p_emoji:GE[b.dataset.k]}).then(()=>pollLobby(lobby.id)).catch(()=>{})});
}
const setScore=n=>{$('gTaps').textContent=n};
function stopGame(){if(G)G.stop();G=null;gStarted=false;$('stage').innerHTML=''}
// het spel ligt vast op het moment van starten: laatste keuze van de host vóór start_game
function pickAt(){const t=new Date(lobby.starts_at).getTime()-4000,h=ctrl.find(x=>new Date(x.created_at).getTime()<=t);return(h&&Object.keys(GE).find(k=>GE[k]===h.emoji))||'tik'}
function syncGame(){
  if(lobby.status==='playing'&&gameKey!==lobby.starts_at){
    gameKey=lobby.starts_at;submitted=false;finishCalled=false;stopGame();gid=pickAt();
    $('gName').textContent=GAMES[gid][0];setScore(0);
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
  if(now<s){
    if(!st.querySelector('.cd'))st.innerHTML='<div class="cd"></div>';
    st.firstChild.textContent=Math.ceil((s-now)/1000);$('gTime').textContent='Maak je klaar';
  }else if(now<e){
    if(!gStarted){gStarted=true;st.innerHTML='';G=MK[gid](st,rng(lobby.starts_at+gid),setScore)}
    $('gTime').textContent=Math.ceil((e-now)/1000)+' s';
  }else{
    $('gTime').textContent='Einde';
    if(!submitted){
      submitted=true;const sc=Math.max(0,Math.min(240,Math.floor(G?G.score():0)));
      stopGame();st.innerHTML='<div class="end">Score: '+sc+'<br>Insturen…</div>';
      rpc('submit_taps',{p_lobby:lobby.id,p_taps:sc}).then(()=>pollLobby(lobby.id)).catch(()=>{});
    }
    if(now>e+12500&&!finishCalled&&lobby.status==='playing'){finishCalled=true;rpc('finish_lobby',{p_lobby:lobby.id}).catch(()=>{})}
  }
}
const MK={
tik(st,r,set){let n=0;st.innerHTML='<button class="tap" type="button">TIK</button>';
  st.firstChild.onpointerdown=e=>{e.preventDefault();set(++n)};return{score:()=>n,stop(){}}},
react(st,r,set){let pts=0,t=[],alive=true;st.innerHTML='<div class="field"></div>';const f=st.firstChild;
  const T=(fn,ms)=>t.push(setTimeout(fn,ms));
  function next(){if(!alive)return;T(()=>{
    const d=document.createElement('button');d.type='button';d.className='dot';d.style.left=(6+r()*76)+'%';d.style.top=(6+r()*68)+'%';f.appendChild(d);
    const t0=performance.now();let done=false;const fin=()=>{done=true;d.remove();next()};
    d.onpointerdown=e=>{e.stopPropagation();e.preventDefault();if(done)return;pts+=Math.max(2,12-Math.round((performance.now()-t0)/50));set(pts);fin()};
    T(()=>{if(!done)fin()},1300)},400+r()*900)}
  f.onpointerdown=()=>{pts=Math.max(0,pts-3);set(pts)};
  next();return{score:()=>pts,stop(){alive=false;t.forEach(clearTimeout)}}},
calc(st,r,set){let idx=0,sc=0,buf='',ans=0;
  st.innerHTML='<div class="q"></div><div class="ans"></div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'⌫',0,'↵'].map(k=>`<button type="button" data-k="${k}">${k}</button>`).join('')+'</div>';
  const Q=st.children[0],A=st.children[1],ri=(a,b)=>a+Math.floor(r()*(b-a+1));
  function gen(){let a,b,o;const L=Math.min(2,Math.floor(idx/5));
    if(L<2){const m=L?ri(10,89):ri(2,19);a=m;b=L?ri(10,89):ri(2,19);o=r()<.5?'+':'−';if(o==='−'&&b>a)[a,b]=[b,a]}
    else{a=ri(2,12);b=ri(2,11);o='×'}
    ans=o==='+'?a+b:o==='−'?a-b:a*b;Q.textContent=a+' '+o+' '+b;buf='';A.textContent='';idx++}
  function chk(){if(!buf)return;if(+buf===ans)sc+=5;else{sc=Math.max(0,sc-2);st.classList.add('shake');setTimeout(()=>st.classList.remove('shake'),250)}set(sc);gen()}
  function key(k){if(k==='⌫')buf=buf.slice(0,-1);else if(k==='↵'){chk();return}else if(buf.length<4)buf+=k;A.textContent=buf;if(buf.length>=String(ans).length)chk()}
  st.querySelectorAll('.pad button').forEach(b=>b.onpointerdown=e=>{e.preventDefault();key(b.dataset.k)});
  const kd=e=>{if(/^\d$/.test(e.key))key(e.key);else if(e.key==='Backspace')key('⌫');else if(e.key==='Enter')key('↵')};
  addEventListener('keydown',kd);gen();return{score:()=>sc,stop(){removeEventListener('keydown',kd)}}},
race(st,r,set){st.innerHTML='<canvas width="300" height="380"></canvas>';const c=st.firstChild,x=c.getContext('2d');
  const rows=[];for(let k=0;k<80;k++){const q=r(),f=Math.floor(r()*3);rows.push({d:700+k*150,b:q<.2?[]:q<.65?[f]:[0,1,2].filter(i=>i!==f),h:0})}
  let lane=1,dist=0,last=performance.now(),t0=last,stun=0,raf=0,alive=true;
  const go=d=>{lane=Math.max(0,Math.min(2,lane+d))};
  c.onpointerdown=e=>{e.preventDefault();const b=c.getBoundingClientRect();go(e.clientX<b.left+b.width/2?-1:1)};
  const kd=e=>{if(e.key==='ArrowLeft'||e.key==='a')go(-1);if(e.key==='ArrowRight'||e.key==='d')go(1)};addEventListener('keydown',kd);
  function loop(n){if(!alive)return;const dt=Math.min(.05,(n-last)/1e3);last=n;
    dist+=(200+8*(n-t0)/1e3)*(n<stun?.3:1)*dt;
    for(const w of rows)if(!w.h&&w.b.includes(lane)&&Math.abs(w.d-dist)<40){w.h=1;stun=n+700}
    set(Math.floor(dist/32));
    x.fillStyle='#0b0f1a';x.fillRect(0,0,300,380);x.fillStyle='#111827';x.fillRect(10,0,280,380);
    x.strokeStyle='#26324f';x.lineWidth=2;x.setLineDash([16,16]);x.lineDashOffset=(-dist*.7)%32;
    [105,200].forEach(px=>{x.beginPath();x.moveTo(px,0);x.lineTo(px,380);x.stroke()});x.setLineDash([]);
    for(const w of rows){const y=310-(w.d-dist)*.7;if(y<-30||y>400)continue;x.fillStyle=w.h?'#3b4468':'#f43f5e';w.b.forEach(i=>{x.beginPath();x.roundRect(24+i*95,y-14,68,28,6);x.fill()})}
    x.fillStyle=n<stun?'#94a3b8':'#34d399';x.beginPath();x.roundRect(40+lane*95,296,36,52,8);x.fill();
    raf=requestAnimationFrame(loop)}
  raf=requestAnimationFrame(loop);
  return{score:()=>Math.floor(dist/32),stop(){alive=false;cancelAnimationFrame(raf);removeEventListener('keydown',kd)}}}
};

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
