const defaults=()=>({mode:'allow',allow:['taobao.com','tmall.com','tmall.hk','jd.com','1688.com','yangkeduo.com','alicdn.com','360buyimg.com'].map(host=>({host,on:true})),deny:[]});
async function settings(){return (await chrome.storage.local.get('sites')).sites||defaults()}
function domain(value){
 const raw=value.trim().replace(/^\*\./,'');
 if(!raw||/\s/.test(raw)||(/^[\w+.-]+:\/\//.test(raw)&&!/^https?:\/\//i.test(raw)))return '';
 try{
 const u=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
 const h=u.hostname.replace(/\.$/,'');
 if(u.username||u.password||!h.includes('.')||h.length>253||!h.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)))return '';
 return h;
 }catch{return ''}
}
function enabled(s,url){
 if(!/^https?:\/\//i.test(url))return false;
 const h=new URL(url).hostname;
 if(s.mode==='all')return true;
 const hit=s[s.mode].some(r=>r.on&&(r.host===h||h.endsWith('.'+r.host)));
 return s.mode==='allow'?hit:!hit;
}
function patterns(s){
 return s[s.mode].filter(r=>r.on).map(r=>'*://'+(/^[\d.]+$/.test(r.host)?'':'*.')+r.host+'/*');
}

// 商品 ID 解析：只认商品 ID 字段，不把 s、skuId 等追踪/SKU 参数误认为商品 ID。
const PRODUCT_ID_KEYS=['id','itemid','item_id','item-id','productid','product_id','product-id','auctionid','auction_id','auction-id'];
const PRODUCT_NESTED_KEYS=new Set(['url','target','redirect','redirecturl','redirect_url','to','jump','jumpurl','jump_url','q','u','ali_trackid','a']);
function validProductId(value){return /^\d{6,20}$/.test(String(value??'').trim())}
function isTaobaoProductHost(host){
 const h=String(host||'').toLowerCase().replace(/\.$/,'');
 return ['taobao.com','tmall.com','tmall.hk','tb.cn'].some(d=>h===d||h.endsWith('.'+d));
}
function decodeProductCandidates(value){
 const out=[],seen=new Set();
 let current=String(value??'').trim();
 for(let i=0;i<4&&current&&!seen.has(current);i++){
  seen.add(current);out.push(current);
  try{
   const decoded=decodeURIComponent(current);
   if(decoded===current)break;
   current=decoded;
  }catch{break}
 }
 return out;
}
function parseProductQuery(query,trusted,depth,seen,allowGenericId=trusted){
 const raw=String(query||'').replace(/^[?#]/,'');
 if(!raw)return '';
 let params;
 try{params=new URLSearchParams(raw)}catch{return ''}
 if(trusted){
  for(const [key,value] of params.entries()){
   if(PRODUCT_ID_KEYS.includes(key.toLowerCase())&&(key.toLowerCase()!=='id'||allowGenericId)&&validProductId(value))return String(value).trim();
  }
 }
 for(const [key,value] of params.entries()){
  const k=key.toLowerCase();
  if(k==='skuid'||k==='sku_id'||k==='sku-id')continue;
  if(PRODUCT_NESTED_KEYS.has(k)||/(?:https?:|%3a|%2f|(?:^|[?&])id=)/i.test(value)){
   const id=parseProductIdValue(value,depth+1,trusted,seen);
   if(id)return id;
  }
 }
 return '';
}
function parseProductIdValue(input,depth=0,inheritedTrusted=false,seen=new Set()){
 if(input==null||depth>5)return '';
 for(const candidate of decodeProductCandidates(input)){
  if(!candidate||seen.has(candidate))continue;
  seen.add(candidate);
  let u=null;
  try{
   if(candidate.startsWith('//'))u=new URL('https:'+candidate);
   else u=new URL(candidate);
  }catch{}
  if(u){
   if(!/^https?:$/.test(u.protocol))continue;
   if(isTaobaoProductHost(u.hostname)){
    const productRoute=/\/(?:item|detail|product|auction)(?:[/.]|$)/i.test(u.pathname)||/(^|\.)(?:item|detail|simba|s\.click|uland)\./i.test(u.hostname)||/^\/cc_im\/?$/i.test(u.pathname);
    const id=parseProductQuery(u.search,true,depth+1,seen,productRoute);
    if(id)return id;
    const pathMatch=u.pathname.match(/\/(?:item|detail|product)\/?(\d{6,20})(?:\.html?)?\/?$/i);
    if(pathMatch&&validProductId(pathMatch[1]))return pathMatch[1];
    const hashId=parseProductQuery(u.hash.replace(/^#(?:[^?]*\?)?/,''),true,depth+1,seen,productRoute||/\b(?:item|detail|product)\b/i.test(u.hash));
    if(hashId)return hashId;
   }else{
    const id=parseProductQuery(u.search,false,depth+1,seen);
    if(id)return id;
   }
  }else{
   const id=parseProductQuery(candidate,inheritedTrusted,depth+1,seen);
   if(id)return id;
  }
 }
 return '';
}
function parseProductId(...values){
 for(const value of values){
  const id=parseProductIdValue(value,0,false,new Set());
  if(id)return id;
 }
 return '';
}
