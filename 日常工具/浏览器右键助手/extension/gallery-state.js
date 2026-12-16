// 仅在用户打开图片时，于点击位置附近读取页面已挂载的相册数据。
// Chrome 会序列化这个函数到 MAIN world，不能引用外部扩展变量。
function readImageGroupState(x,y,selected,known,expected){
 const norm=raw=>{
   if(typeof raw!=='string'||raw.length>4096||!raw.trim())return '';
   try{
    const u=new URL(raw,location.href);if(!/^https?:$/.test(u.protocol)||u.username||u.password)return '';
    // 只用于比较；返回时仍保留网页实际提供的地址。
    const ali=/(^|\.)(alicdn\.com|taobaocdn\.com|aliyuncs\.com)$/i.test(u.hostname);
    const jd=/(^|\.)360buyimg\.com$/i.test(u.hostname);
    if(ali){u.pathname=u.pathname.replace(/(\.(?:jpe?g|png|webp|gif|avif))(?:(?:_(?:\d{1,5}x\d{0,5}|x\d{1,5})(?:xz|xc|c|z)?(?:q\d{1,3})?(?:s\d{1,3})?|_+q\d{1,3})\.(?:jpe?g|png|webp|avif)|_\.(?:webp|avif))+$/i,'$1');u.searchParams.delete('x-oss-process')}
    if(jd)u.pathname=u.pathname.replace(/^\/n[012347]\/(?:s\d+x\d+_)?(jfs\/)/i,'/n0/$1');
    return u.host+u.pathname+u.search;
   }catch{return ''}
 };
 const target=norm(selected),knownKeys=(known||[]).map(norm).filter(Boolean);
 if(!target||!Number.isFinite(x)||!Number.isFinite(y))return [];
 const imageKey=/(?:image|img|pic|photo|picture|slide|gallery|album|thumb)/i;
 const collectionKey=/(?:^|[_-])(?:products|items|goods|offers|cards|results|auctions)(?:$|[_-])/i;
 const imageFile=/\.(?:jpe?g|png|webp|gif|avif|bmp|tiff?|heic|jxl)(?:$|[?#_])/i;
 const safeGet=(o,k)=>{try{return Object.getOwnPropertyDescriptor(o,k)?.value}catch{return undefined}};
 function candidateURL(v,depth=0){
  if(typeof v==='string'){
   if(!imageFile.test(v)||!/^(?:https?:\/\/|\/)/i.test(v))return '';
   try{const u=new URL(v,location.href);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}
  }
  if(!v||typeof v!=='object'||depth>1||Array.isArray(v))return '';
  const keys=['originalUrl','original','largeUrl','bigPic','bigImage','fullUrl','imageUrl','imgUrl','picUrl','pictureUrl','mainPic','image','img','pic','url','src','imagePath','picPath','photoUrl'];
  for(const key of keys){const result=candidateURL(safeGet(v,key),depth+1);if(result)return result}
  return '';
 }
 const attrs=['itemId','item_id','productId','product_id','goodsId','goods_id','offerId','auctionId','skuId'];
 let best=[],bestScore=-1,visits=0;
 const visited=new WeakSet();
 function consider(a,path,level){
   if(a.length<2||a.length>40||collectionKey.test(path.split('.').at(-1)||''))return;
   const itemIds=new Set();
   for(const v of a){if(v&&typeof v==='object')for(const k of attrs){const id=safeGet(v,k);if(typeof id==='number'||typeof id==='string'&&id)itemIds.add(String(id));}}
   if(itemIds.size>1)return;
   const strong=imageKey.test(path);
   // 弱命名的数据只接受明确分页数量且全部是图片字符串，避免把商品列表当成轮播。
   if(!strong&&(!expected||a.length!==expected||!a.every(v=>typeof v==='string')))return;
   const urls=[],seen=new Set();
   for(const v of a){const u=candidateURL(v);if(!u)continue;const k=norm(u);if(k&&!seen.has(k)){seen.add(k);urls.push(u)}}
   if(urls.length<2||!seen.has(target)||!knownKeys.every(k=>seen.has(k)))return;
   if(expected>=2&&urls.length!==expected)return;
   // 数组里大部分元素必须真的是图片，避免把其他结构误认成图片集合。
   if(urls.length/a.length<0.6)return;
   const score=(expected&&urls.length===expected?1000:0)+(strong?100:0)+urls.length*2-level;
   if(score>bestScore){bestScore=score;best=urls}
 }
 function scan(v,path,depth=0){
   if(!v||typeof v!=='object'||depth>5||visits++>1600||visited.has(v))return;
   if(typeof Node!=='undefined'&&v instanceof Node)return;
   visited.add(v);
   if(Array.isArray(v)){
     consider(v,path,depth);
     if(v.length<=16&&!collectionKey.test(path.split('.').at(-1)||''))for(const [i,item] of v.entries())scan(item,path+'.'+i,depth+1);
     return;
   }
   let keys;try{keys=Object.keys(v).slice(0,100)}catch{return}
   for(const k of keys.sort((a,b)=>Number(imageKey.test(b))-Number(imageKey.test(a)))){
     if(/^(?:children|owner|return|alternate|stateNode|_owner|ref|element|parent|root|store|dispatch|context|container|document)$/i.test(k)||collectionKey.test(k))continue;
     const val=safeGet(v,k);if(val&&typeof val==='object')scan(val,path+'.'+k,depth+1);
     else if(typeof val==='string'&&imageKey.test(k)&&val.length<100000&&/^\s*\[/.test(val))try{scan(JSON.parse(val),path+'.'+k,depth+1)}catch{}
   }
 }
 let elements=[];try{elements=document.elementsFromPoint(x,y)}catch{return []}
 const processed=new Set();
 // 最多检查点击位置周边的两个层叠元素及各自八级祖先。
 for(const el of elements.slice(0,3)){
  for(let node=el,depth=0;node&&depth<9&&node!==document.body&&node!==document.documentElement;node=node.parentElement,depth++){
   if(processed.has(node))continue;processed.add(node);
   const cls=typeof node.className==='string'?node.className:'';
   if(/(?:search|result|product|goods)[-_ ]?(?:grid|list|results)/i.test(cls)||node.querySelectorAll?.('img').length>40)break;
   try{
    for(const name of node.getAttributeNames?.()||[]){
      if(!/^data-/i.test(name)||!imageKey.test(name))continue;
      const raw=node.getAttribute(name);if(raw&&raw.length<100000&&/^\s*\[/.test(raw))try{scan(JSON.parse(raw),name)}catch{}
    }
    for(const key of Object.getOwnPropertyNames(node)){
      if(key.startsWith('__reactProps$'))scan(safeGet(node,key),'props');
      else if(key.startsWith('__reactFiber$')||key.startsWith('__reactInternalInstance$')){
        let fiber=safeGet(node,key);
        for(let f=0;fiber&&f<7;f++,fiber=safeGet(fiber,'return')){
          const p=safeGet(fiber,'memoizedProps');scan(p,'props');
          const state=safeGet(fiber,'memoizedState');scan(state,'state');
        }
      }else if(key==='__vueParentComponent'||key==='__vue__'){
        const vue=safeGet(node,key);scan(safeGet(vue,'props')||safeGet(vue,'$props'),'props');scan(safeGet(vue,'setupState')||safeGet(vue,'$data'),'state');
      }
    }
   }catch{}
   if(expected>=2&&best.length===expected)return best;
   if(/(?:product|goods|auction|offer|item)[-_ ]?(?:card)|(?:card)[-_ ]?(?:item|box|container)/i.test(cls))break;
  }
 }
 return best;
}
