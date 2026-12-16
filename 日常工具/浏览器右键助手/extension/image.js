(()=>{
// 优先取得网站实际提供的大图，对于已知 CDN 的缩放 URL 恢复原图路径。
function original(src){
 const u=new URL(src),host=u.hostname;
 const ali=/(^|\.)(alicdn\.com|taobaocdn\.com|aliyuncs\.com)$/i.test(host);
 const jd=/(^|\.)360buyimg\.com$/i.test(host);
 if(!ali&&!jd)return src;
 // 不改写签名或临时授权地址，避免签名失效；此时使用页面提供的大图地址。
 const signed=[...u.searchParams.keys()].some(k=>/^(?:signature|sign|ossaccesskeyid|expires|auth_key|token|x-amz-[\w-]+|x-oss-(?!process$)[\w-]+)$/i.test(k));
 if(signed)return src;
 let changed=false;
 if(ali){
   const path=u.pathname.replace(/(\.(?:jpe?g|png|webp|gif|avif))(?:(?:_(?:\d{1,5}x\d{0,5}|x\d{1,5})(?:xz|xc|c|z)?(?:q\d{1,3})?(?:s\d{1,3})?|_+q\d{1,3})\.(?:jpe?g|png|webp|avif)|_\.(?:webp|avif))+$/i,'$1');
   if(path!==u.pathname){u.pathname=path;changed=true}
   // 仅移除纯缩放、质量、格式处理；保留含裁剪、水印等其他处理方式的请求。
   const process=u.searchParams.get('x-oss-process');
   if(process&&/^image(?:\/(?:resize|quality|format)(?:,[^/]*)?)+$/i.test(process)){
     u.searchParams.delete('x-oss-process');changed=true;
   }
 }else if(jd){
   // 京东常见 JFS 尺寸路径：优先站点提供的最大图，而非列表缩略图。
   const path=u.pathname.replace(/^\/n[012347]\/(?:s(\d{1,5})x(\d{1,5})_)?(jfs\/)/i,(match,w,h,jfs)=>Math.max(Number(w)||0,Number(h)||0)>800?match:'/n0/'+jfs);
   if(path!==u.pathname){u.pathname=path;changed=true}
 }
 return changed?u.href:src;
}
function bestOriginal(url,large){
 return original(large&&large!==url?large:url);
}
let hits=[],active=true;
let lastProductContext={link:'',id:'',page:''};
let productPreview={id:'',page:''},lastPreviewKey='';
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&changes.sites){
  active=enabled(changes.sites.newValue||defaults(),location.href);
  if(!active){hits=[];lastProductContext={link:'',id:'',page:''};productPreview={id:'',page:''};lastPreviewKey='';}
  else if(shopPlatform(location.hostname))publishProductPreview(readProductPreview(),true);
 }
});
function absolute(s){
 if(!s||!s.trim())return "";
 try{const u=new URL(s,document.baseURI);return /^https?:$/.test(u.protocol)?u.href:""}catch{return ""}
}
function collect(x,y){
 const list=[];
 function add(src,large){
   const url=absolute(src);
   if(url&&!list.some(i=>i.url===url))list.push({url,large:absolute(large)||url});
 }
 for(const el of document.elementsFromPoint(x,y)){
   if(el instanceof HTMLImageElement){
     const src=el.currentSrc||el.src;
     const data=el.dataset||{};
     const sets=(el.srcset||data.srcset||data.lazySrcset||"").split(",").map(s=>s.trim().match(/^(\S+)\s+([\d.]+)[wx]$/)).filter(Boolean).sort((a,b)=>Number(b[2])-Number(a[2]));
     const big=[data.zoomImage,data.largeImage,data.big,data.original,data.originalSrc,data.fullSrc,data.hiResSrc,data.origin,sets[0]?.[1],(!absolute(src)||el.naturalWidth<=50)?data.src:null].find(v=>absolute(v));

     add(src||big,big);
     if(!absolute(src))add(big);
   }
   for(const m of getComputedStyle(el).backgroundImage.matchAll(/url\("([^"]+)"\)/g))add(m[1]);
 }
 return list;
}
function domProductId(path,platform){
 const attrs={
  taobao:['data-item-id','data-itemid','data-item_id','data-product-id','data-productid','data-product_id','data-auction-id','data-auctionid'],
  jd:['data-sku','data-skuid','data-sku-id','data-sku_id','data-ware-id','data-wareid','data-product-id','data-item-id'],
  alibaba:['data-offer-id','data-offerid','data-offer_id','data-item-id','data-product-id'],
  pdd:['data-goods-id','data-goodsid','data-goods_id','data-product-id','data-item-id'],
  suning:['data-cmmdty-code','data-cmmdtycode','data-product-id','data-sku-id','data-skuid'],
  douyin:['data-product-id','data-productid','data-product_id','data-goods-id','data-goodsid']
 };
 for(const node of path){
  if(!(node instanceof Element)||node===document.body||node===document.documentElement)continue;
  for(const name of attrs[platform]||[]){
   const value=node.getAttribute(name);
   if(validProductId(value))return String(value).trim();
  }
  const cls=typeof node.className==='string'?node.className:'';
  if(/(?:item|product|goods|auction|offer|sku)/i.test(cls)||node.getAttribute('data-type')==='item'){
   const value=node.getAttribute('data-id');
   if(validProductId(value))return String(value).trim();
   const links=[...node.querySelectorAll('a[href]')];
   if(links.length>0&&links.length<=12){
    const ids=[...new Set(links.map(a=>parseProductId(a.href)).filter(Boolean))];
    if(ids.length===1)return ids[0];
   }
  }
 }
 return '';
}
function productContext(e){
 const platform=shopPlatform(location.hostname);
 if(!platform)return {link:'',id:'',page:''};
 const path=e.composedPath();
 const anchor=path.find(node=>node instanceof HTMLAnchorElement&&node.href);
 const link=anchor?.href||'';
 const id=parseProductId(link)||domProductId(path,platform);
 return {link,id,page:location.href};
}
function readProductPreview(){
 return productPreview.page===location.href?productPreview:{id:parseProductId(location.href),page:location.href};
}
function publishProductPreview(context,force=false){
 if(!active||!shopPlatform(location.hostname))return;
 const page=location.href,id=context.id||parseProductId(page);
 productPreview={id,page};
 const key=page+'\n'+id;
 if(!force&&key===lastPreviewKey)return;
 lastPreviewKey=key;
 chrome.runtime.sendMessage({type:'productPreview',id,page}).then(result=>{
   if(!result?.ok&&lastPreviewKey===key)lastPreviewKey='';
 }).catch(()=>{if(lastPreviewKey===key)lastPreviewKey='';});
}
function previewAtPointer(e){
 if(!active)return;
 publishProductPreview(productContext(e));
}
// 在进入商品卡片时预更新原生菜单；不在每个 mousemove 中遍历 DOM。
if(shopPlatform(location.hostname)){
 window.addEventListener('pointerover',previewAtPointer,true);
 window.addEventListener('pointerdown',e=>{
   if(!active||e.button!==2)return;
   // 视频播放器的捕获监听可能阻止后续 contextmenu；提前保留本次卡片上下文。
   lastProductContext=productContext(e);
   publishProductPreview(lastProductContext);
 },true);
 publishProductPreview(readProductPreview());
 // 初次加载和 BFCache 恢复时同步详情页的 ID。
 window.addEventListener('pageshow',()=>publishProductPreview(readProductPreview(),true));
}
function panel(){
 const host=document.createElement("div");
 const root=host.attachShadow({mode:"closed"});
 const style=document.createElement("style");
 style.textContent="dialog{background:#fff;color:#182940;border:0;border-radius:16px;padding:22px;width:min(480px,80vw);max-height:75vh;font:15px system-ui}dialog::backdrop{background:#14294577}button{float:right;border:none;padding:6px 12px;border-radius:6px;cursor:pointer}a{display:flex;gap:14px;align-items:center;color:#065caa;text-decoration:none;padding:12px 0;border-bottom:1px solid #ddd;overflow-wrap:anywhere}img{width:88px;height:80px;object-fit:contain;background:#f3f5f8}textarea{width:95%;height:90px}";
 const d=document.createElement("dialog"),close=document.createElement("button");
 close.textContent="关闭";close.onclick=()=>d.close();d.onclose=()=>host.remove();
 root.append(style,d);d.append(close);document.documentElement.append(host);d.showModal();return d;
}
// 非阻塞提示：独立 Shadow DOM、点击穿透、不抢焦点，连续操作只保留最新一条。
let toastHost=null,toastTimer=null;
function toast(msg,kind='success'){
 clearTimeout(toastTimer);
 toastHost?.remove();
 const host=document.createElement('div');
 host.style.cssText='all:initial!important;position:fixed!important;top:16px!important;right:20px!important;max-width:calc(100vw - 40px)!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;';
 const root=host.attachShadow({mode:'closed'});
 const style=document.createElement('style');
 style.textContent=`
 :host{color-scheme:light}
 .toast{box-sizing:border-box;display:flex;align-items:center;gap:10px;max-width:min(380px,calc(100vw - 40px));padding:12px 16px 12px 12px;background:#fff;color:#1f2937;border:1px solid #e4e7ec;border-radius:12px;box-shadow:0 6px 24px rgba(15,23,42,.13),0 1px 4px rgba(15,23,42,.06);font:500 13px/1.5 system-ui,-apple-system,"Microsoft YaHei",sans-serif;pointer-events:none;animation:enter .18s ease-out both}
 .icon{flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:#e7f7ed;color:#13854f;font:700 16px/1 system-ui,sans-serif}
 .warn .icon{background:#fff4dd;color:#ad6800}
 .message{min-width:0;overflow-wrap:anywhere}
 .leaving{animation:leave .16s ease-in both}
 @keyframes enter{from{opacity:0;transform:translateY(-7px)}to{opacity:1;transform:translateY(0)}}
 @keyframes leave{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-5px)}}
 @media(prefers-reduced-motion:reduce){.toast,.leaving{animation:none}}
 `;
 const card=document.createElement('div'),icon=document.createElement('span'),message=document.createElement('span');
 card.className='toast'+(kind==='warning'?' warn':'');
 card.setAttribute('role','status');
 card.setAttribute('aria-live','polite');
 icon.className='icon';icon.setAttribute('aria-hidden','true');icon.textContent=kind==='warning'?'!':'✓';
 message.className='message';
 card.append(icon,message);root.append(style,card);document.documentElement.append(host);
 message.textContent=msg;
 toastHost=host;
 toastTimer=setTimeout(()=>{
   card.classList.add('leaving');
   toastTimer=setTimeout(()=>{host.remove();if(toastHost===host)toastHost=null;},160);
 },kind==='warning'?3200:1800);
}
function note(msg,url){
 if(!url){toast(msg,'warning');return;}
 const d=panel();d.append(msg);
 const t=document.createElement('textarea');t.value=url;t.readOnly=true;d.append(t);t.select();
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.type==="downloadNamePrompt"||msg.action?.startsWith("video"))return;
 if(msg.action==="getProductPreview"){reply(active&&shopPlatform(location.hostname)?readProductPreview():{});return;}
 if(msg.action==="getProductContext"){reply(active&&shopPlatform(location.hostname)&&lastProductContext.page===location.href?lastProductContext:{});return;}
 if(!active)return;
 reply(handle(msg.action,msg.src,msg.error));
});
async function copyText(url,success){
 // 优先使用剪贴板 API，成功时不移动焦点或改变页面选区。
 try{
   if(navigator.clipboard?.writeText){
     await navigator.clipboard.writeText(url);
     toast(success);return;
   }
 }catch{}
 // 兼容 HTTP 页面及剪贴板 API 受限的情况。
 const focused=document.activeElement,selection=window.getSelection?.(),ranges=[];
 if(selection)for(let i=0;i<selection.rangeCount;i++)ranges.push(selection.getRangeAt(i).cloneRange());
 let fieldSelection=null;
 try{if(typeof focused?.selectionStart==='number')fieldSelection=[focused.selectionStart,focused.selectionEnd,focused.selectionDirection];}catch{}
 const t=document.createElement("textarea");t.value=url;t.style="position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
 t.readOnly=true;t.tabIndex=-1;document.documentElement.append(t);
 let ok=false;
 try{t.focus({preventScroll:true});t.select();ok=document.execCommand("copy")}catch{}
 finally{
   t.remove();
   try{
     if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
     if(fieldSelection)focused.setSelectionRange(...fieldSelection);
     else if(selection){selection.removeAllRanges();for(const range of ranges)selection.addRange(range);}
   }catch{}
 }
 if(ok)toast(success);else note("请按 Ctrl+C 复制",url);
}
function handle(action,src,error){
 if(action==="product"&&!shopPlatform(location.hostname))return null;
 if(action==="product"&&validProductId(src)){copyText(src,"已复制商品 ID："+src);return null}
 if(error){note(error);return null}
 const native=absolute(src);
 const first=hits.find(i=>i.url===native)||(native?{url:native,large:native}:hits[0]);
 if(!first){note("这里没有找到可打开的网络图片，请换个位置右键。");return null}
 const {url,large}=first;
 if(action==="copy"){
   copyText(bestOriginal(url,large),"已复制高清原图地址");
   return null;
 }
 if(action==="layers"){
   const d=panel();d.append("点击图片，在新标签页打开");
   for(const u of new Set([...hits.flatMap(i=>[i.url,original(i.url),i.large,original(i.large)]),url])){
     const a=document.createElement("a"),img=new Image();
     a.href=u;a.target="_blank";a.rel="noopener noreferrer";img.src=u;
     a.append(img,new URL(u).pathname.split("/").pop().slice(0,65)||"打开图片");d.append(a);
   }
   return null;
 }
 if(action==="hd"||action==="save")return bestOriginal(url,large);
 return url;
}
window.addEventListener("pointerdown",e=>{if(active&&e.button===2)hits=collect(e.clientX,e.clientY)},true);
window.addEventListener("contextmenu",e=>{
 if(!active)return;
 if(shopPlatform(location.hostname)){
   lastProductContext=productContext(e);
   publishProductPreview(lastProductContext);
 }
 hits=collect(e.clientX,e.clientY);
 if(e.shiftKey)e.stopImmediatePropagation();
},true);
})();
