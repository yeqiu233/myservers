const defaults=()=>({mode:'allow',allow:['taobao.com','tmall.com','tmall.hk','jd.com','1688.com','yangkeduo.com','pinduoduo.com','jd.hk','tb.cn','suning.com','haohuo.jinritemai.com','shop.douyin.com','alicdn.com','360buyimg.com'].map(host=>({host,on:true})),deny:[]});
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


// 独立电商平台规则：图片白名单不等于商品 ID 白名单。
const SHOP_DOMAINS={
  "taobao": [
    "taobao.com",
    "tmall.com",
    "tmall.hk",
    "tb.cn"
  ],
  "jd": [
    "jd.com",
    "jd.hk",
    "jingdong.com"
  ],
  "alibaba": [
    "1688.com"
  ],
  "pdd": [
    "yangkeduo.com",
    "pinduoduo.com"
  ],
  "suning": [
    "suning.com"
  ],
  "douyin": [
    "haohuo.jinritemai.com",
    "shop.douyin.com",
    "www.jinritemai.com"
  ]
};
const PRODUCT_KEYS={
  "taobao": [
    "itemid",
    "productid",
    "auctionid"
  ],
  "jd": [
    "skuid",
    "sku",
    "wareid",
    "productid",
    "itemid"
  ],
  "alibaba": [
    "offerid",
    "itemid",
    "productid"
  ],
  "pdd": [
    "goodsid",
    "itemid",
    "productid"
  ],
  "suning": [
    "cmmdtycode",
    "productid",
    "skuid",
    "sku"
  ],
  "douyin": [
    "productid",
    "goodsid",
    "itemid"
  ]
};
const NESTED_KEYS=["url","target","targeturl","redirect","redirecturl","to","jump","jumpurl","link","dest","destination","u","q","a","alitrackid","materialurl","tu"];
function hostMatches(host,domain){return host===domain||host.endsWith('.'+domain)}
function shopPlatform(host){
 const h=String(host||'').toLowerCase().replace(/\.$/,'');
 for(const [platform,domains] of Object.entries(SHOP_DOMAINS))if(domains.some(d=>hostMatches(h,d)))return platform;
 return '';
}
function productMenuPatterns(s){
 const domains=Object.values(SHOP_DOMAINS).flat();
 if(s.mode!=='allow')return domains.map(d=>'*://*.'+d+'/*');
 const result=new Set();
 for(const rule of s.allow.filter(r=>r.on))for(const d of domains){
  if(hostMatches(rule.host,d))result.add('*://*.'+rule.host+'/*');
  else if(hostMatches(d,rule.host))result.add('*://*.'+d+'/*');
 }
 return [...result];
}
function validProductId(value){return /^\d{6,30}$/.test(String(value??'').trim())}
function normalizeProductKey(key){return String(key).toLowerCase().replace(/[_-]/g,'')}
function decodeProductValue(value){try{return decodeURIComponent(String(value).replace(/\+/g,' '))}catch{return String(value)}}
function splitProductUrl(input){
 const m=String(input).match(/^(?:https?:)?\/\/([a-z0-9.-]+)(?::\d+)?(\/[^?#]*)?(?:\?([^#]*))?(?:#(.*))?$/i);
 return m?{host:m[1].toLowerCase().replace(/\.$/,''),path:m[2]||'/',query:m[3]||'',hash:m[4]||''}:null;
}
function productRoute(u,platform){
 const p=u.path.toLowerCase(),h=u.host;
 if(platform==='taobao')return /\/(?:item|detail|product|auction)(?:[/.]|$)/i.test(p)||/(^|\.)(?:item|detail|simba|s\.click|uland)\./i.test(h)||/^\/cc_im\/?$/.test(p);
 if(platform==='jd')return /(^|\.)(?:item|item\.m)\.(?:jd\.com|jd\.hk|jingdong\.com)$/.test(h)||/\/(?:product|item|ware|detail)(?:[/.]|$)/i.test(p);
 if(platform==='alibaba')return /\/(?:offer|item|product|detail)(?:[/.]|$)/i.test(p);
 if(platform==='pdd')return /\/(?:goods|goods_detail|product|item|detail)(?:[/.]|$)/i.test(p);
 if(platform==='suning')return /^product\./.test(h)||/\/(?:product|item|detail)(?:[/.]|$)/i.test(p);
 if(platform==='douyin')return /\/(?:product|goods|item\d*|detail)(?:[/.]|$)/i.test(p);
 return false;
}
function productPathId(u,platform){
 const p=u.path,h=u.host;
 let m;
 if(platform==='jd'){
  if(/(^|\.)item(?:\.m)?\.(?:jd\.com|jd\.hk|jingdong\.com)$/.test(h))m=p.match(/^\/(?:product\/)?(\d{6,30})\.html?\/?$/i);
  if(!m)m=p.match(/\/(?:product|item|ware)\/(\d{6,30})(?:\.html?)?\/?$/i);
 }else if(platform==='alibaba')m=p.match(/\/offer\/(\d{6,30})(?:\.html?)?\/?$/i);
 else if(platform==='suning'&&/^product\./.test(h))m=p.match(/^\/(?:\d+\/)?(\d{6,30})\.html?\/?$/i);
 else m=p.match(/\/(?:item|detail|product|goods)\/?(\d{6,30})(?:\.html?)?\/?$/i);
 return m&&validProductId(m[1])?m[1]:'';
}
function productQueryEntries(query){
 return String(query||'').replace(/^[?#]/,'').split('&').filter(Boolean).map(pair=>{const n=pair.indexOf('=');return n<0?[normalizeProductKey(decodeProductValue(pair)),'']:[normalizeProductKey(decodeProductValue(pair.slice(0,n))),decodeProductValue(pair.slice(n+1))]});
}
function parseProductQuery(query,platform,allowGeneric,depth,seen){
 const pairs=productQueryEntries(query);
 if(platform){
  for(const key of PRODUCT_KEYS[platform])for(const [k,v] of pairs)if(k===key&&validProductId(v))return v.trim();
  if(allowGeneric)for(const [k,v] of pairs)if(k==='id'&&validProductId(v))return v.trim();
 }
 for(const [k,v] of pairs){
  if(!NESTED_KEYS.includes(k))continue;
  const id=parseProductValue(v,depth+1,platform,seen);
  if(id)return id;
 }
 return '';
}
function parseProductValue(input,depth=0,inherited='',seen=new Set()){
 if(input==null||depth>6)return '';
 let value=String(input).trim().replace(/&amp;/gi,'&');
 for(let i=0;i<4&&value&&!seen.has(value);i++){
  seen.add(value);
  const u=splitProductUrl(value);
  if(u){
   const platform=shopPlatform(u.host),route=platform&&productRoute(u,platform);
   if(platform){
    const pathId=productPathId(u,platform);
    if(pathId)return pathId;
   }
   const id=parseProductQuery(u.query,platform,route,depth,seen);
   if(id)return id;
   if(platform&&u.hash){
    const n=u.hash.indexOf('?'),hashRoute=n>=0?u.hash.slice(0,n):'';
    const hashId=parseProductQuery(n>=0?u.hash.slice(n+1):u.hash,platform,route||productRoute({...u,path:hashRoute},platform),depth,seen);
    if(hashId)return hashId;
   }
   return '';
  }else if(!/^[a-z][a-z0-9+.-]*:/i.test(value)&&!value.startsWith('//')){
   if(inherited&&/^(?:[?#])?[\w%-]+=/.test(value)){
    const id=parseProductQuery(value,inherited,false,depth,seen);
    if(id)return id;
   }
  }else if(!/%[0-9a-f]{2}/i.test(value))return '';
  let decoded;try{decoded=decodeURIComponent(value)}catch{break}
  if(decoded===value)break;
  value=decoded;
 }
 return '';
}
function parseProductId(...values){
 for(const value of values){const id=parseProductValue(value);if(id)return id}
 return '';
}
