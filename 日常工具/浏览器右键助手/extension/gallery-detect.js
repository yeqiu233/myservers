// 以右键主图的实际显示区域为边界。套图必须由滑块结构或实际切换证实。
const ImageRightGalleryDetector=(()=>{
 const MAX=20;
 const grid=/(?:search|result|product|goods)[-_ ]?(?:grid|list|results)/i;
 const card=/(?:product|goods|auction|offer|item)[-_ ]?(?:card)|(?:card)[-_ ]?(?:item|box|container)/i;
 const text=n=>[n?.className,n?.id,n?.getAttribute?.('aria-label'),n?.getAttribute?.('title')].filter(x=>typeof x==='string').join(' ');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const rect=n=>{try{const r=n.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}}catch{return null}};
 const big=r=>r&&r.width>=90&&r.height>=90;
 const area=r=>r.width*r.height;
 function intersection(a,b){return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))}
 function similar(a,b,visible=true){
  return big(a)&&a.width>=b.width*.68&&a.height>=b.height*.68&&a.width<=b.width*1.35&&a.height<=b.height*1.35&&(!visible||intersection(a,b)>=area(b)*.65);
 }
 function shown(n){
   try{const s=getComputedStyle(n);return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity||1)>.02}catch{return false}
 }
 const canon=v=>ImageRightGallery.url(v,document.baseURI);
 const same=(a,b)=>!!a&&!!b&&ImageRightGallery.indexOf([a],b,document.baseURI)===0;
 const unique=a=>ImageRightGallery.unique(a,document.baseURI);
 const contains=(root,n)=>root===n||!!root?.contains?.(n);
 const alive=n=>!!n&&n.isConnected!==false;
 function within(r,x,y){return r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom}
 function query(n,s,limit=250){try{return [...n.querySelectorAll(s)].slice(0,limit)}catch{return []}}
 function points(x,y){try{return document.elementsFromPoint(x,y)}catch{return []}}
 function create(source){
   let busy=false,revision=0;
   // 用户真实移动时停止探测，以免和实际操作互相干扰。
   window.addEventListener('pointermove',e=>{if(e.isTrusted)revision++},true);
   function photo(n){
    let u='';try{u=canon(source(n))}catch{}
    return u&&!/\.(?:svg|ico)(?:[?#]|$)/i.test(u)?u:'';
   }
   function capture(x,y){
    const candidates=[];
    for(const n of points(x,y)){
      const box=rect(n),url=photo(n);
      if(url&&big(box)&&shown(n)&&!candidates.some(c=>same(c.url,url)))candidates.push({n,box,url});
    }
    return {page:location.href,x,y,candidates};
   }
   function rootsFor(n,box){
    const roots=[];
    for(let p=n.parentElement,i=0;p&&i<9&&p!==document.body&&p!==document.documentElement;p=p.parentElement,i++){
     if(grid.test(text(p)))break;
     const r=rect(p);
     const track=/(?:swiper[-_ ]?wrapper|slick[-_ ]?track|(?:slider|carousel|gallery)[-_ ]?(?:track|slides|wrapper))/i.test(text(p));
     if(big(r)&&(r.width>box.width*1.6||r.height>box.height*2.1)&&!track)break;
     if(query(p,'img',41).length>40)break;
     if(big(r)&&intersection(r,box)>=area(box)*.6)roots.push(p);
     if(card.test(text(p)))break;
    }
    return roots;
   }
   function read(root,box){
    // 取覆盖同一个主图区域的可见资源；角标、促销文字、喇叭等小图不可能符合尺寸。
    const sx=[.5,.35,.65],found=[];
    for(const x of sx){
     const px=box.left+box.width*x,py=box.top+box.height*.46;
     for(const n of points(px,py)){
      if(!contains(root,n)||!shown(n)||!similar(rect(n),box))continue;
      const u=photo(n);if(u){found.push(u);break}
     }
    }
    if(!found.length)return '';
    return found.find(v=>found.filter(u=>same(u,v)).length>=2)||found[0];
   }
   function dots(root,box){
    let best={count:0,index:-1};
    for(const n of query(root,'[class*="pagination" i],[class*="indicator" i],[class*="dot" i],[role="tablist"]')){
     if(!/pagination|indicator|dots|dot[-_ ]?(?:list|wrap|group|container|bar)/i.test(text(n))&&n.getAttribute?.('role')!=='tablist')continue;
     const children=[...n.children],r=rect(n);
     if(children.length<2||children.length>MAX||!r||r.height>Math.max(55,box.height*.22)||!within(box,r.left+r.width/2,r.top+r.height/2))continue;
     if(children.some(el=>{const b=rect(el);return !b||b.width>55||b.height>45||/^(A|IMG|VIDEO)$/i.test(el.tagName)}))continue;
     const index=children.findIndex(el=>/(?:active|current|selected)/i.test(text(el))||el.getAttribute?.('aria-selected')==='true'||el.getAttribute?.('aria-current')==='true');
     if(children.length>best.count)best={count:children.length,index};
    }
    return best;
   }
   function slide(n){
    return n?.hasAttribute?.('data-swiper-slide-index')||n?.hasAttribute?.('data-slick-index')||n?.hasAttribute?.('data-slide-index')||n?.getAttribute?.('aria-roledescription')==='slide'||/(?:swiper-slide(?!r)|slick-slide|carousel[-_ ]?(?:slide|item)|slider[-_ ]?(?:slide|item)|slide[-_ ]?item)/i.test(text(n));
   }
   function slidePhoto(n,box){
    // 每个明确的滑块仅取符合主图尺寸的一个资源，不扫描普通商品卡片。
    const values=[];
    for(const el of [n,...query(n,'img,[style*="background"],[data-src],[data-original]',80)]){
     const u=photo(el),b=rect(el);
     if(!u)continue;
     const intrinsic=el.naturalWidth>=Math.max(120,box.width*.8)&&el.naturalHeight>=Math.max(120,box.height*.8);
     if(similar(b,box,false)||(!big(b)&&intrinsic))values.push(u);
    }
    const urls=unique(values);return urls.length===1?urls[0]:'';
   }
   function staticSlides(roots,initial,box){
    for(const root of roots){
     const children=[...root.children];
     if(children.length<2||children.length>MAX+4||!children.every(slide))continue;
     const items=[];let valid=true;
     for(const n of children){
      const u=slidePhoto(n,box);
      if(!u){valid=false;break}
      const raw=n.getAttribute?.('data-swiper-slide-index')??n.getAttribute?.('data-slick-index')??n.getAttribute?.('data-slide-index');
      if(/slick-cloned|swiper-slide-duplicate/i.test(text(n)))continue;
      if(raw!=null&&Number(raw)<0)continue;
      items.push({u,i:raw!=null&&/^\d+$/.test(raw)?Number(raw):null});
     }
     if(!valid||items.length<2||items.length>MAX)continue;
     if(items.every(v=>v.i!==null)){
      items.sort((a,b)=>a.i-b.i);
      if(items.some((v,i)=>v.i!==i))continue; // 虚拟滑块只挂载中间一段时，不当作完整列表
     }
     const declared=Number(root.getAttribute?.('data-slide-count')||root.getAttribute?.('aria-setsize')||0);
     if(declared&&declared!==items.length)continue;
     const urls=unique(items.map(v=>v.u));
     if(urls.length===items.length&&urls.some(u=>same(u,initial)))return urls;
    }
    return [];
   }
   function navDirection(n,box){
    const iconText=query(n,'svg,use,i',5).map(el=>[el.className?.baseVal,el.getAttribute?.('href'),el.getAttribute?.('xlink:href'),el.getAttribute?.('data-icon'),el.getAttribute?.('aria-label')].filter(Boolean).join(' ')).join(' ');
    const label=text(n)+' '+iconText+' '+(n.textContent||'').trim().slice(0,10),r=rect(n);
    if(!r||r.width<7||r.height<7||r.width>Math.max(64,box.width*.32)||r.height>Math.max(64,box.height*.32)||n.tagName==='A'||n.hasAttribute?.('href'))return 0;
    const x=(r.left+r.width/2-box.left)/box.width,y=(r.top+r.height/2-box.top)/box.height;
    if(y<.12||y>.96||x<-.08||x>1.08)return 0;
    let direction=/(?:prev(?!iew)|previous|pre[-_ ]?(?:arrow|btn|button|control)|上一张|上一幅|上一页|向左|(?:arrow|chevron|caret|btn|button|control|switch)[-_ ]?left|left[-_ ]?(?:arrow|chevron|caret|btn|button|control|switch)|‹|❮|^\s*<\s*$)/i.test(label)?-1:/(?:next|下一张|下一幅|下一页|向右|(?:arrow|chevron|caret|btn|button|control|switch)[-_ ]?right|right[-_ ]?(?:arrow|chevron|caret|btn|button|control|switch)|›|❯|^\s*>\s*$)/i.test(label)?1:0;
    if(!direction&&/(?:arrow|slide[-_ ]?control|switch[-_ ]?(?:btn|button))/i.test(label)){if(x<.28)direction=-1;else if(x>.72)direction=1;}
    return direction===-1&&x<.4||direction===1&&x>.6?direction:0;
   }
   function controls(root,box){
    const pair={};
    for(const n of query(root,'button,[role="button"],[aria-label],[title],[class]',350)){
     const direction=navDirection(n,box);if(!direction)continue;
     // 优先有明确点击语义的外层按钮；不点击 SVG 内部的 path。
     if(/^(SVG|PATH|USE|IMG)$/i.test(n.tagName))continue;
     const semantic=n.tagName==='BUTTON'||n.getAttribute?.('role')==='button';
     const old=pair[direction];
     const visible=shown(n);if(!old||visible&&!old.visible||visible===old.visible&&semantic&&!old.semantic)pair[direction]={node:n,semantic,visible};
    }
    return pair;
   }
   function disabled(n){return n.disabled===true||n.getAttribute?.('aria-disabled')==='true'||/disabled/i.test(text(n))}
   function rotate(urls,initial,at){
    const i=urls.findIndex(u=>same(u,initial));
    if(i<0||at<0||at>=urls.length)return urls;
    const offset=(i-at+urls.length)%urls.length;
    return urls.slice(offset).concat(urls.slice(0,offset));
   }
   async function arrowProbe(root,box,initial,indicator,valid){
    const expected=indicator.count;
    async function step(dir,before){
     if(!valid())return {failed:true};
     const n=controls(root,box)[dir]?.node;
     if(!n)return {failed:true};
     if(disabled(n))return {boundary:true};
     if(!shown(n))return {failed:true};
     const b=rect(n),event=new MouseEvent('click',{bubbles:true,cancelable:true,composed:true,view:window,clientX:b.left+b.width/2,clientY:b.top+b.height/2,button:0});
     // 只点击已核实的轮播按钮。阻止可能包住它的商品链接默认跳转。
     if(n.closest?.('a[href]'))event.preventDefault();
     n.dispatchEvent(event);
     for(let i=0;i<11&&valid();i++){
      await wait(45);
      const now=read(root,box);
      if(now&&!same(now,before)){await wait(65);const stable=read(root,box);if(stable&&same(stable,now))return {url:stable}}
     }
     return {failed:true};
    }
    async function scan(dir){
     let current=initial,values=[];
     const limit=expected||12;
     for(let i=0;i<=limit&&valid();i++){
      const result=await step(dir,current);
      if(result.boundary)return {values,boundary:true,complete:false};
      if(!result.url)return {values,complete:false};
      current=result.url;
      if(same(current,initial))return {values,complete:true};
      if(values.some(v=>same(v,current)))return {values,complete:false};
      values.push(current);
      if(expected&&values.length+1===expected)return {values,complete:true};
      if(values.length>=MAX-1)break;
     }
     return {values,complete:false};
    }
    async function restore(dir,values){
     let current=read(root,box);
     if(same(current,initial))return true;
     for(let i=0;i<values.length&&valid()&&current;i++){
      const next=await step(dir,current);
      if(!next.url)return false;
      current=next.url;if(same(current,initial))return true;
     }
     return false;
    }
    const forward=await scan(1),restored=await restore(-1,forward.values);
    if(!restored)return [];
    if(forward.complete){
     const urls=[initial,...forward.values];
     return urls.length>1&&(!expected||urls.length===expected)?rotate(urls,initial,indicator.index):[];
    }
    if(!forward.boundary)return [];
    const backward=await scan(-1),restoredAgain=await restore(1,backward.values);
    if(!restoredAgain)return [];
    const urls=[...backward.values].reverse().concat(initial,forward.values);
    const result=unique(urls);
    return (backward.boundary||expected&&result.length===expected)&&result.length===urls.length&&(!expected||result.length===expected)?result:[];
   }
   async function hoverProbe(root,box,initial,snapshot,expected,valid){
    let last=null;
    async function sample(x,y){
     if(!valid()||!within(box,x,y))return '';
     const n=points(x,y).find(el=>contains(root,el));
     if(!n)return '';
     const init={bubbles:true,cancelable:true,composed:true,view:window,clientX:x,clientY:y,buttons:0,pointerId:1,pointerType:'mouse',isPrimary:true};
     if(n!==last){
      if(last&&alive(last)){
       last.dispatchEvent(new MouseEvent('mouseout',{...init,relatedTarget:n}));
       if(typeof PointerEvent!=='undefined')last.dispatchEvent(new PointerEvent('pointerout',{...init,relatedTarget:n}));
      }
      n.dispatchEvent(new MouseEvent('mouseover',{...init,relatedTarget:last}));
      if(typeof PointerEvent!=='undefined')n.dispatchEvent(new PointerEvent('pointerover',{...init,relatedTarget:last}));
      n.dispatchEvent(new MouseEvent('mouseenter',{...init,bubbles:false,relatedTarget:last}));
      last=n;
     }
     if(typeof PointerEvent!=='undefined')n.dispatchEvent(new PointerEvent('pointermove',init));
     n.dispatchEvent(new MouseEvent('mousemove',init));
     await wait(85);return read(root,box);
    }
    const y=Math.min(box.bottom-3,Math.max(box.top+3,box.top+box.height*.52));
    const at=async f=>sample(box.left+box.width*f,y);
    let urls=[];
    try{
     // 普通单图只有短探测；只有实际主图变化才继续完整横扫。
     const trial=unique([initial,await at(.12),await at(.5),await at(.88)]);
     if(trial.length<2||!valid())return [];
     const sweep=async()=>{
      const seq=[],steps=expected?Math.min(24,Math.max(10,expected*2)):15;
      for(let i=0;i<steps&&valid();i++){
       const u=await at((i+.5)/steps);if(!u)return [];
       if(!same(u,seq.at(-1)))seq.push(u);
      }
      return seq;
     };
     const first=await sweep(),second=await sweep();
     // 两次横扫必须稳定复现完全相同的图序；不接受随机轮播或远处商品图片。
     if(first.length>=2&&first.length<=MAX&&first.length===unique(first).length&&first.length===second.length&&first.every((u,i)=>same(u,second[i]))&&first.some(u=>same(u,initial))&&(!expected||first.length===expected))urls=first;
    }finally{
     if(valid()){const restored=await sample(snapshot.x,snapshot.y).catch(()=>null);if(!same(restored,initial))urls=[]}
    }
    return urls;
   }
   async function detect(snapshot,selected,isShop){
    const initial=canon(selected),fallback={urls:initial?[initial]:[],expected:0,verified:false};
    if(busy||!initial||!snapshot||snapshot.page!==location.href)return fallback;
    const candidate=snapshot.candidates.find(c=>same(c.url,initial));
    if(!candidate||!alive(candidate.n))return fallback;
    const box=candidate.box,roots=rootsFor(candidate.n,box);
    if(!roots.length)return fallback;
    const startRevision=revision;
    busy=true;
    try{
     let root=roots.at(-1),indicator={count:0,index:-1},arrowRoot=null;
     for(const p of roots){
      const d=dots(p,box);
      if(d.count>indicator.count){indicator=d;root=p}
      const nav=controls(p,box);
      if(nav[-1]&&nav[1]&&!arrowRoot)arrowRoot=p;
     }
     const declared=staticSlides(roots,initial,box);
     if(declared.length>=2&&(indicator.count?declared.length===indicator.count:!arrowRoot))return {urls:declared,expected:declared.length,verified:true};
     root=arrowRoot||root;
     const valid=()=>alive(root)&&snapshot.page===location.href&&revision===startRevision;
     if(!valid()||!same(read(root,box),initial))return fallback;
     let urls=[];
     if(arrowRoot)urls=await arrowProbe(root,box,initial,indicator,valid);
     else if(isShop||indicator.count>=2)urls=await hoverProbe(root,box,initial,snapshot,indicator.count,valid);
     if(!valid()||urls.length<2||urls.length>MAX||!urls.some(v=>same(v,initial))||(indicator.count&&urls.length!==indicator.count))return fallback;
     return {urls:unique(urls),expected:urls.length,verified:true};
    }catch{return fallback}finally{busy=false}
   }
   return {capture,detect};
 }
 return {create};
})();
