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