/* 배포판 저장 연결: 구글 Apps Script */
(()=>{
const URL_=(window.GAS_URL||'').trim();
const MEMBERS=['김정미 교감선생님','정미라 교감선생님','장수민 선생님','류철호 선생님(담당)'];
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
/* 이름 고르기 */
let nameP=null;
function pickName(force){
 if(!force&&LS.get('rvName'))return Promise.resolve(LS.get('rvName'));
 return nameP||(nameP=new Promise(res=>{
  const w=document.createElement('div');w.id='namePick';
  w.innerHTML=`<div class="nbox" style="max-width:440px;text-align:center"><h2 style="font:400 28px 'Gowun Dodum',sans-serif;margin:0 0 8px">어느 분이신가요?</h2><p class="note" style="margin:0 0 16px">의견에 이름이 함께 저장됩니다. 한 번만 고르시면 됩니다.</p><div style="display:grid;gap:8px">${MEMBERS.map(m=>`<button class="pri" data-n="${m}">${m}</button>`).join('')}</div><p style="margin:14px 0 6px" class="note">목록에 없으면 직접 입력</p><div style="display:flex;gap:8px"><input id="npIn" placeholder="이름과 직위"><button id="npOk" style="white-space:nowrap">확인</button></div></div>`;
  Object.assign(w.style,{position:'fixed',inset:'0',zIndex:'80',background:'rgba(0,0,0,.55)',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'});
  w.querySelector('.nbox').style.cssText+=';background:var(--bg);border-radius:18px;padding:26px 22px;width:100%';
  const done=n=>{n=n.trim();if(!n)return;LS.set('rvName',n);w.remove();nameP=null;res(n)};
  w.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(b)done(b.dataset.n);if(e.target.id==='npOk')done(w.querySelector('#npIn').value)});
  w.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='npIn')done(e.target.value)});
  (document.body?Promise.resolve():new Promise(r=>addEventListener('DOMContentLoaded',r))).then(()=>document.body.appendChild(w));
 }));
}
window.rvChangeName=()=>{LS.set('rvName','');pickName(true).then(()=>location.reload())};
/* 서버 */
let data={comments:[],overall:[]},subs=new Set(),loaded=false,lastJ='';
window.rvConn=URL_?'loading':'none';
const setConn=c=>{if(window.rvConn!==c){window.rvConn=c;try{dispatchEvent(new Event('rvconn'))}catch(e){}}};
const tfetch=(u,o={})=>{const ac=new AbortController();const t=setTimeout(()=>ac.abort(),20000);return fetch(u,{...o,signal:ac.signal}).finally(()=>clearTimeout(t))};
const notify=()=>subs.forEach(f=>{try{f()}catch(e){console.error(e)}});
async function pull(){try{const r=await tfetch(URL_+'?a=list&t='+Date.now());const t=await r.text();const j=JSON.parse(t);if(j&&j.comments){setConn('ok');if(loaded&&t===lastJ)return;lastJ=t;data=j;loaded=true;notify()}else setConn('fail')}catch(e){console.warn('pull',e);setConn('fail')}}
async function post(o){lastJ='';let j;try{const r=await tfetch(URL_,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(o)});j=await r.json().catch(()=>({ok:false}))}catch(e){setConn('fail');throw {code:'unavailable',message:'연결 실패'}}if(!j.ok)throw {code:'unavailable',message:j.error||'저장 실패'};setConn('ok');pull();return j}
/* 실패하면 화면도 원래대로 되돌림 */
async function tx(name,change,o){const before=data[name];change();notify();try{await post(o)}catch(e){data[name]=before;notify();throw e}}
const snapDoc=d=>({id:d.id,exists:!!d,data:()=>d,metadata:{fromCache:false,hasPendingWrites:false}});
const qsnap=docs=>({docs:docs.map(snapDoc),size:docs.length,empty:!docs.length,metadata:{fromCache:!loaded,hasPendingWrites:false}});
const rid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
function coll(name,filt){
 const get=()=>(data[name]||[]).filter(d=>!filt||d[filt[0]]===filt[2]);
 return {
  where:(f,op,v)=>coll(name,[f,op,v]),
  onSnapshot(next){const f=()=>next(qsnap(get()));subs.add(f);if(loaded)setTimeout(f,0);return()=>subs.delete(f)},
  async add(d){const id=rid();await tx(name,()=>{data[name]=[...(data[name]||[]),{...d,id}]},{a:'set',col:name,id,d});return {id}},
  doc:id=>({
   id,
   async set(d){await tx(name,()=>{const arr=(data[name]||[]).filter(x=>x.id!==id);data[name]=[...arr,{...d,id}]},{a:'set',col:name,id,d})},
   async update(p){await tx(name,()=>{data[name]=(data[name]||[]).map(x=>x.id===id?{...x,...p}:x)},{a:'update',col:name,id,d:p})},
   async delete(){await tx(name,()=>{data[name]=(data[name]||[]).filter(x=>x.id!==id)},{a:'del',col:name,id})},
   onSnapshot(next){const f=()=>{const d=(data[name]||[]).find(x=>x.id===id);next(d?snapDoc(d):{id,exists:false,data:()=>undefined,metadata:{fromCache:false}})};subs.add(f);setTimeout(f,0);return()=>subs.delete(f)}
  })
 };
}
const db={
 collection:n=>coll(n),
 doc(path){
  if(path.startsWith('reg/'))return {
   async set(d){const keep={org:d.org,pos:d.pos,name:d.name,ok:d.ok,at:d.at};await post({a:'reg',d});LS.set('rvReg',JSON.stringify(keep))},
   onSnapshot(next){setTimeout(()=>{const v=LS.get('rvReg');next(v?{exists:true,data:()=>JSON.parse(v),metadata:{}}:{exists:false,data:()=>undefined,metadata:{}})},0);return()=>{}}
  };
  return {onSnapshot(next){setTimeout(()=>next({exists:false,data:()=>undefined,metadata:{fromCache:false}}),0);return()=>{}}};
 }
};
const user={
 id:()=>pickName(),
 me:async()=>({name:await pickName()}),
 isOwner:async()=>false,canEdit:async()=>false,
 can:async()=>!!URL_,
 profiles:async ids=>Object.fromEntries(ids.map(i=>[i,{name:i}]))
};
window.claude={use:async n=>n==='db'?(URL_?db:null):n==='user'?user:null};
if(URL_){pull();setInterval(()=>{if(!document.hidden)pull()},30000);addEventListener('focus',pull)}
})();
