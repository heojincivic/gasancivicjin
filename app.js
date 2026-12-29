"use strict";
const SUBJECTS=["건축계획","건축시공","건축구조","건축설비","건축관계법규"];
const MK=["①","②","③","④"];
const DAY=864e5;

// 2027년 정기 기사 일정 (2026-11-27 공고, 고시위크 보도 기준). 접수는 첫날 10:00 ~ 마지막 날 18:00.
const EXAMS=[
  {r:"2027년 1회",apply:"2027-01-18T10:00:00+09:00",applyEnd:"2027-01-21T18:00:00+09:00",exam:"2027-02-12T00:00:00+09:00",examEnd:"2027-03-02T23:59:00+09:00"},
  {r:"2027년 2회",apply:"2027-04-12T10:00:00+09:00",applyEnd:"2027-04-15T18:00:00+09:00",exam:"2027-05-07T00:00:00+09:00",examEnd:"2027-05-26T23:59:00+09:00"},
  {r:"2027년 3회",apply:"2027-07-20T10:00:00+09:00",applyEnd:"2027-07-23T18:00:00+09:00",exam:"2027-08-13T00:00:00+09:00",examEnd:"2027-09-01T23:59:00+09:00"}
];

// 예시 문제 (Claude 작성 연습용, 실제 기출 아님)
const SAMPLE=[
{s:"건축계획",t:"주거 단면형식",q:"공동주택의 단면형식 중 한 주호가 2개 층에 걸쳐 구성되며, 공용복도가 한 층 걸러 설치되는 형식은?",c:["플랫형","메조넷형","트리플렉스형","스킵플로어형"],a:2,e:"메조넷형(복층형)은 한 주호가 2개 층으로 구성되어 복도를 한 층씩 걸러 설치한다. 트리플렉스형은 3개 층으로 구성된다."},
{s:"건축계획",t:"사무소 코어",q:"사무소 건축의 코어 형식 중 2방향 피난에 이상적이며 방재상 가장 유리한 것은?",c:["편심코어형","중심코어형","독립코어형","양단코어형"],a:4,e:"양단코어형은 코어가 건물 양쪽 끝에 있어 2방향 피난이 가능하다."},
{s:"건축계획",t:"학교 운영방식",q:"학교 운영방식 중 교실 수와 학급 수가 일치하며, 초등학교 저학년에 적합한 형식은?",c:["종합교실형","일반교실·특별교실형","교과교실형","플래툰형"],a:1,e:"종합교실형(A형)은 교실 수 = 학급 수이며 초등학교 저학년에 적합하다."},
{s:"건축시공",t:"콘크리트 시험",q:"굳지 않은 콘크리트의 슬럼프 시험으로 주로 판단하는 성질은?",c:["압축강도","워커빌리티(시공연도)","내구성","수밀성"],a:2,e:"슬럼프 시험은 반죽질기를 측정해 워커빌리티를 판단한다."},
{s:"건축시공",t:"철근 피복두께",q:"철근의 피복두께를 확보하는 목적으로 옳지 않은 것은?",c:["내화성 확보","철근의 부식 방지(내구성)","철근과 콘크리트의 부착력 확보","콘크리트 인장강도의 증진"],a:4,e:"피복두께는 내화성, 내구성, 부착력 확보를 위해 둔다."},
{s:"건축구조",t:"단면의 성질",q:"폭 b, 높이 h인 직사각형 단면의 도심축에 대한 단면2차모멘트는?",c:["bh²/6","bh³/12","bh³/3","bh²/12"],a:2,e:"I = bh³/12. bh²/6은 단면계수다."},
{s:"건축설비",t:"급수방식",q:"급수방식 중 오염 가능성이 가장 적고 정전 시에도 급수가 가능한 방식은?",c:["수도직결방식","고가수조방식","압력수조방식","펌프직송방식"],a:1,e:"수도직결방식은 본관 압력으로 직접 급수한다."},
{s:"건축관계법규",t:"고층건축물 정의",q:"건축법령상 '고층건축물'의 정의로 옳은 것은?",c:["층수 20층 이상 또는 높이 80m 이상","층수 30층 이상 또는 높이 120m 이상","층수 50층 이상 또는 높이 200m 이상","층수 30층 이상 또는 높이 100m 이상"],a:2,e:"고층 30층 이상 또는 120m 이상, 초고층 50층 이상 또는 200m 이상."}
];
SAMPLE.forEach((q,i)=>{q.id="S"+(i+1);q.src="예시 문제"});
let FREQ=[], SHARED=[], SSHARED=[], STATS={};

// ================= 서버 / 저장 =================
const CFG=window.APP_CONFIG||{};
const ONLINE=!!(CFG.supabaseUrl&&CFG.supabaseAnonKey&&window.supabase);
const sb=ONLINE?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey):null;
let ME=null; // {id,username,status,is_admin}
let S=emptyState();
function emptyState(){return {sets:[],attempts:[],sattempts:[],wrong:{},guess:{},useSample:false,goal:40}}
const lsKey=()=>"aq_state_v3_"+(ME?.id||"local");
function lsGet(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
const chains={};
function put(key,data){
  lsSet(lsKey(),S);
  if(!sb||!ME) return;
  chains[key]=(chains[key]||Promise.resolve()).then(async()=>{
    const r=data===null
      ?await sb.from("user_data").delete().eq("user_id",ME.id).eq("key",key)
      :await sb.from("user_data").upsert({user_id:ME.id,key,value:data,updated_at:new Date().toISOString()});
    if(r.error) throw r.error;
  }).catch(e=>{console.warn("save",key,e);setInfo("서버 저장 실패. 인터넷 연결을 확인해 주세요.")});
}
const saveSettings=()=>put("settings",{useSample:S.useSample,goal:S.goal});
const saveWrong=()=>put("wrong",{map:S.wrong});
const saveGuess=()=>put("guess",{map:S.guess});
const saveSet=s=>put(s.id,s.kind?{name:s.name,kind:s.kind,qs:s.qs}:{name:s.name,qs:s.qs});
const saveAttempt=a=>put(a.id,a);
function setInfo(t){document.getElementById("saveinfo").textContent=t}
async function loadData(){
  S=lsGet(lsKey(),null)||emptyState();S.sattempts=S.sattempts||[];
  if(!sb) return;
  const {data,error}=await sb.from("user_data").select("key,value");
  if(error){console.warn(error);setInfo("서버에서 기록을 못 불러왔어요. 이 기기에 남은 기록을 보여 줍니다.");return}
  const st=emptyState();
  data.forEach(({key,value:v})=>{if(!v)return;
    if(key==="settings"){st.useSample=!!v.useSample;st.goal=v.goal||40}
    else if(key==="wrong")st.wrong=v.map||{};
    else if(key==="guess")st.guess=v.map||{};
    else if(key.startsWith("set_"))st.sets.push({id:key,name:v.name,kind:v.kind,qs:v.qs||[]});
    else if(key.startsWith("satt_"))st.sattempts.push(v);
    else if(key.startsWith("att_"))st.attempts.push(v)});
  st.attempts.sort((a,b)=>a.t-b.t);st.sattempts.sort((a,b)=>a.t-b.t);
  S=st;lsSet(lsKey(),S);
}

// ================= 로그인 =================
// 아이디는 어떤 글자든 쓸 수 있게, 로그인용 이메일 주소로는 아이디의 해시값을 씀
async function toEmail(id){
  const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(normId(id)));
  const hex=[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,40);
  return "u"+hex+"@"+(CFG.loginDomain||"member.archquiz.app");
}
const normId=id=>id.trim().normalize("NFC").toLowerCase();
function authMsg(e){const m=(e&&e.message)||"";
  if(/Invalid login/i.test(m))return "아이디 또는 비밀번호가 맞지 않아요.";
  if(/already registered|already exists|Database error saving/i.test(m))return "이미 있는 아이디예요. 다른 아이디를 써 주세요.";
  if(/Password should be/i.test(m))return "비밀번호는 6자 이상이어야 해요.";
  if(/rate limit/i.test(m))return "시도가 너무 많아요. 잠시 후 다시 해 주세요.";
  if(/Email not confirmed/i.test(m))return "관리자 설정에서 이메일 확인을 꺼야 해요. 관리자에게 알려 주세요.";
  return "문제가 생겼어요: "+m;}
let authMode="login";
function rLogin(){
  shell(false);
  app.innerHTML=`<section class="panel auth">
    <div class="chips"><button class="chip" id="mLogin" aria-pressed="${authMode==="login"}">로그인</button><button class="chip" id="mJoin" aria-pressed="${authMode==="join"}">회원가입</button></div>
    <form id="af" class="list" novalidate>
      <div class="field"><label for="uid">아이디</label><input id="uid" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="한글·영문·숫자 아무거나"></div>
      <div class="field"><label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="${authMode==="login"?"current-password":"new-password"}" placeholder="6자 이상"></div>
      ${authMode==="join"?`<div class="field"><label for="pw2">비밀번호 확인</label><input id="pw2" type="password" autocomplete="new-password"></div>`:""}
      <div class="err" id="aerr"></div>
      <button class="btn primary" type="submit">${authMode==="login"?"로그인":"가입 신청"}</button>
      ${authMode==="join"?`<p class="muted" style="margin:0;font-size:13px">가입하면 관리자가 승인한 뒤부터 쓸 수 있어요. 비밀번호를 잊으면 관리자에게 말해 주세요.</p>`:""}
    </form></section>`;
  app.querySelector("#mLogin").onclick=()=>{authMode="login";rLogin()};
  app.querySelector("#mJoin").onclick=()=>{authMode="join";rLogin()};
  app.querySelector("#af").onsubmit=async e=>{e.preventDefault();
    const id=normId(app.querySelector("#uid").value),pw=app.querySelector("#pw").value,err=app.querySelector("#aerr");
    const btn=e.target.querySelector("button[type=submit]");
    if(!id){err.textContent="아이디를 입력해 주세요.";return}
    if(id.length>30){err.textContent="아이디는 30자까지 쓸 수 있어요.";return}
    if(pw.length<6){err.textContent="비밀번호는 6자 이상이어야 해요.";return}
    if(authMode==="join"&&pw!==app.querySelector("#pw2").value){err.textContent="비밀번호 확인이 다릅니다.";return}
    btn.disabled=true;err.textContent="";
    const r=authMode==="login"
      ?await sb.auth.signInWithPassword({email:await toEmail(id),password:pw})
      :await sb.auth.signUp({email:await toEmail(id),password:pw,options:{data:{username:id}}});
    btn.disabled=false;
    if(r.error){err.textContent=authMsg(r.error);return}
    if(!r.data.session){err.textContent="가입은 됐지만 바로 로그인되지 않았어요. 관리자 설정에서 이메일 확인을 꺼야 해요.";return}
    await afterLogin();
  };
}
async function afterLogin(){
  const {data:{session}}=await sb.auth.getSession();
  if(!session){ME=null;rLogin();return}
  let prof=null;
  for(let i=0;i<3&&!prof;i++){const r=await sb.from("profiles").select("id,username,status,is_admin").eq("id",session.user.id).maybeSingle();prof=r.data;if(!prof)await new Promise(r=>setTimeout(r,600))}
  if(!prof){app.innerHTML=`<section class="panel auth"><p>계정 정보를 찾지 못했어요. 잠시 후 새로고침해 주세요.</p><button class="btn" id="lo">로그아웃</button></section>`;app.querySelector("#lo").onclick=logout;return}
  ME=prof;
  if(ME.status!=="approved"){rPending();return}
  await loadData();
  loadStats();
  setInfo("내 계정에 저장 · 어느 기기에서나 같은 기록");
  shell(true);go("home");
}
function rPending(){
  shell(false);userBox();
  const rej=ME.status==="rejected";
  app.innerHTML=`<section class="panel auth"><h2>${rej?"가입이 승인되지 않았어요":"승인을 기다리는 중이에요"}</h2>
    <p class="muted" style="margin:0">${rej?"관리자에게 문의해 주세요.":`<b>${esc(ME.username)}</b> 아이디로 가입 신청이 들어갔어요. 관리자가 승인하면 바로 쓸 수 있어요.`}</p>
    <div class="row"><button class="btn primary" id="re">다시 확인</button><button class="btn" id="lo">로그아웃</button></div></section>`;
  app.querySelector("#re").onclick=afterLogin;app.querySelector("#lo").onclick=logout;
}
async function logout(){if(sb)await sb.auth.signOut();ME=null;S=emptyState();quiz=null;authMode="login";rLogin()}
function userBox(){const u=document.getElementById("userbox");
  if(!ME||ME.local){u.hidden=true;return}
  u.hidden=false;u.innerHTML=`<span>${esc(ME.username)}</span>${ME.is_admin?`<span class="tag-admin">관리자</span>`:""}<button class="linkbtn" id="logoutBtn">로그아웃</button>`;
  u.querySelector("#logoutBtn").onclick=logout;}
function shell(on){document.getElementById("tabs").hidden=!on;document.getElementById("adminTab").hidden=!(on&&ME?.is_admin);userBox()}

// ================= 관리자 =================
let adminRows=null,adminFilter="pending";
async function rAdmin(){
  if(!ME?.is_admin){go("home");return}
  if(!adminRows){app.innerHTML=`<section class="panel"><p class="muted">회원 목록을 불러오는 중…</p></section>`;
    const r=await sb.from("profiles").select("id,username,status,is_admin,created_at").order("created_at",{ascending:false});
    if(r.error){app.innerHTML=`<section class="panel"><p class="err">회원 목록을 못 불러왔어요: ${esc(r.error.message)}</p></section>`;return}
    adminRows=r.data;}
  const cnt=s=>adminRows.filter(x=>x.status===s).length;
  const list=adminRows.filter(x=>adminFilter==="all"||x.status===adminFilter);
  const lab={pending:"승인 대기",approved:"승인됨",rejected:"거절됨"};
  app.innerHTML=`<section class="panel"><h2>회원 관리</h2>
    <p class="muted" style="margin:0;font-size:13.5px">가입 신청을 승인해야 문제를 풀 수 있어요. 각 회원의 기록은 본인만 볼 수 있어요.</p>
    <div class="chips" id="af">${["pending","approved","rejected","all"].map(f=>`<button class="chip" data-f="${f}" aria-pressed="${adminFilter===f}">${f==="all"?"전체":lab[f]}<span class="n">${f==="all"?adminRows.length:cnt(f)}</span></button>`).join("")}</div>
    ${list.length?`<div class="tbl-wrap"><table><thead><tr><th>아이디</th><th>신청일</th><th>상태</th><th></th></tr></thead><tbody>
    ${list.map(u=>`<tr><td>${esc(u.username)}${u.is_admin?` <span class="tag-admin">관리자</span>`:""}</td><td class="num">${fmtDate(Date.parse(u.created_at))}</td><td>${lab[u.status]}</td>
      <td class="row" style="gap:6px">${u.is_admin?"":`${u.status!=="approved"?`<button class="btn primary" data-ok="${u.id}">승인</button>`:""}${u.status!=="rejected"?`<button class="btn danger" data-no="${u.id}">${u.status==="approved"?"사용 중지":"거절"}</button>`:""}`}</td></tr>`).join("")}
    </tbody></table></div>`:`<p class="muted">${adminFilter==="pending"?"기다리는 가입 신청이 없어요.":"해당하는 회원이 없어요."}</p>`}
    <div class="row"><button class="btn" id="rf">새로고침</button></div></section>`;
  app.querySelector("#af").onclick=e=>{const c=e.target.closest(".chip");if(c){adminFilter=c.dataset.f;rAdmin()}};
  app.querySelector("#rf").onclick=()=>{adminRows=null;rAdmin()};
  const setStatus=async(id,status)=>{const r=await sb.from("profiles").update({status}).eq("id",id);
    if(r.error){toast("바꾸지 못했어요: "+r.error.message);return}
    adminRows.find(x=>x.id===id).status=status;toast(status==="approved"?"승인했어요":"처리했어요");rAdmin()};
  app.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>setStatus(b.dataset.ok,"approved"));
  app.querySelectorAll("[data-no]").forEach(b=>b.onclick=()=>setStatus(b.dataset.no,"rejected"));
}

// ================= 문제 =================
function sets(){
  const out=[];
  if(FREQ.length) out.push({id:"freq",name:"빈출 개념 250제",qs:FREQ,builtin:true});
  SHARED.forEach(x=>out.push({...x,builtin:true,shared:true}));
  if(S.useSample) out.push({id:"sample",name:"예시 문제",qs:SAMPLE,builtin:true});
  return out.concat(S.sets.filter(s=>s.kind!=="silgi"));
}
function bank(){return sets().flatMap(s=>s.qs)}
function qById(){const m={};SAMPLE.concat(FREQ,SHARED.flatMap(s=>s.qs),S.sets.flatMap(s=>s.qs)).forEach(q=>m[q.id]=q);return m}
const isAns=(q,n)=>q.aa?q.aa.includes(n):n===q.a;
const isOk=(q,ch)=>!!ch&&isAns(q,ch);
const ansLabel=q=>q.aa?(q.aa.length>=4?"전항 정답":q.aa.map(n=>MK[n-1]).join(", ")+" 모두 정답"):MK[q.a-1];
function figHtml(q){const a=q.img?[].concat(q.img):[];return a.length?`<div class="qfig">${a.map(u=>`<img src="${esc(u)}" alt="문제 그림" loading="lazy" referrerpolicy="no-referrer">`).join("")}</div>`:""}
const attemptsOf=id=>S.attempts.filter(a=>a.setId===id);

// ================= 화면 상태 =================
let view="home", msel=new Set(SUBJECTS), mper=20;
let quiz=null;
let study={i:0,picked:0,shown:false,filter:"all",scope:"all",list:null,title:""};
let wsub=SUBJECTS[0], wshowSolved=false, confirmBox=false;
const app=document.getElementById("app");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(t){const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),2200)}
function go(v){view=v;confirmBox=false;render();window.scrollTo(0,0)}
document.getElementById("tabs").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;
  if(b.dataset.v==="study")study={i:0,picked:0,shown:false,filter:"all",scope:"all",list:null,title:""};
  if(b.dataset.v==="admin")adminRows=null;
  go(b.dataset.v)});
function render(){
  document.querySelectorAll("#tabs button").forEach(b=>b.setAttribute("aria-current",String(b.dataset.v===view||((view==="quiz"||view==="result")&&b.dataset.v==="home")||((view==="squiz"||view==="sresult")&&b.dataset.v==="silgi"))));
  ({home:rHome,quiz:rQuiz,result:rResult,study:rStudy,history:rHistory,import:rImport,wrong:rWrong,admin:rAdmin,silgi:rSilgi,squiz:rSQuiz,sresult:rSResult})[view]();
}
const kday=t=>Math.floor((t+9*3600e3)/DAY); // 한국 날짜 번호
const fmtDate=t=>{const d=new Date(t+9*3600e3);return `${d.getUTCMonth()+1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2,"0")}:${String(d.getUTCMinutes()).padStart(2,"0")}`};
const fmtMD=t=>{const d=new Date(t+9*3600e3);return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`};
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
const dlabel=n=>n===0?"D-DAY":n>0?"D-"+n:"D+"+(-n);

// ================= 홈 =================
function ddayHTML(){
  const now=Date.now(); const T=s=>Date.parse(s);
  let nextIdx=EXAMS.findIndex(x=>T(x.examEnd)>now);
  if(nextIdx<0) return `<section class="panel"><h2>시험 일정</h2><p class="muted" style="margin:0">2027년 필기 일정이 모두 끝났어요. 2028년 일정은 공고되면 업데이트할게요.</p></section>`;
  const cards=EXAMS.map((x,i)=>{
    const past=T(x.examEnd)<now, applying=now>=T(x.apply)&&now<=T(x.applyEnd), applied=now>T(x.applyEnd);
    let big,sub;
    if(past){big="끝";sub="필기 종료"}
    else if(applying){big="접수 중";sub=`${fmtMD(T(x.applyEnd))} 18시 마감`}
    else if(!applied){big=dlabel(kday(T(x.apply))-kday(now));sub=`접수 ${fmtMD(T(x.apply))} 오전 10시`}
    else{big=dlabel(kday(T(x.exam))-kday(now));sub=`필기 ${fmtMD(T(x.exam))}부터`}
    return `<div class="dcard ${i===nextIdx?"next":""} ${past?"past":""}"><span class="r">${x.r}</span><span class="d">${big}</span><span class="s">${sub}</span>
      <span class="s">접수 ${fmtMD(T(x.apply))}~${fmtMD(T(x.applyEnd))} · 필기 ${fmtMD(T(x.exam))}~${fmtMD(T(x.examEnd))}</span></div>`}).join("");
  return `<section class="panel"><div class="row" style="justify-content:space-between"><h2>원서접수 D-day</h2><a class="muted" style="font-size:12.5px" href="https://www.q-net.or.kr/crf021.do" target="_blank" rel="noopener">큐넷에서 확인</a></div>
    <div class="dday">${cards}</div>
    <p class="muted" style="margin:0;font-size:12.5px">기사 시험은 사전예약이 없고, 접수 첫날 오전 10시부터 선착순으로 시험장을 고릅니다. 접수를 마치면 필기 시험일까지 D-day로 바뀝니다.</p></section>`;
}
const dueWrong=()=>{const m=qById(),now=Date.now();return Object.entries(S.wrong).filter(([id,w])=>!w.ok&&m[id]&&now-(w.last||0)>=3*DAY).map(([id])=>m[id])};
const HCATS=[["all","전체"],["past","기출·복원"],["mock","모의"],["mine","빈출·내 문제"]];
let hcat="all";
const CATORD={past:0,mock:1,mine:2};
function setCat(s){return /^(md_|hs_)/.test(s.id)?"past":/^cc_/.test(s.id)?"mock":"mine"}
function shortName(s){return s.shared?s.name.replace(/\s*\([^)]*\)\s*$/,""):s.name}
// 랜덤 50: 과목별 10문제. 안 풀어 본 문제 먼저(그중 해설 있는 것부터), 모자라면 예전에 푼 문제로 채움
const DAILY_PER=10;
function dailyPool(){
  const seen=new Set();S.attempts.forEach(a=>a.items.forEach(it=>{if(it.ch)seen.add(it.id)}));
  const rank=q=>(seen.has(q.id)?2:0)+(q.e?0:1);
  return {rank,seen,b:bank()};
}
function pickDaily(){
  const {rank,b}=dailyPool();
  return SUBJECTS.flatMap(s=>shuffle(b.filter(q=>q.s===s)).sort((x,y)=>rank(x)-rank(y)).slice(0,DAILY_PER));
}
function rHome(){
  const b=bank(); const cnt=s=>b.filter(q=>q.s===s).length;
  const ss=sets();
  const mockN=SUBJECTS.filter(s=>msel.has(s)).reduce((a,s)=>a+Math.min(cnt(s),mper),0);
  const today=kday(Date.now());
  const doneToday=S.attempts.filter(a=>kday(a.t)===today).reduce((n,a)=>n+a.items.length,0);
  const due=dueWrong();
  const dp=dailyPool(), dLeft=dp.b.filter(q=>!dp.seen.has(q.id)).length, dNo=attemptsOf("daily").length+1;
  const dN=SUBJECTS.reduce((a,s)=>a+Math.min(cnt(s),DAILY_PER),0);
  app.innerHTML=`<div class="wrap" style="max-width:none">
  ${ddayHTML()}
  <section class="panel">
    <div class="row" style="justify-content:space-between"><h2>오늘 목표</h2>
      <label class="toggle">하루 <select id="goal">${[20,40,60,100].map(v=>`<option value="${v}" ${S.goal==v?"selected":""}>${v}문항</option>`).join("")}</select></label></div>
    <div class="row" style="justify-content:space-between"><span><b style="font-family:var(--mono);font-size:20px">${doneToday}</b> <span class="muted">/ ${S.goal}문항 풀었어요</span></span><span class="muted" style="font-size:13px">${doneToday>=S.goal?"오늘 목표 달성!":`${S.goal-doneToday}문항 남음`}</span></div>
    <div class="goalbar"><i style="width:${Math.min(100,doneToday/S.goal*100)}%"></i></div>
    ${due.length?`<div class="confirm" style="border-color:var(--accent)"><div><b>다시 풀 때가 된 오답 ${due.length}문항</b><br><span class="muted" style="font-size:13.5px">틀린 지 3일이 지났어요. 지금 다시 풀면 오래 기억에 남아요.</span></div><div class="row"><button class="btn primary" id="due">오답 복습 시작</button></div></div>`:""}
  </section>
  ${quiz&&!quiz.submitted?`<section class="panel"><div class="row" style="justify-content:space-between"><span><b>${esc(quiz.setName)}${quiz.no?" · "+quiz.no+"차":""}</b> <span class="muted">풀던 중 ${quiz.ans.filter(Boolean).length}/${quiz.items.length}</span></span><button class="btn primary" id="resume">이어 풀기</button></div></section>`:""}
  <section class="panel">
    <div class="row" style="justify-content:space-between;align-items:baseline"><h2>랜덤 ${dN}문제</h2><span class="muted" style="font-size:13px">안 풀어 본 문제 ${dLeft}개 남음</span></div>
    <p class="muted" style="margin:0;font-size:13.5px">5과목에서 ${DAILY_PER}문제씩 뽑아요. 안 풀어 본 문제 중 해설 있는 것부터 나와요.</p>
    <div class="row"><button class="btn primary" id="dailyLearn" ${dN?"":"disabled"}>해설 보며 풀기</button><button class="btn" id="dailyTest" ${dN?"":"disabled"}>시험처럼 풀기</button></div>
    <p class="muted" style="margin:0;font-size:12.5px">해설 보며 풀기는 답을 고르면 바로 정답과 해설이 나와요. 둘 다 끝까지 풀고 제출하면 기록과 오답노트에 남아요.</p>
  </section>
  <section class="panel">
    <div class="row" style="justify-content:space-between;align-items:baseline"><h2>회차별 풀기</h2><span class="muted" style="font-size:13px">${ss.length}개 회차</span></div>
    <div class="chips" id="hcat">${HCATS.map(([k,l])=>{const n=ss.filter(x=>k==="all"||setCat(x)===k).length;return n?`<button class="chip" data-hc="${k}" aria-pressed="${hcat===k}">${l}<span class="n">${n}</span></button>`:""}).join("")}</div>
    <div class="sgrid">${ss.filter(x=>hcat==="all"||setCat(x)===hcat).sort((x,y)=>CATORD[setCat(x)]-CATORD[setCat(y)]).map(s=>{const at=attemptsOf(s.id),last=at[at.length-1];return `<div class="scard">
      <div class="sname">${esc(shortName(s))}</div>
      <div class="smeta">${s.qs.length}문항${last?` · 최근 <b>${last.g.avg}</b>점 <span class="pill ${last.g.pass?"pass":"fail"}">${last.g.pass?"통과":last.g.fail?"과락":"미달"}</span>`:" · 안 풀었어요"}</div>
      ${at.length?`<div class="att">${at.slice(-3).map(a=>`<button data-att="${esc(a.id)}">${a.no}차 <span class="p">${a.g.avg}</span></button>`).join("")}</div>`:""}
      <button class="btn primary sm" data-start="${esc(s.id)}">${at.length+1}차 풀기</button>
    </div>`}).join("")||`<p class="muted">문제를 불러오는 중이에요.</p>`}</div>
    <p class="muted srcnote">점수를 누르면 그때 낸 답과 해설을 볼 수 있어요. 다시 풀면 1차, 2차로 따로 기록돼요.<br>출처: 모두CBT, 전자문제집 CBT(comcbt), 한솔아카데미 복원문제. 문제는 원문 그대로 싣고 해설은 Claude가 썼어요. 빈출 250제는 Claude가 직접 쓴 문제예요.</p>
  </section>
  <section class="panel">
    <h2>랜덤 모의고사</h2>
    <p class="muted" style="margin:0;font-size:13.5px">들어 있는 모든 문제에서 과목별로 무작위로 뽑아요. 매번 다른 문제가 나와요.</p>
    <div class="chips" id="subs">${SUBJECTS.map(s=>`<button class="chip" data-s="${s}" aria-pressed="${msel.has(s)}">${s}<span class="n">${cnt(s)}</span></button>`).join("")}</div>
    <div class="row"><label class="toggle">과목당 <select id="mper">${[5,10,20].map(v=>`<option value="${v}" ${mper==v?"selected":""}>${v}문항</option>`).join("")}</select></label>
    <button class="btn primary" id="mstart" ${mockN?"":"disabled"}>${mockN}문항 시작</button></div>
  </section>
  ${FREQ.length?`<section class="panel"><h2>빈출 모음집 훑어보기</h2><p class="muted" style="margin:0;font-size:13.5px">모의고사 사이사이 과목별로 정답과 해설을 바로 보며 넘겨 보세요.</p>
    <div class="chips" id="fq">${SUBJECTS.map(s=>`<button class="chip" data-s="${s}">${s}<span class="n">${FREQ.filter(q=>q.s===s).length}</span></button>`).join("")}</div></section>`:""}
  <section class="panel"><h2>채점 기준</h2>
    <p class="muted" style="margin:0">과목별 100점 환산, <b>과목당 40점 미만이면 과락</b>, <b>평균 60점 이상이면 합격</b>으로 표시해요. 일부 과목만 풀면 푼 과목만으로 계산해요.</p></section>
  </div>`;
  app.querySelectorAll("[data-hc]").forEach(b=>b.onclick=()=>{hcat=b.dataset.hc;rHome()});
  const r=app.querySelector("#resume"); if(r) r.onclick=()=>go("quiz");
  app.querySelector("#goal").onchange=e=>{S.goal=+e.target.value;saveSettings();rHome()};
  const du=app.querySelector("#due"); if(du) du.onclick=()=>startQuiz(shuffle(due),"review","오답 복습",attemptsOf("review").length+1);
  [["#dailyLearn",true],["#dailyTest",false]].forEach(([id,learn])=>{app.querySelector(id).onclick=()=>startQuiz(pickDaily(),"daily","랜덤 50문제",dNo,learn)});
  app.querySelectorAll("[data-start]").forEach(b=>b.onclick=()=>{const s=sets().find(x=>x.id===b.dataset.start);
    const items=[...s.qs].sort((x,y)=>SUBJECTS.indexOf(x.s)-SUBJECTS.indexOf(y.s));
    startQuiz(items,s.id,s.name,attemptsOf(s.id).length+1)});
  app.querySelectorAll("[data-att]").forEach(b=>b.onclick=()=>openAttempt(b.dataset.att));
  app.querySelector("#subs").onclick=e=>{const c=e.target.closest(".chip");if(!c)return;const s=c.dataset.s;msel.has(s)?msel.delete(s):msel.add(s);rHome()};
  app.querySelector("#mper").onchange=e=>{mper=+e.target.value;rHome()};
  app.querySelector("#mstart").onclick=()=>{let items=[];SUBJECTS.filter(s=>msel.has(s)).forEach(s=>{items=items.concat(shuffle(b.filter(q=>q.s===s)).slice(0,mper))});
    startQuiz(items,"mock","랜덤 모의고사",attemptsOf("mock").length+1)};
  const fq=app.querySelector("#fq"); if(fq) fq.onclick=e=>{const c=e.target.closest(".chip");if(!c)return;study={i:0,picked:0,shown:false,filter:c.dataset.s,scope:"freq",list:null,title:""};go("study")};
}
function startQuiz(items,setId,setName,no,learn=false){
  if(!items.length){toast("문제가 없어요");return}
  quiz={items,ans:items.map(()=>0),guess:items.map(()=>false),cur:0,submitted:false,setId,setName,no,learn};go("quiz");
}
function openAttempt(id){
  const a=S.attempts.find(x=>x.id===id); if(!a) return;
  const m=qById(); const list=a.items.map(it=>({q:m[it.id],ch:it.ch,g:it.g})).filter(x=>x.q);
  if(!list.length){toast("이 시험의 문제가 삭제되어 볼 수 없어요");return}
  study={i:0,picked:0,shown:true,filter:"quiz",scope:"all",list,title:`${a.setName}${a.no?" "+a.no+"차":""} (${fmtDate(a.t)})`};go("study");
}

// ================= 풀이 =================
function rQuiz(){
  const {items,ans,cur}=quiz, q=items[cur], done=ans.filter(Boolean).length;
  const open=quiz.learn&&!!ans[cur]; // 해설 보며 풀기: 답을 고르면 바로 공개하고 고정
  app.innerHTML=`<div class="wrap" style="max-width:none">
  <section class="panel">
    <div class="qhead"><span><span class="qnum">${cur+1}</span> <span class="muted">/ ${items.length}</span> <span class="subj">${esc(quiz.setName)}${quiz.no?" · "+quiz.no+"차":""}</span></span><span class="subj">${esc(q.s)}</span></div>
    <div class="progress"><i style="width:${done/items.length*100}%"></i></div>
    <div class="qtext">${esc(q.q)}</div>${figHtml(q)}
    <div class="choices">${q.c.map((c,i)=>{const n=i+1,mine=ans[cur]===n,right=isAns(q,n);
      return `<button class="choice ${open&&right?"correct":open&&mine?"wrong":""}" data-i="${n}" aria-pressed="${mine}"><span class="mk">${MK[i]}</span><span>${esc(c)}</span>${open&&(right||mine)?`<span class="tag">${right?(mine?"정답 · 내 답":"정답"):"내 답"}</span>`:""}</button>`}).join("")}</div>
    ${open?`<div class="exp"><b>정답 ${ansLabel(q)}</b>\n${esc(q.e||"해설이 없어요.")}</div>`:""}
    <div class="row"><button class="guessbtn" id="gs" aria-pressed="${quiz.guess[cur]}">${quiz.guess[cur]?"찍었음 표시됨":"헷갈려서 찍었어요"}</button><span class="muted" style="font-size:12.5px">찍어서 맞힌 문제는 따로 모아 드려요</span></div>
    <div class="row" style="justify-content:space-between">
      <button class="btn" id="prev" ${cur?"":"disabled"}>이전</button>
      ${cur<items.length-1?`<button class="btn primary" id="next">다음</button>`:`<button class="btn primary" id="sub1">제출하고 채점</button>`}
    </div>
  </section>
  <section class="panel">
    <div class="row" style="justify-content:space-between"><div class="label">답안지 · ${done}/${items.length} 표기</div><button class="btn" id="sub2">제출하고 채점</button></div>
    ${confirmBox?`<div class="confirm"><div>아직 <b>${items.length-done}문항</b>을 안 풀었어요. 안 푼 문제는 틀린 것으로 채점돼요.</div><div class="row"><button class="btn primary" id="okSub">그래도 제출</button><button class="btn" id="noSub">계속 풀기</button></div></div>`:""}
    <div class="omr">${items.map((_,i)=>`<button data-j="${i}" class="${i===cur?"cur":!ans[i]?"":quiz.learn?(isOk(items[i],ans[i])?"ok":"ng"):"done"}">${quiz.guess[i]?`<span class="g" title="찍음"></span>`:""}${i+1}<span class="a">${ans[i]?MK[ans[i]-1]:""}</span></button>`).join("")}</div>
  </section></div>`;
  app.querySelector(".choices").onclick=e=>{const b=e.target.closest(".choice");if(!b)return;const v=+b.dataset.i;
    if(quiz.learn){if(!open){quiz.ans[cur]=v;render()}return}
    quiz.ans[cur]=quiz.ans[cur]===v?0:v;
    if(quiz.ans[cur]&&cur<items.length-1){render();setTimeout(()=>{if(view==="quiz"&&quiz.cur===cur){quiz.cur++;render()}},180)}else render()};
  app.querySelector("#gs").onclick=()=>{quiz.guess[cur]=!quiz.guess[cur];render()};
  app.querySelector("#prev").onclick=()=>{quiz.cur--;render()};
  const nx=app.querySelector("#next"); if(nx) nx.onclick=()=>{quiz.cur++;render()};
  const trySub=()=>{if(quiz.ans.some(a=>!a)&&!confirmBox){confirmBox=true;render()}else submit()};
  ["#sub1","#sub2"].forEach(id=>{const b=app.querySelector(id);if(b)b.onclick=trySub});
  const ok=app.querySelector("#okSub"); if(ok){ok.onclick=submit;app.querySelector("#noSub").onclick=()=>{confirmBox=false;render()}}
  app.querySelector(".omr").onclick=e=>{const b=e.target.closest("button");if(!b)return;quiz.cur=+b.dataset.j;render()};
}
function grade(items,ans){
  const per={};items.forEach((q,i)=>{const p=per[q.s]||(per[q.s]={n:0,ok:0});p.n++;if(isOk(q,ans[i]))p.ok++});
  const subs=SUBJECTS.filter(s=>per[s]).map(s=>({s,...per[s],score:Math.round(per[s].ok/per[s].n*100)}));
  const avg=subs.length?Math.round(subs.reduce((a,b)=>a+b.score,0)/subs.length*10)/10:0;
  const fail=subs.some(x=>x.score<40); const correct=subs.reduce((a,b)=>a+b.ok,0);
  return {subs,avg,pass:!fail&&avg>=60,fail,correct,total:items.length};
}
async function loadStats(){
  if(!sb)return;
  try{const all={};for(let from=0;from<20000;from+=1000){
      const r=await sb.from("q_stats").select("qid,n,ok").range(from,from+999);
      if(r.error)return; r.data.forEach(x=>all[x.qid]=x); if(r.data.length<1000)break}
    STATS=all;}catch(e){}
}
function rateHtml(q){const x=STATS[q.id];if(!x||!x.n)return "";const p=Math.round(x.ok/x.n*100);
  return `<div class="rate"><span>회원 정답률 <b>${p}%</b></span><span class="muted">${x.n}번 풀이</span><i style="width:${p}%"></i></div>`}
function recordStats(items,ans){
  const list=items.map((q,i)=>({id:q.id,ok:isOk(q,ans[i])})).filter((x,i)=>ans[i]);
  list.forEach(x=>{const s=STATS[x.id]||(STATS[x.id]={qid:x.id,n:0,ok:0});s.n++;if(x.ok)s.ok++});
  if(!sb||!ME||ME.local)return;
  for(let i=0;i<list.length;i+=200)sb.rpc("record_answers",{items:list.slice(i,i+200)}).then(r=>{if(r.error)console.warn("stats",r.error.message)});
}
function submit(){
  quiz.submitted=true;confirmBox=false;
  const g=grade(quiz.items,quiz.ans), t=Date.now();
  const a={id:"att_"+t.toString(36),t,setId:quiz.setId,setName:quiz.setName,no:quiz.no,g,
    items:quiz.items.map((q,i)=>({id:q.id,ch:quiz.ans[i],...(quiz.guess[i]?{g:1}:{})}))};
  S.attempts.push(a);saveAttempt(a);
  let gChanged=false;
  quiz.items.forEach((q,i)=>{const w=S.wrong[q.id], right=isOk(q,quiz.ans[i]);
    if(!right)S.wrong[q.id]={n:(w?.n||0)+1,ok:false,last:t};
    else if(w)w.ok=true;
    if(right&&quiz.guess[i]){S.guess[q.id]={n:(S.guess[q.id]?.n||0)+1,last:t};gChanged=true}
    else if(right&&S.guess[q.id]){delete S.guess[q.id];gChanged=true}});
  saveWrong(); if(gChanged) saveGuess();
  recordStats(quiz.items,quiz.ans);
  go("result");
}

// ================= 결과 =================
function rResult(){
  const g=grade(quiz.items,quiz.ans);
  const prev=attemptsOf(quiz.setId).find(a=>a.no===quiz.no-1);
  const cmp=prev&&!["mock","review","daily"].includes(quiz.setId);
  const d=cmp?Math.round((g.avg-prev.g.avg)*10)/10:null;
  const lucky=quiz.items.filter((q,i)=>quiz.guess[i]&&isOk(q,quiz.ans[i])).length;
  app.innerHTML=`<div class="wrap" style="max-width:none">
  <section class="panel">
    <div class="label">${esc(quiz.setName)}${quiz.no?" · "+quiz.no+"차":""} 채점 결과</div>
    <div class="score"><span class="big">${g.avg}</span><span class="muted">점 평균</span><span class="pill ${g.pass?"pass":"fail"}">${g.pass?"합격선 통과":g.fail?"과락 있음":"평균 60점 미만"}</span></div>
    <div class="muted">${g.total}문항 중 ${g.correct}문항 맞음${d!==null?` · 지난 ${prev.no}차 ${prev.g.avg}점보다 <span class="delta ${d>=0?"up":"down"}">${d>=0?"+":""}${d}점</span>`:""}${lucky?` · 찍어서 맞힌 문제 ${lucky}개`:""}</div>
    <div class="tbl-wrap"><table><thead><tr><th>과목</th><th>맞음</th><th>점수</th><th style="width:35%"></th></tr></thead><tbody>
    ${g.subs.map(x=>`<tr><td>${x.s}</td><td class="num">${x.ok}/${x.n}</td><td class="num" style="color:${x.score<40?"var(--bad)":"inherit"}">${x.score}${x.score<40?" 과락":""}</td><td><div class="bar"><i style="width:${x.score}%;background:${x.score<40?"var(--bad)":x.score>=60?"var(--ok)":"var(--warn)"}"></i></div></td></tr>`).join("")}
    </tbody></table></div>
    <div class="row"><button class="btn primary" id="rv">해설 보며 다시 보기</button><button class="btn" id="rvw">틀린 문제만 해설 보기</button><button class="btn" id="again">처음으로</button></div>
  </section>
  <section class="panel"><div class="label">답안 대조</div>
    <div class="omr">${quiz.items.map((q,i)=>`<button data-j="${i}" class="${isOk(q,quiz.ans[i])?"ok":"ng"}" title="정답 ${ansLabel(q)}">${quiz.guess[i]?`<span class="g"></span>`:""}${i+1}<span class="a">${quiz.ans[i]?MK[quiz.ans[i]-1]:"–"}</span></button>`).join("")}</div>
    <div class="muted" style="font-size:13px">초록은 맞음, 빨강은 틀림, 주황 점은 찍은 문제예요. 번호를 누르면 해설로 가요. 틀린 문제는 오답노트에, 찍어서 맞힌 문제는 오답노트의 "찍어서 맞힘"에 모였어요.</div>
  </section></div>`;
  const title=`${quiz.setName}${quiz.no?" "+quiz.no+"차":""}`;
  const toStudy=(list,i=0)=>{study={i,picked:0,shown:true,filter:"quiz",scope:"all",list,title};go("study")};
  const all=quiz.items.map((q,i)=>({q,ch:quiz.ans[i],g:quiz.guess[i]}));
  app.querySelector("#rv").onclick=()=>toStudy(all);
  app.querySelector("#rvw").onclick=()=>{const w=all.filter(x=>!isOk(x.q,x.ch));if(!w.length){toast("틀린 문제가 없어요");return}toStudy(w)};
  app.querySelector("#again").onclick=()=>{quiz=null;go("home")};
  app.querySelector(".omr").onclick=e=>{const b=e.target.closest("button");if(b)toStudy(all,+b.dataset.j)};
}

// ================= 오답노트 =================
const STOP=["다음","중","옳은","옳지","않은","것은","것","가장","관한","대한","설명","으로","에서","의","는","은","이","가","를","을","로"];
function grams(q){
  const txt=(q.q+" "+q.c.join(" ")).replace(/[^가-힣A-Za-z0-9]+/g," ");
  const words=txt.split(" ").filter(w=>w.length>1&&!STOP.includes(w));
  const g=new Set();words.forEach(w=>{for(let i=0;i<w.length-1;i++)g.add(w.slice(i,i+2))});return g;
}
function sim(a,b){let n=0;a.forEach(x=>{if(b.has(x))n++});return n/(a.size+b.size-n||1)}
function groupQs(qs){
  const p=qs.map((_,i)=>i), f=i=>p[i]===i?i:(p[i]=f(p[i]));
  const gs=qs.map(grams);
  for(let i=0;i<qs.length;i++)for(let j=i+1;j<qs.length;j++){
    const same=qs[i].t&&qs[j].t?qs[i].t===qs[j].t:sim(gs[i],gs[j])>=0.3;
    if(same)p[f(i)]=f(j)}
  const m={};qs.forEach((q,i)=>(m[f(i)]=m[f(i)]||[]).push(q));
  return Object.values(m);
}
function rWrong(){
  const byId=qById();
  const guessMode=wsub==="guess";
  const all=Object.entries(S.wrong).map(([id,w])=>({q:byId[id],w})).filter(x=>x.q);
  const cnt=s=>all.filter(x=>x.q.s===s&&!x.w.ok).length;
  const guessList=Object.entries(S.guess).map(([id,g])=>({q:byId[id],g})).filter(x=>x.q).sort((a,b)=>b.g.last-a.g.last);
  let groups=[];
  if(!guessMode){
    const mine=all.filter(x=>x.q.s===wsub&&(wshowSolved||!x.w.ok));
    groups=groupQs(mine.map(x=>x.q)).map(qs=>{const ws=qs.map(q=>S.wrong[q.id]);
      return {qs,miss:ws.reduce((a,w)=>a+w.n,0),label:qs.find(q=>q.t)?.t||qs[0].q.replace(/\s+/g," ").slice(0,26)+(qs[0].q.length>26?"…":""),last:Math.max(...ws.map(w=>w.last||0))}})
      .sort((a,b)=>b.miss-a.miss||b.last-a.last);
  }
  const openList=guessMode?guessList.map(x=>x.q):groups.flatMap(g=>g.qs).filter(q=>!S.wrong[q.id].ok);
  app.innerHTML=`<section class="panel">
    <h2>오답노트</h2>
    <p class="muted" style="margin:0;font-size:13.5px">틀린 문제를 과목별로 모았어요. 같은 유형을 또 틀리면 <span class="badge">x2</span> <span class="badge">x3</span>처럼 늘어나요. 나중에 맞히면 줄을 그어 둬요.</p>
    <div class="chips" id="ws">${SUBJECTS.map(s=>`<button class="chip" data-s="${s}" aria-pressed="${wsub===s}">${s}<span class="n">${cnt(s)}</span></button>`).join("")}<button class="chip" data-s="guess" aria-pressed="${guessMode}">찍어서 맞힘<span class="n">${guessList.length}</span></button></div>
    <div class="row" style="justify-content:space-between">
      ${guessMode?`<span class="muted" style="font-size:13.5px">맞혔지만 확실하지 않았던 문제예요. 찍지 않고 맞히면 목록에서 빠져요.</span>`:`<label class="toggle"><input type="checkbox" id="solved" ${wshowSolved?"checked":""}> 다시 맞힌 문제도 보기</label>`}
      <button class="btn primary" id="retry" ${openList.length?"":"disabled"}>${openList.length}문항 다시 풀기</button>
    </div>
    ${guessMode
      ?(guessList.length?`<div class="item">${guessList.map(x=>`<button class="qline" data-q="${esc(x.q.id)}"><span class="t">${esc(x.q.q.replace(/\s+/g," "))}</span><span class="muted" style="font-size:12px;white-space:nowrap">${esc(x.q.s)}</span></button>`).join("")}</div>`:`<p class="muted">찍어서 맞힌 문제가 없어요. 풀 때 "헷갈려서 찍었어요"를 누르면 여기에 모여요.</p>`)
      :(groups.length?`<div class="list">${groups.map(g=>`<div class="item">
      <div class="top"><span class="name">${esc(g.label)}</span><span class="badge ${g.miss>=2?"":"soft"}">x${g.miss}</span></div>
      ${g.qs.map(q=>{const w=S.wrong[q.id];return `<button class="qline ${w.ok?"solved":""}" data-q="${esc(q.id)}"><span class="t">${esc(q.q.replace(/\s+/g," "))}</span><span class="muted" style="font-size:12px;white-space:nowrap">${w.n}번 틀림</span></button>`}).join("")}
    </div>`).join("")}</div>`:`<p class="muted">${wsub}에서 틀린 문제가 없어요. 시험을 풀고 제출하면 여기에 모여요.</p>`)}
  </section>`;
  app.querySelector("#ws").onclick=e=>{const c=e.target.closest(".chip");if(!c)return;wsub=c.dataset.s;rWrong()};
  const sv=app.querySelector("#solved"); if(sv) sv.onchange=e=>{wshowSolved=e.target.checked;rWrong()};
  app.querySelector("#retry").onclick=()=>{const id=guessMode?"guess":"wrong_"+wsub;
    startQuiz(openList,id,guessMode?"찍어서 맞힌 문제 다시 풀기":wsub+" 오답 다시 풀기",attemptsOf(id).length+1)};
  const listAll=(guessMode?guessList.map(x=>x.q):groups.flatMap(g=>g.qs)).map(q=>({q,ch:0}));
  app.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{
    study={i:listAll.findIndex(x=>x.q.id===b.dataset.q),picked:0,shown:false,filter:"list",scope:"all",list:listAll,title:guessMode?"찍어서 맞힘":wsub+" 오답노트"};go("study")});
}

// ================= 해설 모드 =================
function studyList(){
  if((study.filter==="quiz"||study.filter==="list")&&study.list) return study.list;
  let b=study.scope==="freq"?FREQ:bank();
  if(study.filter!=="all") b=b.filter(q=>q.s===study.filter);
  return b.map(q=>({q,ch:0}));
}
function rStudy(){
  const list=studyList();
  const fromQuiz=study.filter==="quiz", custom=fromQuiz||study.filter==="list";
  const scopes=custom?"":`<div class="chips" id="scp">${[["all","전체 문제"],["freq","빈출 250제"]].map(([k,l])=>`<button class="chip" data-k="${k}" aria-pressed="${study.scope===k}">${l}</button>`).join("")}</div>`;
  const filters=`<div class="chips" id="flt">${(custom?[study.filter]:[]).concat(["all",...SUBJECTS]).map(f=>`<button class="chip" data-f="${f}" aria-pressed="${study.filter===f}">${f==="all"?"모든 과목":(f==="quiz"||f==="list")?esc(study.title):f}</button>`).join("")}</div>`;
  if(!list.length){app.innerHTML=`<section class="panel"><h2>해설 모드</h2>${scopes}${filters}<p class="muted">이 과목에 문제가 없어요.</p></section>`;bindStudy();return}
  if(study.i>=list.length||study.i<0) study.i=0;
  const {q,ch,g}=list[study.i]; const picked=fromQuiz?ch:study.picked; const shown=study.shown||fromQuiz||!!study.picked;
  const w=S.wrong[q.id];
  app.innerHTML=`<section class="panel">
    <h2>해설 모드</h2>
    <p class="muted" style="margin:0;font-size:13.5px">${fromQuiz?"그때 낸 내 답과 정답, 해설을 함께 봐요.":"보기를 누르면 바로 정답과 해설이 나와요. 시험 기록에는 남지 않아요."}</p>
    ${scopes}${filters}
    <div class="qhead"><span><span class="qnum">${study.i+1}</span> <span class="muted">/ ${list.length}</span></span><span class="row" style="gap:6px">${g?`<span class="badge" style="color:var(--warn);background:var(--bg)">찍음</span>`:""}${w?`<span class="badge">${w.n}번 틀림</span>`:""}<span class="subj">${esc(q.s)}${q.t?" · "+esc(q.t):""}</span></span></div>
    <div class="qtext">${esc(q.q)}</div>${figHtml(q)}
    <div class="choices">${q.c.map((c,i)=>{const n=i+1;let cls="",tag="";
      if(shown&&isAns(q,n)){cls="correct";tag="정답"}
      if(shown&&picked===n&&!isAns(q,n)){cls="wrong";tag=fromQuiz?"내 답":"선택"}
      if(shown&&picked===n&&isAns(q,n)&&fromQuiz)tag="정답 · 내 답";
      return `<button class="choice ${cls}" data-i="${n}"><span class="mk">${MK[i]}</span><span>${esc(c)}</span><span class="tag">${tag}</span></button>`}).join("")}</div>
    ${fromQuiz&&!ch?`<div class="muted" style="font-size:13px">이 문제는 답을 표기하지 않았어요.</div>`:""}
    ${shown?`<div class="exp"><b>정답 ${ansLabel(q)}</b>\n${esc(q.e||"해설이 없어요.")}</div>${rateHtml(q)}`:`<div class="row"><button class="btn" id="show">정답 보기</button></div>`}
    <div class="muted" style="font-size:12.5px">출처: ${esc(q.src||"")}</div>
    <div class="row" style="justify-content:space-between">
      <button class="btn" id="prev" ${study.i?"":"disabled"}>이전</button>
      <button class="btn primary" id="next" ${study.i<list.length-1?"":"disabled"}>다음</button>
    </div>
  </section>`;
  bindStudy();
  if(!fromQuiz) app.querySelector(".choices").onclick=e=>{const b=e.target.closest(".choice");if(!b||study.picked)return;study.picked=+b.dataset.i;study.shown=true;rStudy()};
  const sh=app.querySelector("#show"); if(sh) sh.onclick=()=>{study.shown=true;rStudy()};
  const mv=d=>{study.i+=d;study.picked=0;study.shown=false;rStudy();window.scrollTo(0,0)};
  app.querySelector("#prev").onclick=()=>mv(-1);
  app.querySelector("#next").onclick=()=>mv(1);
}
function bindStudy(){
  app.querySelector("#flt").onclick=e=>{const c=e.target.closest(".chip");if(!c||c.dataset.f===study.filter)return;study.filter=c.dataset.f;study.list=null;study.i=0;study.picked=0;study.shown=false;rStudy()};
  const sc=app.querySelector("#scp"); if(sc) sc.onclick=e=>{const c=e.target.closest(".chip");if(!c)return;study.scope=c.dataset.k;study.i=0;study.picked=0;study.shown=false;rStudy()};
}

// ================= 기록 + 추이 그래프 =================
function lineChart(pts,{h=200,label,mini=false}){ // pts: [{x,y,tip}]
  const W=mini?220:Math.max(320,Math.min(640,(window.innerWidth||640)-72)),H=mini?80:h,L=mini?4:34,R=mini?6:12,T=mini?6:12,B=mini?6:24, n=pts.length;
  const X=i=>L+(n<=1?(W-L-R)/2:i*(W-L-R)/(n-1)), Y=v=>T+(100-v)*(H-T-B)/100;
  const grid=mini?`<line x1="${L}" x2="${W-R}" y1="${Y(40)}" y2="${Y(40)}" stroke="var(--line)" stroke-dasharray="3 3"/><line x1="${L}" x2="${W-R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>`:[0,40,60,100].map(v=>`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-width="1" ${v===40||v===60?'stroke-dasharray="4 4"':""}/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end" font-size="11" fill="var(--muted)">${v}</text>`).join("");
  const refl=mini?"":`<text x="${W-R}" y="${Y(60)-4}" text-anchor="end" font-size="11" fill="var(--muted)">합격선 60</text><text x="${W-R}" y="${Y(40)-4}" text-anchor="end" font-size="11" fill="var(--muted)">과락 40</text>`;
  const path=pts.map((p,i)=>`${i?"L":"M"}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
  const area=n>1?`<path d="${path}L${X(n-1)},${Y(0)}L${X(0)},${Y(0)}Z" fill="var(--accent)" opacity=".08"/>`:"";
  const dots=pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.y)}" r="${i===n-1?5:3.5}" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>`).join("");
  const hits=pts.map((p,i)=>`<rect class="hit" data-i="${i}" x="${X(i)-Math.max(8,(W-L-R)/Math.max(1,n-1)/2)}" y="${T}" width="${Math.max(16,(W-L-R)/Math.max(1,n-1))}" height="${H-T-B}" fill="transparent"/>`).join("");
  const xl=mini?"":pts.length?`<text x="${X(0)}" y="${H-6}" font-size="11" fill="var(--muted)" text-anchor="${n>1?"start":"middle"}">${esc(pts[0].x)}</text>${n>1?`<text x="${X(n-1)}" y="${H-6}" font-size="11" fill="var(--muted)" text-anchor="end">${esc(pts[n-1].x)}</text>`:""}`:"";
  return `<div class="chart" data-chart="${label}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid}${refl}${area}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/><line class="xh" x1="0" x2="0" y1="${T}" y2="${H-B}" stroke="var(--muted)" stroke-width="1" opacity="0"/>${dots}${xl}${hits}</svg><div class="tip" hidden></div></div>`;
}
function bindChart(el,pts){
  const svg=el.querySelector("svg"),tip=el.querySelector(".tip"),xh=el.querySelector(".xh");
  el.querySelectorAll(".hit").forEach(r=>{
    const show=()=>{const i=+r.dataset.i,c=svg.querySelectorAll("circle")[i];const bb=svg.getBoundingClientRect(),cb=c.getBoundingClientRect();
      tip.hidden=false;tip.innerHTML=pts[i].tip;tip.style.left=(cb.left-bb.left+cb.width/2)+"px";tip.style.top=(cb.top-bb.top)+"px";
      xh.setAttribute("x1",c.getAttribute("cx"));xh.setAttribute("x2",c.getAttribute("cx"));xh.setAttribute("opacity",".5")};
    r.addEventListener("mouseenter",show);r.addEventListener("click",show);
    r.addEventListener("mouseleave",()=>{tip.hidden=true;xh.setAttribute("opacity","0")});
  });
}
function rHistory(){
  const groups={};S.attempts.forEach(a=>(groups[a.setId]=groups[a.setId]||{name:a.setName,list:[]}).list.push(a));
  const keys=Object.keys(groups).sort((a,b)=>Math.max(...groups[b].list.map(x=>x.t))-Math.max(...groups[a].list.map(x=>x.t)));
  const recent=S.attempts.slice(-30);
  const pts=recent.map(a=>({x:fmtDate(a.t).split(" ")[0],y:a.g.avg,tip:`<b>${esc(a.setName)}${a.no?" "+a.no+"차":""}</b><br>${fmtDate(a.t)} · 평균 ${a.g.avg}점`}));
  const subPts=SUBJECTS.map(s=>{const arr=recent.map(a=>({a,x:a.g.subs.find(y=>y.s===s)})).filter(v=>v.x);
    return {s,pts:arr.map(v=>({x:fmtDate(v.a.t).split(" ")[0],y:v.x.score,tip:`${esc(s)} ${v.x.score}점<br>${esc(v.a.setName)} · ${fmtDate(v.a.t)}`}))}});
  app.innerHTML=`<div class="wrap" style="max-width:none">
  ${S.attempts.length?`<section class="panel"><h2>점수 추이</h2><p class="muted" style="margin:0;font-size:13.5px">최근 ${recent.length}번 시험의 평균 점수예요. 점을 누르거나 올리면 자세히 보여요.</p>
    ${lineChart(pts,{label:"평균 점수 추이"})}
    <div class="label">과목별</div>
    <div class="minis">${subPts.map((x,i)=>`<div class="mini"><div class="h"><span>${x.s}</span><span class="v" style="color:${x.pts.length&&x.pts[x.pts.length-1].y<40?"var(--bad)":"inherit"}">${x.pts.length?x.pts[x.pts.length-1].y:"–"}</span></div>${x.pts.length?lineChart(x.pts,{label:x.s+" 추이",mini:true}):`<div class="muted" style="font-size:12px">아직 없음</div>`}</div>`).join("")}</div>
  </section>`:""}
  <section class="panel">
    <h2>시험 기록</h2>
    <p class="muted" style="margin:0;font-size:13.5px">회차별로 몇 차에 몇 점이었는지 보여 줘요. 줄을 누르면 그때 낸 답과 해설을 볼 수 있어요.</p>
    ${keys.length?keys.map(k=>{const g=groups[k];return `<div class="item"><div class="top"><span class="name">${esc(g.name)}</span><span class="muted" style="font-size:13px">${g.list.length}번 풂</span></div>
      <div class="tbl-wrap"><table><thead><tr><th>차수</th><th>날짜</th><th>맞음</th><th>평균</th>${SUBJECTS.map(s=>`<th>${s.slice(2,4)}</th>`).join("")}<th>결과</th></tr></thead><tbody>
      ${g.list.map(a=>`<tr data-att="${esc(a.id)}" style="cursor:pointer"><td class="num">${a.no?a.no+"차":"–"}</td><td class="num">${fmtDate(a.t)}</td><td class="num">${a.g.correct}/${a.g.total}</td><td class="num"><b>${a.g.avg}</b></td>${SUBJECTS.map(s=>{const x=a.g.subs.find(y=>y.s===s);return `<td class="num" style="color:${x&&x.score<40?"var(--bad)":"inherit"}">${x?x.score:"–"}</td>`}).join("")}<td><span class="pill ${a.g.pass?"pass":"fail"}">${a.g.pass?"통과":a.g.fail?"과락":"미달"}</span></td></tr>`).join("")}
      </tbody></table></div></div>`}).join(""):`<p class="muted">아직 기록이 없어요. <b>문제 풀기</b>에서 회차를 골라 풀고 제출하면 여기에 쌓여요.</p>`}
    ${S.attempts.length?`<div class="row">${confirmBox?`<span>기록과 오답노트를 모두 지울까요? 되돌릴 수 없어요.</span><button class="btn danger" id="clrY">모두 지우기</button><button class="btn" id="clrN">취소</button>`:`<button class="btn danger" id="clr">기록 모두 지우기</button>`}</div>`:""}
  </section></div>`;
  const charts=app.querySelectorAll(".chart");
  if(charts.length){bindChart(charts[0],pts);let k=1;subPts.forEach(x=>{if(x.pts.length)bindChart(charts[k++],x.pts)})}
  app.querySelectorAll("tr[data-att]").forEach(r=>r.onclick=()=>openAttempt(r.dataset.att));
  const c=app.querySelector("#clr"); if(c) c.onclick=()=>{confirmBox=true;rHistory()};
  const y=app.querySelector("#clrY"); if(y){y.onclick=()=>{S.attempts.forEach(a=>put(a.id,null));S.attempts=[];S.wrong={};S.guess={};saveWrong();saveGuess();confirmBox=false;rHistory();toast("기록을 지웠어요")};app.querySelector("#clrN").onclick=()=>{confirmBox=false;rHistory()}}
}

// ================= 실기 =================
let squiz=null, sresId=null;
const silgiSets=()=>SSHARED.concat(S.sets.filter(s=>s.kind==="silgi"));
const sattemptsOf=id=>S.sattempts.filter(a=>a.setId===id);
function sqById(){const m={};silgiSets().forEach(s=>s.qs.forEach(q=>m[q.id]=q));return m}
function sWeights(items){const tot=items.reduce((n,q)=>n+(q.pts||0),0);return items.map(q=>tot?(q.pts||0):1)}
function sScore(items,marks){const w=sWeights(items),tot=w.reduce((a,b)=>a+b,0)||1;return Math.round(items.reduce((n,q,i)=>n+w[i]*(marks[i]||0),0)/tot*100)}
function sReviewList(){ // 가장 최근에 '맞음'이 아니었던 문제
  const last={};S.sattempts.forEach(a=>a.items.forEach(x=>last[x.id]=x.m));
  const m=sqById();return Object.entries(last).filter(([id,v])=>v<1&&m[id]).map(([id])=>m[id]);
}
function startSQuiz(items,setId,setName,no){
  if(!items.length){toast("문제가 없어요");return}
  squiz={items,setId,setName,no,cur:0,shown:items.map(()=>false),my:items.map(()=>""),mark:items.map(()=>null)};go("squiz");
}
const SCATS=[["all","전체"],["past","기출"],["sum","문답 요약"]];
let scat="all";
const sCat=s=>/^sq_/.test(s.id)?"sum":"past";
function sShort(s){const m=s.name.match(/^(.*?)\s*\(([^)]*)\)\s*$/);let a=m?m[1]:s.name,b=m?m[2]:"";a=a.replace(/^실기\s+/,"");if(/^\d+~\d+$/.test(b))b=b+"번";return [a,b]}
function rSilgi(){
  const ss=silgiSets(), rv=sReviewList();
  const vis=ss.filter(x=>scat==="all"||sCat(x)===scat).sort((x,y)=>(sCat(x)==="past"?0:1)-(sCat(y)==="past"?0:1));
  app.innerHTML=`<div class="wrap" style="max-width:none">
  ${squiz&&!squiz.done?`<section class="panel"><div class="row" style="justify-content:space-between"><span><b>${esc(squiz.setName)}${squiz.no?" · "+squiz.no+"차":""}</b> <span class="muted">채점 ${squiz.mark.filter(x=>x!==null).length}/${squiz.items.length}</span></span><button class="btn primary" id="sres">이어 풀기</button></div></section>`:""}
  ${rv.length?`<section class="panel"><div class="row" style="justify-content:space-between"><span><b>다시 볼 문제 ${rv.length}개</b><br><span class="muted" style="font-size:13.5px">마지막에 '부분'이나 '틀림'으로 채점한 문제예요.</span></span><button class="btn primary" id="srv">다시 풀기</button></div></section>`:""}
  <section class="panel">
    <div class="row" style="justify-content:space-between;align-items:baseline"><h2>회차별 실기</h2><span class="muted" style="font-size:13px">${ss.length}개 세트 · ${ss.reduce((n,x)=>n+x.qs.length,0)}문항</span></div>
    ${ss.length?`<div class="chips">${SCATS.map(([k,l])=>{const n=ss.filter(x=>k==="all"||sCat(x)===k).length;return n?`<button class="chip" data-sc="${k}" aria-pressed="${scat===k}">${l}<span class="n">${n}</span></button>`:""}).join("")}
      <button class="btn" id="srand" style="margin-left:auto;padding:6px 12px;font-size:13.5px">랜덤 20문항</button></div>
    <div class="sgrid">${vis.map(s=>{const at=sattemptsOf(s.id),last=at[at.length-1],nm=sShort(s);return `<div class="scard">
      <div class="sname">${esc(nm[0])}</div>
      <div class="smeta">${nm[1]?esc(nm[1])+" · ":""}${s.qs.length}문항${last?` · 최근 <b>${last.score}</b>점 <span class="pill ${last.score>=60?"pass":"fail"}">${last.score>=60?"합격":"미달"}</span>`:" · 안 풀었어요"}</div>
      ${at.length?`<div class="att">${at.slice(-3).map(a=>`<button data-satt="${esc(a.id)}">${a.no}차 <span class="p">${a.score}</span></button>`).join("")}</div>`:""}
      <button class="btn primary sm" data-sstart="${esc(s.id)}">${at.length+1}차 풀기</button>
    </div>`}).join("")}</div>`:`<p class="muted" style="margin:0">아직 실기 문제가 없어요. 실기 기출 파일(.json)이 있으면 <b>문제 넣기 → 기출 파일로 넣기</b>에서 넣어 주세요.</p>`}
    <p class="muted srcnote">푸는 법: 답을 떠올리거나 적어 본 뒤 <b>정답 보기</b>를 누르고 <b>맞음 · 부분 · 틀림</b>을 골라요. 배점대로 100점 만점으로 계산하고 60점 이상이면 합격이에요.<br>출처: 문답 요약은 회원이 공유한 실기 요약 자료(건축시공)를 문제 형식으로 옮겼어요.</p>
  </section></div>`;
  app.querySelectorAll("[data-sc]").forEach(b=>b.onclick=()=>{scat=b.dataset.sc;rSilgi()});
  const rd=app.querySelector("#srand"); if(rd) rd.onclick=()=>startSQuiz(shuffle(ss.flatMap(x=>x.qs)).slice(0,20),"s_random","실기 랜덤 20문항",sattemptsOf("s_random").length+1);
  const r=app.querySelector("#sres"); if(r) r.onclick=()=>go("squiz");
  const v=app.querySelector("#srv"); if(v) v.onclick=()=>startSQuiz(rv,"s_review","실기 다시 보기",sattemptsOf("s_review").length+1);
  app.querySelectorAll("[data-sstart]").forEach(b=>b.onclick=()=>{const s=silgiSets().find(x=>x.id===b.dataset.sstart);startSQuiz([...s.qs],s.id,s.name,sattemptsOf(s.id).length+1)});
  app.querySelectorAll("[data-satt]").forEach(b=>b.onclick=()=>{sresId=b.dataset.satt;go("sresult")});
}
function imgsHtml(a,alt){a=a?[].concat(a):[];return a.length?`<div class="qfig">${a.map(u=>`<img src="${esc(u)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">`).join("")}</div>`:""}
function rSQuiz(){
  if(!squiz){go("silgi");return}
  const z=squiz,i=z.cur,q=z.items[i],marked=z.mark.filter(x=>x!==null).length;
  const ML=[[1,"맞음"],[0.5,"부분"],[0,"틀림"]];
  app.innerHTML=`<section class="panel">
    <div class="qhead"><span><span class="qnum">${i+1}</span> <span class="muted">/ ${z.items.length}</span> <span class="subj">${esc(z.setName)}${z.no?" · "+z.no+"차":""}</span></span><span class="subj">${esc(q.s||"")}${q.ty?" · "+esc(q.ty):""}${q.pts?" · "+q.pts+"점":""}</span></div>
    <div class="progress"><i style="width:${marked/z.items.length*100}%"></i></div>
    <div class="qtext">${esc(q.q)}</div>${imgsHtml(q.img,"문제 그림")}
    ${q.parts&&q.parts.length?`<ol class="parts">${q.parts.map(p=>`<li>${esc(p)}</li>`).join("")}</ol>`:""}
    <textarea id="my" class="myans" placeholder="내 답을 적어 보세요 (안 적어도 돼요)">${esc(z.my[i])}</textarea>
    ${z.shown[i]?`<div class="exp"><b>정답</b>\n${esc(q.ans)}${q.kw?`\n\n<b>채점 핵심어</b>\n${esc(q.kw)}`:""}${q.sol&&q.sol.length?`\n\n<b>풀이 순서</b>\n${q.sol.map((x,k)=>(k+1)+". "+esc(x)).join("\n")}`:""}</div>${imgsHtml(q.aimg,"풀이 그림")}
      <div class="row"><span class="muted" style="font-size:13.5px">스스로 채점:</span>${ML.map(([v,l])=>`<button class="chip" data-m="${v}" aria-pressed="${z.mark[i]===v}">${l}</button>`).join("")}</div>`
      :`<div class="row"><button class="btn primary" id="show">정답 보기</button></div>`}
    <div class="row" style="justify-content:space-between">
      <button class="btn" id="prev" ${i?"":"disabled"}>이전</button>
      ${i<z.items.length-1?`<button class="btn ${z.mark[i]!==null?"primary":""}" id="next">다음</button>`:`<button class="btn primary" id="fin">채점 끝내기</button>`}
    </div>
    <div class="omr">${z.items.map((x,k)=>`<button data-j="${k}" class="${z.mark[k]===1?"ok":z.mark[k]===0?"ng":""}" ${k===i?'aria-current="true"':""}>${k+1}<span class="a">${z.mark[k]===null?"–":z.mark[k]===1?"○":z.mark[k]===0?"×":"△"}</span></button>`).join("")}</div>
  </section>`;
  const ta=app.querySelector("#my"); ta.oninput=()=>{z.my[i]=ta.value};
  const sh=app.querySelector("#show"); if(sh) sh.onclick=()=>{z.shown[i]=true;rSQuiz()};
  app.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{z.mark[i]=+b.dataset.m;if(i<z.items.length-1){z.cur++;rSQuiz();window.scrollTo(0,0)}else rSQuiz()});
  app.querySelector("#prev").onclick=()=>{z.cur--;rSQuiz();window.scrollTo(0,0)};
  const nx=app.querySelector("#next"); if(nx) nx.onclick=()=>{z.cur++;rSQuiz();window.scrollTo(0,0)};
  app.querySelectorAll("[data-j]").forEach(b=>b.onclick=()=>{z.cur=+b.dataset.j;rSQuiz()});
  const fin=app.querySelector("#fin"); if(fin) fin.onclick=()=>{
    const left=z.mark.filter(x=>x===null).length;
    if(left&&!fin.dataset.ok){fin.dataset.ok=1;fin.textContent=`채점 안 한 ${left}문항은 0점 처리하고 끝내기`;return}
    const t=Date.now(),a={id:"satt_"+t.toString(36),t,setId:z.setId,setName:z.setName,no:z.no,score:sScore(z.items,z.mark.map(x=>x||0)),
      items:z.items.map((q,k)=>({id:q.id,m:z.mark[k]===null?0:z.mark[k],...(z.my[k]?{my:z.my[k].slice(0,500)}:{})}))};
    S.sattempts.push(a);put(a.id,a);z.done=true;sresId=a.id;go("sresult");
  };
}
function rSResult(){
  const a=S.sattempts.find(x=>x.id===sresId); if(!a){go("silgi");return}
  const m=sqById(); const items=a.items.map(x=>({q:m[x.id],m:x.m,my:x.my})).filter(x=>x.q);
  const w=sWeights(items.map(x=>x.q)); const per={};
  items.forEach((x,i)=>{const k=x.q.s||"기타",p=per[k]||(per[k]={t:0,e:0});p.t+=w[i];p.e+=w[i]*x.m});
  const miss=items.filter(x=>x.m<1);
  app.innerHTML=`<section class="panel">
    <h2>${esc(a.setName)}${a.no?" · "+a.no+"차":""} 결과</h2>
    <div class="row"><span style="font-family:var(--mono);font-size:34px;font-weight:600">${a.score}</span><span class="muted">/ 100점</span><span class="pill ${a.score>=60?"pass":"fail"}">${a.score>=60?"합격선 이상":"합격선 미달"}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>분야</th><th>얻은 배점</th><th>전체</th></tr></thead><tbody>${Object.entries(per).map(([k,p])=>`<tr><td>${esc(k)}</td><td class="num">${Math.round(p.e*10)/10}</td><td class="num">${p.t}</td></tr>`).join("")}</tbody></table></div>
    <p class="muted" style="margin:0;font-size:12.5px">${fmtDate(a.t)} · 스스로 채점한 점수예요.</p>
    <div class="row">${miss.length?`<button class="btn primary" id="again">부분·틀린 ${miss.length}문항 다시 풀기</button>`:""}<button class="btn" id="back">실기 목록</button></div>
  </section>
  ${miss.length?`<section class="panel"><h2>다시 볼 문제</h2><div class="list">${miss.map(x=>`<div class="item"><div class="top"><span class="name" style="font-weight:500">${esc(x.q.q.split("\n")[0])}</span><span class="badge">${x.m===0.5?"부분":"틀림"}</span></div>
    <div class="exp" style="margin:0"><b>정답</b>\n${esc(x.q.ans)}${x.my?`\n\n<b>내 답</b>\n${esc(x.my)}`:""}</div></div>`).join("")}</div></section>`:""}`;
  const ag=app.querySelector("#again"); if(ag) ag.onclick=()=>startSQuiz(miss.map(x=>x.q),"s_review","실기 다시 보기",sattemptsOf("s_review").length+1);
  app.querySelector("#back").onclick=()=>go("silgi");
}

// ================= 문제 넣기 =================
function parse(text,defSubj,src){
  const out=[],bad=[];let cur=null,subj=defSubj,mode=null;
  const flush=()=>{if(cur&&cur.c.length===4&&cur.a){out.push(cur)}else if(cur){bad.push(cur.q.slice(0,30))}cur=null;mode=null};
  const ansMap=s=>{s=s.trim();const i=MK.indexOf(s[0]);if(i>=0)return i+1;const m=s.match(/[1-4]/);return m?+m[0]:0};
  for(let raw of text.split(/\r?\n/)){
    const line=raw.trim(); if(!line)continue;
    let m;
    if((m=line.match(/^\[(.+?)\]$/))||(m=line.match(/^과목\s*[:：]\s*(.+)$/))){flush();const t=m[1].trim();subj=SUBJECTS.find(s=>t.includes(s.replace("관계","")))||t;continue}
    if(cur&&(m=line.match(/^유형\s*[:：]\s*(.+)$/))){cur.t=m[1].trim();continue}
    if(cur&&(m=line.match(/^(?:정답|답)\s*[:：]?\s*(.+)$/))){cur.a=ansMap(m[1]);mode=null;continue}
    if(cur&&(m=line.match(/^해설\s*[:：]?\s*(.*)$/))){cur.e=m[1];mode="e";continue}
    if(cur&&cur.c.length<4&&(m=line.match(/^(①|②|③|④|\(?[1-4]\)|[가나다라]\.)\s*(.*)$/))){
      const parts=line.split(/(?=[①②③④])/).map(p=>p.replace(/^(①|②|③|④|\(?[1-4]\)|[가나다라]\.)\s*/,"").trim()).filter(Boolean);
      cur.c.push(...parts);cur.c=cur.c.slice(0,4);mode="c";continue}
    if((m=line.match(/^(\d{1,3})\s*[\.．]\s*(.+)$/))&&(!cur||cur.a||cur.c.length===4)){flush();cur={s:subj,q:m[2],c:[],a:0,e:"",src};mode="q";continue}
    if(cur&&mode==="e"){cur.e+=(cur.e?"\n":"")+line;continue}
    if(cur&&mode==="q"){cur.q+="\n"+line;continue}
  }
  flush();
  return {out,bad};
}
function rImport(){
  app.innerHTML=`<div class="wrap" style="max-width:none"><section class="panel">
    <h2>문제 넣기</h2>
    <p class="muted" style="margin:0;font-size:13.5px">문제집이나 CBT 사이트의 문제를 아래 형식으로 붙여 넣으면 회차로 추가돼요. 넣은 문제는 내 계정에서만 보여요. 개인 공부용으로만 써 주세요. 이름이 같은 회차에 넣으면 이어 붙어요. <b>유형:</b> 줄은 없어도 되고, 적으면 오답노트에서 그 유형끼리 묶어 줘요.</p>
    <pre class="fmt">[건축계획]
1. 문제 내용
① 보기1
② 보기2
③ 보기3
④ 보기4
정답: ②
유형: 사무소 코어
해설: 해설 내용 (여러 줄 가능)</pre>
    <div class="row"><input type="text" id="src" placeholder="회차 이름 (예: 2025년 1회)" value=""><select id="defs">${SUBJECTS.map(s=>`<option>${s}</option>`).join("")}</select></div>
    <textarea id="txt" placeholder="여기에 문제를 붙여 넣으세요"></textarea>
    <div class="row"><button class="btn primary" id="add">추가하기</button><span id="msg" class="muted" style="font-size:13.5px"></span></div>
  </section>
  <section class="panel">
    <h2>기출 파일로 넣기</h2>
    <p class="muted" style="margin:0;font-size:13.5px">받아 둔 기출 파일(.json)을 고르면 연도·회차별로 한 번에 들어가요. 이미 있는 회차는 새 내용으로 바뀌고, 그 회차의 풀이 기록은 그대로 남아요. 이 계정에서만 보여요.</p>
    <div class="row"><input type="file" id="jf" accept=".json,application/json"><span id="jmsg" class="muted" style="font-size:13.5px"></span></div>
  </section>
  <section class="panel">
    <h2>들어 있는 회차</h2>
    <label class="toggle"><input type="checkbox" id="us" ${S.useSample?"checked":""}> 앱 확인용 예시 문제 ${SAMPLE.length}개도 함께 쓰기</label>
    ${S.sets.length?`<div class="tbl-wrap"><table><thead><tr><th>회차</th><th>문항</th><th>푼 횟수</th><th></th></tr></thead><tbody>${S.sets.map(s=>`<tr><td>${esc(s.name)}</td><td class="num">${s.qs.length}</td><td class="num">${attemptsOf(s.id).length}</td><td>${confirmBox===s.id?`<button class="btn danger" data-dely="${esc(s.id)}">삭제 확인</button>`:`<button class="btn danger" data-del="${esc(s.id)}">삭제</button>`}</td></tr>`).join("")}</tbody></table></div>`:`<p class="muted" style="margin:0">아직 넣은 회차가 없어요.</p>`}
  </section></div>`;
  app.querySelector("#us").onchange=e=>{S.useSample=e.target.checked;saveSettings()};
  app.querySelector("#add").onclick=()=>{
    const name=app.querySelector("#src").value.trim()||("추가 "+new Date().toLocaleDateString("ko-KR"));
    const {out,bad}=parse(app.querySelector("#txt").value,app.querySelector("#defs").value,name);
    const msg=app.querySelector("#msg");
    if(!out.length){msg.textContent="읽을 수 있는 문제가 없어요. 번호(1.), 보기 4개(①~④), 정답 줄이 있는지 확인해 주세요.";return}
    let s=S.sets.find(x=>x.name===name);
    if(!s){s={id:"set_"+Date.now().toString(36),name,qs:[]};S.sets.push(s)}
    const base=Date.now().toString(36);out.forEach((q,i)=>q.id="U"+base+"_"+i);
    s.qs=s.qs.concat(out);
    saveSet(s);rImport();toast(`${name}에 ${out.length}문항을 넣었어요`+(bad.length?` (${bad.length}문항은 형식이 맞지 않아 건너뜀)`:""));
  };
  app.querySelector("#jf").onchange=async e=>{
    const f=e.target.files[0], jm=app.querySelector("#jmsg"); if(!f)return;
    jm.textContent="읽는 중…";
    let data; try{data=JSON.parse(await f.text())}catch(err){jm.textContent="파일을 읽지 못했어요. .json 파일이 맞는지 확인해 주세요.";return}
    if(!Array.isArray(data))data=[data];
    const okQ=q=>q&&typeof q.q==="string"&&Array.isArray(q.c)&&q.c.length===4&&q.a>=1&&q.a<=4;
    let nSet=0,nQ=0;
    for(const d of data){
      if(!d||!d.name||!Array.isArray(d.qs))continue;
      const silgi=d.kind==="silgi";
      const qs=silgi?d.qs.filter(q=>q&&typeof q.q==="string"&&typeof q.ans==="string"):d.qs.filter(okQ); if(!qs.length)continue;
      let s=S.sets.find(x=>x.name===d.name);
      if(!s){s={id:"set_"+Date.now().toString(36)+nSet,name:d.name,qs:[]};S.sets.push(s)}
      const key=s.id.slice(4);
      if(silgi){s.kind="silgi";s.qs=qs.map((q,i)=>({...q,id:"R"+key+"_"+(q.n||i+1),src:d.name}));saveSet(s);nSet++;nQ+=s.qs.length;jm.textContent=`${nSet}개 회차 넣는 중…`;continue}
      s.qs=qs.map((q,i)=>{const o={id:"P"+key+"_"+(q.n||i+1),s:SUBJECTS.includes(q.s)?q.s:(SUBJECTS.find(x=>String(q.s||"").includes(x.replace("관계","")))||SUBJECTS[0]),q:q.q,c:q.c.map(String),a:+q.a,e:q.e||"",src:d.name};
        if(q.aa)o.aa=q.aa; if(q.img)o.img=q.img; if(q.t)o.t=q.t; return o});
      saveSet(s); nSet++; nQ+=s.qs.length; jm.textContent=`${nSet}개 회차 넣는 중…`;
    }
    if(!nSet){jm.textContent="넣을 수 있는 문제가 없어요.";return}
    rImport(); toast(`${nSet}개 회차, ${nQ}문항을 넣었어요`);
  };
  app.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{confirmBox=b.dataset.del;rImport()});
  app.querySelectorAll("[data-dely]").forEach(b=>b.onclick=()=>{const id=b.dataset.dely;S.sets=S.sets.filter(s=>s.id!==id);put(id,null);confirmBox=false;rImport();toast("삭제했어요")});
}

// ================= 시작 =================
async function boot(){
  try{const r=await fetch("freq.json");if(r.ok)FREQ=await r.json()}catch(e){console.warn("freq",e)}
  try{const r=await fetch("past/comcbt.json");if(r.ok)SHARED=await r.json()}catch(e){console.warn("shared",e)}
  try{const r=await fetch("past/hansol.json");if(r.ok)SHARED=SHARED.concat(await r.json())}catch(e){console.warn("hansol",e)}
  try{const r=await fetch("past/silgi.json");if(r.ok)SSHARED=await r.json()}catch(e){console.warn("silgi",e)}
  if(!ONLINE){
    ME={id:"local",username:"나",status:"approved",is_admin:false,local:true};
    S=lsGet(lsKey(),null)||emptyState();
    setInfo("체험 모드 · 이 브라우저에만 저장");
    shell(true);go("home");return;
  }
  setInfo("아이디로 로그인해서 사용해요");
  const {data:{session}}=await sb.auth.getSession();
  if(session) await afterLogin(); else rLogin();
}
boot();
