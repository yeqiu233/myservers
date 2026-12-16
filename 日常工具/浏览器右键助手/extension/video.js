// 视频播放器支持（独立脚本：允许在需要的子框架中工作，不影响图片和商品 ID）。
(()=>{
 if(globalThis.__imageRightVideo)return;
 globalThis.__imageRightVideo=true;
 let active=true,last={page:'',video:null},seenPage=location.href;
 const recentMedia=new Map();
 const encrypted=new WeakSet();
 const inFrame=window.top!==undefined&&window.top!==window;
 let pendingScope=null;
 function frameScope(){
  active=false;
  pendingScope=chrome.runtime.sendMessage({type:'videoFrameScope'}).then(r=>{active=r?.enabled===true}).catch(()=>{active=false});
  return pendingScope;
 }
 if(inFrame)frameScope();
 const isVideo=el=>el?.tagName?.toLowerCase()==='video';
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local'||!changes.sites)return;
  if(inFrame){frameScope();last={page:'',video:null};recentMedia.clear();return}
  const s=changes.sites.newValue;
  if(!s){active=true;return}
  const host=location.hostname,matched=(s[s.mode]||[]).some(r=>r.on&&(host===r.host||host.endsWith('.'+r.host)));
  active=s.mode==='all'||(s.mode==='allow'?matched:!matched);
  if(!active){last={page:'',video:null};recentMedia.clear()}
 });
 window.addEventListener('encrypted',e=>{if(isVideo(e.target))encrypted.add(e.target)},true);
 function protectedVideo(v){return !!v&&(encrypted.has(v)||!!v.mediaKeys)}
 function visible(v){
  try{const r=v.getBoundingClientRect(),style=getComputedStyle(v);return r.width>8&&r.height>8&&style.display!=='none'&&style.visibility!=='hidden'}catch{return false}
 }
 function containsPoint(v,x,y){const r=v.getBoundingClientRect();return visible(v)&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom}
 function pageVideos(){return [...document.querySelectorAll('video')].filter(v=>visible(v)||(!v.paused&&v.readyState>=2)).slice(0,32)}
 function videoAt(e){
  const path=e.composedPath();
  const hit=path.find(isVideo);if(hit)return hit;
  const elements=document.elementsFromPoint(e.clientX,e.clientY);
  const behind=elements.find(isVideo);if(behind)return behind;
  // 播放器控件或遮罩可能覆盖 video；同时识别开放 Shadow DOM 内的视频。
  for(const el of [...path,...elements]){
   const v=el?.shadowRoot?.querySelector?.('video');
   if(v&&containsPoint(v,e.clientX,e.clientY))return v;
  }
  return pageVideos().filter(v=>containsPoint(v,e.clientX,e.clientY)).sort((a,b)=>{
   const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return x.width*x.height-y.width*y.height
  })[0]||null;
 }
 window.addEventListener('contextmenu',e=>{
  if(!active)return;
  const v=videoAt(e);last={page:location.href,video:v};
  // 不调用 preventDefault，只阻止播放器在后续监听器里取消 Chrome 原生菜单。
  if(v)e.stopImmediatePropagation();
 },true);
 function media(raw,{trusted=false,type='',source='player'}={}){
  if(typeof raw!=='string'||!raw.trim())return null;
  let url;try{url=new URL(raw,document.baseURI)}catch{return null}
  if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;
  const path=url.pathname.toLowerCase(),mime=String(type||'').toLowerCase(),format=(url.searchParams.get('format')||url.searchParams.get('type')||'').toLowerCase();
  let kind='',ext='';
  if(/\.m3u8?$/.test(path)||/mpegurl/.test(mime)||format==='m3u8')kind='hls';
  else if(/\.mpd$/.test(path)||/dash\+xml/.test(mime)||format==='mpd')kind='dash';
  else{
   if(/\.(?:m4s|ts|aac|m4a|mp3|jpg|jpeg|png|webp|avif|gif|vtt|srt)$/.test(path)||/(?:^|\/)(?:init|seg(?:ment)?|chunk|fragment)[-_\d][^/]*\.(?:mp4|webm)$/.test(path)||/(?:^|&)segment(?:_?index|_?id|_?number)?=/i.test(url.search.slice(1)))return null;
   const match=path.match(/\.(mp4|webm|mov|m4v|ogv|ogg|flv|avi|mkv)$/);
   if(match){kind='direct';ext=match[1]}
   else if(/^video\//.test(mime)){kind='direct';ext=({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','video/ogg':'ogv'})[mime.split(';')[0]]||''}
   else if(trusted){kind='direct';ext=['mp4','webm','mov','m4v'].includes(format)?format:''}
  }
  if(!kind)return null;
  return {url:url.href,kind,ext,source};
 }
 function candidates(v){
  if(protectedVideo(v))return [];
  const items=[],add=(raw,type='',trusted=true)=>{const m=media(raw,{trusted,type,source:'player'});if(m&&!items.some(x=>x.url===m.url))items.push(m)};
  const source=v.querySelector?.('source[src]');
  add(v.currentSrc,source?.getAttribute('type')||'');
  add(v.getAttribute('src')||'',v.getAttribute('type')||'');
  for(const el of v.querySelectorAll?.('source[src]')||[])add(el.getAttribute('src'),el.getAttribute('type')||'');
  for(const key of ['src','videoSrc','videoUrl','url','playUrl'])add(v.dataset?.[key]||'','',false);
  return items;
 }
 function observeMedia(e){
  // 某些淘宝播放器使用无扩展名的云视频播放路径；只把已加载的地址列为候选。
  let known=false;
  try{const u=new URL(e.name);known=/(^|\.)video\.taobao\.com$/i.test(u.hostname)&&/^\/play\//i.test(u.pathname)}catch{}
  return media(e.name,{trusted:known||e.initiatorType==='video',type:e.contentType||'',source:'network'});
 }
 function refreshMediaPage(){
  if(seenPage!==location.href){seenPage=location.href;recentMedia.clear()}
 }
 try{
  const observer=new PerformanceObserver(list=>{
   if(!active)return;refreshMediaPage();
   for(const e of list.getEntries()){
    const m=observeMedia(e);if(!m)continue;
    recentMedia.delete(m.url);recentMedia.set(m.url,m);
    if(recentMedia.size>32)recentMedia.delete(recentMedia.keys().next().value);
   }
  });
  observer.observe({type:'resource',buffered:true});
 }catch{}
 function networkCandidates(){
  // 仅读取资源时间线中的媒体地址；不拦截请求、不读取媒体内容或解密。
  refreshMediaPage();
  let entries=[];try{entries=performance.getEntriesByType('resource').slice(-350).reverse()}catch{}
  const out=[];
  for(const m of [...recentMedia.values()].reverse().concat(entries.map(observeMedia).filter(Boolean))){
   if(out.some(x=>x.url===m.url))continue;
   out.push(m);if(out.length>=16)break;
  }
  return out;
 }
 function context(native,pageWide){
  const hovered=!pageWide&&last.page===location.href&&last.video?.isConnected?last.video:null;
  const all=hovered?[hovered]:pageVideos();
  const blocked=all.filter(protectedVideo),unprotected=all.filter(v=>!protectedVideo(v));
  if(blocked.length&&(!unprotected.length||hovered))return {items:[],preferred:null,protected:true,detected:true};
  const items=[];
  function add(m){if(m&&!items.some(x=>x.url===m.url))items.push(m)}
  if(native&&!blocked.length)add(media(native,{trusted:true,source:'native'}));
  for(const v of unprotected)for(const m of candidates(v))add(m);
  const exact=items.find(m=>m.kind==='direct'&&m.source==='native')||
    ((hovered||unprotected.length===1)&&items.find(m=>m.kind==='direct'&&m.source==='player'));
  if(!exact&&!blocked.length&&(pageWide||unprotected.length||String(native||'').startsWith('blob:'))){
   for(const m of networkCandidates())add(m);
  }
  return {items,preferred:exact||null,protected:false,detected:!!all.length||!!native||!!items.length};
 }
 let toastHost,timer;
 function toast(text,warning=false){
  clearTimeout(timer);toastHost?.remove();
  const host=document.createElement('div');host.style.cssText='all:initial!important;position:fixed!important;top:16px!important;right:20px!important;max-width:calc(100vw - 40px)!important;z-index:2147483647!important;pointer-events:none!important;display:block!important';
  const root=host.attachShadow({mode:'closed'}),style=document.createElement('style');
  style.textContent='.toast{display:flex;align-items:center;gap:10px;padding:12px 16px;background:white;color:#1f2937;border:1px solid #e4e7ec;border-radius:12px;box-shadow:0 6px 24px #0f172a21;font:500 13px/1.5 system-ui;max-width:360px;pointer-events:none}.icon{flex:none;border-radius:50%;width:24px;height:24px;display:grid;place-items:center;background:#e7f7ed;color:#13854f;font-weight:bold}.warning .icon{background:#fff4dd;color:#ad6800}.text{overflow-wrap:anywhere}';
  const card=document.createElement('div'),icon=document.createElement('span'),msg=document.createElement('span');
  card.className='toast'+(warning?' warning':'');card.setAttribute('role','status');icon.className='icon';icon.textContent=warning?'!':'✓';msg.className='text';msg.textContent=text;
  card.append(icon,msg);root.append(style,card);document.documentElement.append(host);toastHost=host;
  timer=setTimeout(()=>{host.remove();if(toastHost===host)toastHost=null},warning?3200:2000);
 }
 function typeName(m){return m.kind==='direct'?(m.ext?m.ext.toUpperCase()+' 视频':'视频文件'):m.kind==='hls'?'HLS 播放列表':'DASH 播放列表'}
 async function copy(url){
  try{await navigator.clipboard.writeText(url);toast('已复制视频地址')}
  catch{const t=document.createElement('textarea');t.value=url;t.readOnly=true;t.style='width:100%;height:70px';const card=pickerRoot?.querySelector('.body');if(card){card.append(t);t.select()}else toast('无法复制地址，请在视频列表中重试',true)}
 }
 let pickerHost,pickerRoot;
 function picker(result){
  pickerHost?.remove();
  const items=result?.items||[];
  if(!items.length){
   toast(result?.protected?'此视频使用加密或 DRM 保护，不支持下载。':result?.detected?'暂未检测到可下载的地址，请先播放几秒后重试。':'页面未检测到视频，请在播放器上右键。',true);return;
  }
  const host=document.createElement('div'),root=host.attachShadow({mode:'closed'}),style=document.createElement('style');
  style.textContent='dialog{box-sizing:border-box;border:1px solid #e1e9e5;border-radius:16px;background:white;color:#213b36;width:min(560px,90vw);max-height:75vh;padding:20px;font:14px/1.5 system-ui;box-shadow:0 12px 44px #14294533}dialog::backdrop{background:#122a2570}.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.head strong{font-size:17px}.row{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #e7eeeb}.detail{flex:1;min-width:0}.label{font-weight:650}.url{font-size:12px;color:#668078;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hint{font-size:12px;color:#697b76;margin:0 0 10px}button{font:600 12px/1.5 system-ui;padding:8px 11px;border:1px solid #d5e5df;border-radius:8px;background:#f2f7f5;color:#176c57;cursor:pointer;white-space:nowrap}button.primary{background:#08745c;color:white;border-color:#08745c}button:disabled{opacity:.5}textarea{box-sizing:border-box;border:1px solid #d5e5df;border-radius:8px;padding:8px}';
  const d=document.createElement('dialog'),head=document.createElement('div'),title=document.createElement('strong'),close=document.createElement('button'),body=document.createElement('div'),hint=document.createElement('p');
  head.className='head';title.textContent='检测到的视频';close.textContent='关闭';close.onclick=()=>d.close();head.append(title,close);
  body.className='body';hint.className='hint';hint.textContent=items.some(m=>m.source==='network')?'包含页面已请求的媒体地址，请确认要下载的视频。':'请选择视频资源。';
  body.append(hint);
  for(const m of items){
   const row=document.createElement('div'),detail=document.createElement('div'),label=document.createElement('div'),url=document.createElement('div'),button=document.createElement('button'),copyButton=document.createElement('button');
   row.className='row';detail.className='detail';label.className='label';label.textContent=typeName(m)+(m.source==='network'?' · 页面请求':'');url.className='url';url.textContent=m.url;url.title=m.url;detail.append(label,url);
   copyButton.textContent='复制地址';copyButton.onclick=()=>copy(m.url);
   row.append(detail,copyButton);
   if(m.kind==='direct'||m.kind==='hls'){
    button.className='primary';button.textContent=m.kind==='hls'?'下载流媒体':'下载';
    button.onclick=async()=>{
     button.disabled=true;
     try{const r=await chrome.runtime.sendMessage({type:'videoSave',media:m});if(!r?.ok)throw Error(r?.error||'下载失败');if(m.kind==='direct')toast('已开始下载视频');}
     catch(e){if(!/cancel|取消/i.test(e?.message||''))toast(e.message+'，可复制地址后重试。',true)}finally{button.disabled=false}
    };
    row.append(button);
   }
   body.append(row);
  }
  d.append(head,body);d.onclose=()=>{host.remove();if(pickerHost===host){pickerHost=null;pickerRoot=null}};
  root.append(style,d);document.documentElement.append(host);pickerHost=host;pickerRoot=root;d.showModal();
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(!msg?.action?.startsWith('video'))return;
  const handle=()=>{
   if(!active){reply(undefined);return}
   if(msg.action==='videoContext')reply(context(msg.src,!!msg.pageWide));
   else if(msg.action==='videoHas')reply({detected:!!pageVideos().length});
   else if(msg.action==='videoPicker'){picker(msg.result);reply({ok:true})}
   else if(msg.action==='videoToast'){toast(msg.text,msg.warning);reply({ok:true})}
  };
  if(inFrame&&pendingScope){pendingScope.then(handle);return true}
  handle();
 });
})();
