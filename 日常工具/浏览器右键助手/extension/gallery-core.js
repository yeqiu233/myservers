// 图片地址与轮播数据共用原图规则。
const ImageRightGallery=(()=>{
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

function url(raw,base){
 if(typeof raw!=='string'||raw.length>4096||!raw.trim())return '';
 try{const u=new URL(raw,base);if(!/^https?:$/.test(u.protocol)||u.username||u.password)return '';u.hash='';return original(u.href)}catch{return ''}
}
function unique(values,base){
 const out=[],seen=new Set();
 for(const value of values||[]){
   const u=url(value,base);if(!u)continue;
   const k=u.replace(/^https?:/i,'');if(seen.has(k))continue;
   seen.add(k);out.push(u);if(out.length>=40)break;
 }
 return out;
}
function indexOf(values,selected,base){
 const key=url(selected,base).replace(/^https?:/i,'');
 return key?values.findIndex(v=>url(v,base).replace(/^https?:/i,'')===key):-1;
}
return {original,bestOriginal,url,unique,indexOf};
})();
