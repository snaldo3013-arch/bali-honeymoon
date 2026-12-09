const ORIGIN='https://snaldo3013-arch.github.io';
const AIRPORTS=new Set('DAD CXR HAN SGN PQC TPE KHH RMQ FUK KIX NRT HND CTS OKA NGO'.split(' '));
const DEPARTURES=new Set(['PUS','ICN','TAE']);
const day2=s=>new Date(Date.parse(s)+172800000).toISOString().slice(0,10);
const isDate=s=>typeof s==='string'&&/^2027-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
async function serp(env,params){const q=new URLSearchParams({...params,api_key:env.SERPAPI_KEY,output:'json',currency:'KRW',hl:'en',gl:'kr',travel_class:'1',type:'1'});const res=await fetch('https://serpapi.com/search.json?'+q,{signal:AbortSignal.timeout(25000)});const j=await res.json();if(!res.ok||j.error)throw new Error('항공권 공급자 조회 실패 ('+res.status+'). API 한도 및 날짜를 확인하세요.');return j;}
function flights(j){return [...(j.best_flights||[]),...(j.other_flights||[])].filter(x=>Number.isFinite(x.price)&&x.price>0&&Array.isArray(x.flights)&&x.flights.length).sort((a,b)=>a.price-b.price)}
export default {async fetch(req,env){
if(req.headers.get('Origin')!==ORIGIN)return json({error:'허용되지 않은 출처'},403);
if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
if(req.method!=='POST')return json({error:'POST required'},405);
if(!env.APP_PASSWORD||!env.SERPAPI_KEY)return json({error:'서버 Secret 설정 필요'},503);
if(req.headers.get('Authorization')!=='Bearer '+env.APP_PASSWORD)return json({error:'앱 접속 암호 확인'},401);
try{const p=await req.json();if(p.action==='health')return json({ok:true});
if(!DEPARTURES.has(p.origin)||!AIRPORTS.has(p.dest)||!Number.isInteger(p.pax)||p.pax<1||p.pax>8||typeof p.direct!=='boolean')return json({error:'검색 조건 확인'},400);
const common={departure_id:p.origin,arrival_id:p.dest,adults:String(p.pax),stops:p.direct?'1':'0'};
if(p.action==='calendar'){if(!Number.isInteger(p.month)||p.month<1||p.month>12)return json({error:'월 확인'},400);const from='2027-'+String(p.month).padStart(2,'0')+'-01',to=new Date(Date.UTC(2027,p.month,0)).toISOString().slice(0,10);const j=await serp(env,{...common,engine:'google_flights_calendar',date_range_start:from,date_range_end:to,round_trip_days:'2'});const prices=(j.prices||[]).filter(x=>isDate(x.outbound_date)&&new Date(Date.parse(x.outbound_date)).getUTCDay()===5&&x.outbound_date>=from&&x.outbound_date<=to&&x.return_date===day2(x.outbound_date)&&x.return_date<='2027-12-31'&&Number.isFinite(x.price)&&x.price>0).map(x=>({start:x.outbound_date,amount:x.price}));return json({prices});}
if(p.action==='detail'){if(!isDate(p.start)||new Date(Date.parse(p.start)).getUTCDay()!==5||day2(p.start)>'2027-12-31')return json({error:'금~일 날짜 확인'},400);const ret=day2(p.start);const params={...common,engine:'google_flights',outbound_date:p.start,return_date:ret,sort_by:'2'};const first=await serp(env,params);const chosen=[];const seen=new Set();for(const x of flights(first)){const key=x.flights.map(f=>f.airline).join('/');if(!x.departure_token||seen.has(key)||!String(x.flights[0].departure_airport?.time||'').startsWith(p.start)||x.flights[0].departure_airport?.id!==p.origin||x.flights.at(-1).arrival_airport?.id!==p.dest)continue;seen.add(key);chosen.push(x);if(chosen.length===3)break;}let partial=false;const out=[];for(const x of chosen){try{const j=await serp(env,{...params,departure_token:x.departure_token});for(const y of flights(j)){const a=y.flights.at(-1).arrival_airport,b=y.flights[0].departure_airport;if(a?.id!==p.origin||b?.id!==p.dest||!String(a.time||'').startsWith(ret)||!String(b.time||'').startsWith(ret))continue;const direct=x.flights.length===1&&y.flights.length===1;if(p.direct&&!direct)continue;const airline=[...new Set([...x.flights,...y.flights].map(f=>f.airline).filter(Boolean))].join(' / ')||'항공사 미상';out.push({airline,amount:y.price,direct,note:'금 '+x.flights[0].departure_airport.time+' 출발 / 일 '+a.time+' 한국 도착 · 수하물 및 결제금액 확인'});}}catch(e){partial=true}}
const best=new Map();for(const x of out.sort((a,b)=>a.amount-b.amount)){if(!best.has(x.airline))best.set(x.airline,x)}return json({flights:[...best.values()],partial});}
return json({error:'지원하지 않는 요청'},400);
}catch(e){return json({error:e.message||'검색 오류'},502)}
}};