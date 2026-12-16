(()=>{
function original(src){
 const u=new URL(src);
 if(!/(^|\.)(alicdn\.com|taobaocdn\.com)$/i.test(u.hostname))return src;
 const path=u.pathname.replace(/(\.(?:jpe?g|png|webp|gif|avif))(?:(?:_(?:\d{1,5}x\d{0,5}|x\d{1,5})(?:xz|xc|c|z)?(?:q\d{1,3})?(?:s\d{1,3})?|_q\d{1,3})\.(?:jpe?g|png|webp|avif)|_\.(?:webp|avif))+$/i,'$1');
 if(path===u.pathname)return src;
 u.pathname=path;
 return u.href;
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
     const sets=(el.srcset||"").split(",").map(s=>s.trim().match(/^(\S+)\s+([\d.]+)[wx]$/)).filter(Boolean).sort((a,b)=>b[2]-a[2]);
     const big=el.dataset.zoomImage||el.dataset.largeImage||el.dataset.big||el.dataset.original||sets[0]?.[1]||el.dataset.src;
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
 window.addEventListener('pointerdown',e=>{if(e.button===2)previewAtPointer(e);},true);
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
function note(msg,url){
 const d=panel();d.append(msg);
 if(url){const t=document.createElement("textarea");t.value=url;t.readOnly=true;d.append(t);t.select()}
 else setTimeout(()=>d.close(),2500);
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.action==="getProductPreview"){reply(active&&shopPlatform(location.hostname)?readProductPreview():{});return;}
 if(msg.action==="getProductContext"){reply(active&&shopPlatform(location.hostname)&&lastProductContext.page===location.href?lastProductContext:{});return;}
 if(!active)return;
 reply(handle(msg.action,msg.src,msg.error));
});
function copyText(url,success){
   const t=document.createElement("textarea");t.value=url;t.style="position:fixed;left:-9999px";document.documentElement.append(t);
   t.select();let ok=false;try{ok=document.execCommand("copy")}catch{}t.remove();
   if(ok)note(success);else note("请按 Ctrl+C 复制",url);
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
   copyText(url,"已复制图片地址");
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
 if(action!=="hd")return url;
 return original(large)!==large ? original(large) : original(url)!==url ? original(url) : large;
}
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
