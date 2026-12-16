(()=>{
const {original,bestOriginal}=ImageRightGallery;
let hits=[],active=true,lastGallery=null;
let lastProductContext={link:'',id:'',page:''};
let productPreview={id:'',page:''},lastPreviewKey='';
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&changes.sites){
  active=enabled(changes.sites.newValue||defaults(),location.href);
  if(!active){hits=[];lastGallery=null;lastProductContext={link:'',id:'',page:''};productPreview={id:'',page:''};lastPreviewKey='';}
  else if(shopPlatform(location.hostname))publishProductPreview(readProductPreview(),true);
 }
});
function absolute(s){
 if(!s||!s.trim())return "";
 try{const u=new URL(s,document.baseURI);return /^https?:$/.test(u.protocol)?u.href:""}catch{return ""}
}
function imageSources(el){
 const src=el.currentSrc||el.src;
 const data=el.dataset||{};
 const sets=(el.srcset||data.srcset||data.lazySrcset||"").split(",").map(s=>s.trim().match(/^(\S+)\s+([\d.]+)[wx]$/)).filter(Boolean).sort((a,b)=>Number(b[2])-Number(a[2]));
 const big=[data.zoomImage,data.largeImage,data.big,data.original,data.originalSrc,data.fullSrc,data.hiResSrc,data.origin,sets[0]?.[1],(!absolute(src)||el.naturalWidth<=50)?(data.lazySrc||data.src||data.lazyload||data.imgSrc):null].find(v=>absolute(v));
 return {src,big};
}
function collect(x,y){
 const list=[];
 function add(src,large){
   const url=absolute(src);
   if(url&&!list.some(i=>i.url===url))list.push({url,large:absolute(large)||url});
 }
 for(const el of document.elementsFromPoint(x,y)){
   if(el instanceof HTMLImageElement){
     const {src,big}=imageSources(el);
     add(src||big,big);
     if(!absolute(src))add(big);
   }
   for(const m of getComputedStyle(el).backgroundImage.matchAll(/url\("([^"]+)"\)/g))add(m[1]);
 }
 return list;
}
// 只在右键图片附近寻找同一轮播/相册，避免把搜索页的其他商品混入。
const galleryClass=/(?:swiper|slick|carousel|slider|slideshow|gallery|album|main[-_ ]?(?:pic|image)|(?:image|pic|photo)[-_ ]?(?:list|group|viewer|wrap|container)|thumb(?:nail)?[-_ ]?(?:list|wrap|group))/i;
const cardClass=/(?:product|goods|auction|offer|item)[-_ ]?(?:card|grid[-_ ]?item)|(?:card|product)[-_ ]?(?:item|box|container)/i;
const indicatorClass=/(?:pagination|indicator|dots|dot[-_ ]?(?:list|wrap|group|container|bar)|slick-dots)/i;
function nodeText(el){return [el?.className,el?.id,el?.getAttribute?.('aria-roledescription')].filter(v=>typeof v==='string').join(' ')}
function galleryIndicators(root){
 let count=0;
 for(const el of root.querySelectorAll('[class*="pagination" i],[class*="indicator" i],[class*="dot" i],[role="tablist"]')){
   if(!indicatorClass.test(nodeText(el))&&el.getAttribute?.('role')!=='tablist')continue;
   const children=[...el.children];
   if(children.length>=2&&children.length<=30&&children.every(n=>!/^(IMG|VIDEO|A)$/i.test(n.tagName)))count=Math.max(count,children.length);
 }
 return count;
}
function galleryImages(root,selected){
 const list=[];
 const add=(v,el)=>{
   const u=ImageRightGallery.url(v,document.baseURI);if(!u)return;
   const slide=el?.closest?.('[data-swiper-slide-index],[data-slick-index],[data-slide-index]');
   const raw=slide&&(slide.getAttribute('data-swiper-slide-index')??slide.getAttribute('data-slick-index')??slide.getAttribute('data-slide-index'));
   const order=raw!==null&&raw!==undefined&&/^\d+$/.test(raw)?Number(raw):null;
   if(el?.closest?.('.slick-cloned,.swiper-slide-duplicate')&&order===null)return;
   list.push({u,order});
 };
 const nodes=[root,...root.querySelectorAll('img,[data-src],[data-original],[data-image],[data-pic],[style*="background"],[class*="slide"],[role="tabpanel"]')].slice(0,160);
 for(const el of nodes){
   if(el instanceof HTMLImageElement){
     const {src,big}=imageSources(el),u=absolute(big)||absolute(src);
     if(!u)continue;
     const known=ImageRightGallery.indexOf([u],selected,document.baseURI)>=0;
     if(!known&&!big&&el.naturalWidth>0&&el.naturalHeight>0&&Math.max(el.naturalWidth,el.naturalHeight)<48)continue;
     if(!known&&/\.(?:svg|ico)(?:[?#]|$)/i.test(u))continue;
     add(u,el);continue;
   }
   if(el===root||/slide|image|pic|photo|thumb/i.test(nodeText(el))||el.getAttribute?.('role')==='tabpanel'){
     for(const name of ['data-original','data-src','data-image','data-pic','data-url']){
       const value=el.getAttribute?.(name);if(value&&/\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#_]|$)/i.test(value)){add(value,el);break}
     }
     try{for(const m of getComputedStyle(el).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g))add(m[1],el)}catch{}
   }
 }
 // 有显式滑块序号时还原原始顺序，避免无限循环克隆导致首张错位。
 if(list.length>1&&list.every(item=>item.order!==null))list.sort((a,b)=>a.order-b.order);
 return ImageRightGallery.unique(list.map(item=>item.u),document.baseURI);
}
function captureGallery(x,y){
 const selected=hits[0]&&bestOriginal(hits[0].url,hits[0].large);
 if(!selected)return {x,y,page:location.href,urls:[],expected:0};
 let best={x,y,page:location.href,urls:[selected],expected:0},explicit=false;
 try{
   const elements=document.elementsFromPoint(x,y);
   // 从本次实际图片或背景图所在元素向上找，不扫描整个页面。
   const start=elements.find(el=>el instanceof HTMLImageElement&&ImageRightGallery.indexOf([imageSources(el).big||imageSources(el).src],selected,document.baseURI)>=0)||elements.find(el=>el instanceof HTMLImageElement)||elements[0];
   for(let node=start,depth=0;node&&depth<10&&node!==document.body&&node!==document.documentElement;node=node.parentElement,depth++){
     if(!node.querySelectorAll)break;
     const cls=nodeText(node),isCard=cardClass.test(cls),marker=galleryClass.test(cls)||node.hasAttribute?.('data-gallery')||node.getAttribute?.('aria-roledescription')==='carousel';
     // 一旦到达商品卡片之外即停止；不允许大网格成为相册。
     if(/(?:search|result|product|goods)[-_ ]?(?:grid|list|results)/i.test(cls)&&!marker)break;
     if(node.children?.length>40||node.querySelectorAll('img').length>40)break;
     const expected=galleryIndicators(node);
     const siblings=depth===1&&node.children.length>=2&&node.children.length<=20&&[...node.children].every(child=>child instanceof HTMLImageElement||child.tagName==='PICTURE');
     if(!marker&&!expected&&!isCard&&!siblings)continue;
     const urls=galleryImages(node,selected);
     const found=ImageRightGallery.indexOf(urls,selected,document.baseURI)>=0;
     if(!found&&urls.length)continue;
     if(expected>best.expected)best.expected=expected;
     if(expected&&urls.length>expected)continue;
     const strong=marker||expected>=2||siblings;
     if(found&&urls.length>1&&(strong||isCard&&urls.length<=12)){
       // 内层 carousel-wrapper 可能没有分页控件，继续找紧邻有分页的容器。
       if(!explicit||strong&&urls.length>best.urls.length||expected&&urls.length===expected){
         best={x,y,page:location.href,urls,expected:expected||best.expected};explicit=strong;
       }
       if(expected&&urls.length===expected)return best;
     }
     if(isCard)break;
   }
 }catch{}
 return best;
}
function galleryResult(selected){
 const target=ImageRightGallery.url(selected,document.baseURI);
 if(!target)return null;
 const g=lastGallery;
 if(!g||g.page!==location.href)return {urls:[target],expected:0};
 const urls=ImageRightGallery.unique(g.urls,document.baseURI);
 if(ImageRightGallery.indexOf(urls,target,document.baseURI)<0)return {urls:[target],x:g.x,y:g.y,expected:g.expected||0};
 return {...g,urls};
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
 if(msg.action==="imageGroup"){reply(active?galleryResult(msg.src):null);return;}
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
window.addEventListener("pointerdown",e=>{if(active&&e.button===2){hits=collect(e.clientX,e.clientY);lastGallery=captureGallery(e.clientX,e.clientY)}},true);
window.addEventListener("contextmenu",e=>{
 if(!active)return;
 if(shopPlatform(location.hostname)){
   lastProductContext=productContext(e);
   publishProductPreview(lastProductContext);
 }
 hits=collect(e.clientX,e.clientY);lastGallery=captureGallery(e.clientX,e.clientY);
 if(e.shiftKey)e.stopImmediatePropagation();
},true);
})();
