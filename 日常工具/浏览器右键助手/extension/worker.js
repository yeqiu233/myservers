importScripts('sites.js','gallery-core.js','gallery-state.js','update-core.js','update-worker.js');
const items={open:"在新标签页打开图片",hd:"打开高清原图",copy:"复制高清原图地址",save:"下载高清原图",layers:"查看遮罩下的图片",product:"复制商品ID",video:"下载视频"};
let queue=Promise.resolve();
// Chrome 的右键菜单标题是扩展级别的，提前根据活动标签页的悬停目标更新。
let revision=0,previewRevision=0,shownProductTitle=null,configuring=false;
function setProductTitle(id){
 const title=validProductId(id)?items.product+'：'+String(id).trim():items.product;
 if(configuring||shownProductTitle===title)return;
 shownProductTitle=title;
 chrome.contextMenus.update('product',{title},()=>{
   if(chrome.runtime.lastError&&shownProductTitle===title)shownProductTitle=null;
 });
}
const all=['http://*/*','https://*/*'];
async function configure(s){
 configuring=true;
 ++previewRevision;
 shownProductTitle=null;
 try{
 const matches=s.mode==='allow'?patterns(s):all;
 const excludeMatches=s.mode==='deny'?patterns(s):[];
 const specs=[
   {id:'images',matches,js:['sites.js','gallery-core.js','image.js','download-name.js'],runAt:'document_start',allFrames:false,persistAcrossSessions:true},
   {id:'videos',matches,js:['video.js'],runAt:'document_start',allFrames:true,persistAcrossSessions:true}
 ];
 for(const spec of specs){
   const exists=(await chrome.scripting.getRegisteredContentScripts({ids:[spec.id]})).some(x=>x.id===spec.id);
   if(!matches.length){
     if(exists)await chrome.scripting.unregisterContentScripts({ids:[spec.id]});
   }else if(exists)await chrome.scripting.updateContentScripts([{...spec,excludeMatches}]);
   else await chrome.scripting.registerContentScripts([excludeMatches.length?{...spec,excludeMatches}:spec]);
 }
 await chrome.contextMenus.removeAll();
 if(!matches.length)return;
 for(const [id,title] of Object.entries(items)){
   const docPatterns=id==='product'?productMenuPatterns(s):matches;
   if(!docPatterns.length)continue;
   await new Promise((resolve,reject)=>chrome.contextMenus.create({id,title,visible:s.mode!=='deny',contexts:['all'],documentUrlPatterns:docPatterns},()=>{
     const error=chrome.runtime.lastError;
     if(error)reject(new Error(error.message));else resolve();
   }));
 }
 }finally{configuring=false;}
}
function apply(next){
 queue=queue.catch(()=>{}).then(async()=>{
   const prev=await settings();
   try{
    await configure(next||prev);
    if(next)await chrome.storage.local.set({sites:next});
   }catch(e){await configure(prev);throw e}
   await syncMenus();
 });
 return queue;
}
chrome.runtime.onInstalled.addListener(()=>apply());
chrome.runtime.onStartup.addListener(()=>apply());
async function syncMenus(){
 const n=++revision,p=++previewRevision;
 setProductTitle('');
 const [s,tabs]=await Promise.all([settings(),chrome.tabs.query({active:true,lastFocusedWindow:true})]);
 const [tab]=tabs;
 if(n!==revision)return;
 const visible=enabled(s,tab?.url||'');
 if(s.mode==='deny'){
   for(const id of Object.keys(items))chrome.contextMenus.update(id,{visible},()=>void chrome.runtime.lastError);
 }
 if(p!==previewRevision||!visible||tab?.id==null||!shopPlatform(new URL(tab.url).hostname))return;
 const pageId=parseProductId(tab.url);
 setProductTitle(pageId);
 try{
   const preview=await chrome.tabs.sendMessage(tab.id,{action:'getProductPreview'},{frameId:0});
   if(n===revision&&p===previewRevision)setProductTitle(preview?.page===tab.url?preview.id:pageId);
 }catch{}
}
async function updateProductPreview(msg,sender){
 const tab=sender.tab;
 if(configuring||sender.frameId!==0||!tab?.active||!/^https?:\/\//i.test(sender.url||'')||
    !shopPlatform(new URL(sender.url).hostname))return;
 const n=++previewRevision;
 const [s,tabs]=await Promise.all([settings(),chrome.tabs.query({active:true,lastFocusedWindow:true})]);
 const [current]=tabs;
 if(n!==previewRevision||current?.id!==tab.id||current.url!==msg.page||!enabled(s,current.url))return;
 setProductTitle(msg.id);
}
chrome.tabs.onActivated.addListener(syncMenus);
chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(tab.active&&(change.url||change.status==='loading'))syncMenus()});
chrome.windows.onFocusChanged.addListener(syncMenus);
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(msg.type==='galleryFilename'||msg.type==='galleryDownload'){
   galleryAction(msg,sender).then(result=>respond({ok:true,...result}),e=>respond({ok:false,error:e.message}));
   return true;
 }
 if(msg.type==='videoFrameScope'){
   if(!sender.tab?.url)return;
   settings().then(s=>respond({enabled:enabled(s,sender.tab.url)}),()=>respond({enabled:false}));
   return true;
 }
 if(msg.type==='videoPageAvailable'||msg.type==='videoPageDownload'){
   if(sender.url!==chrome.runtime.getURL('popup.html'))return;
   videoPageAction(msg).then(result=>respond({ok:true,...result}),e=>respond({ok:false,error:e.message}));
   return true;
 }
 if(msg.type==='downloadNameConfirm'||msg.type==='downloadNameCancel'){
   finishDownloadName(msg,sender).then(result=>respond({ok:true,...result}),e=>respond({ok:false,error:e.message}));
   return true;
 }
 if(msg.type==='videoSave'){
   if(!sender.tab?.id)return;
   (async()=>{
    const s=await settings();
    if(!enabled(s,sender.tab.url||''))throw Error('此网站未启用扩展');
    await saveVideo(msg.media,sender.tab);
   })().then(()=>respond({ok:true}),e=>respond({ok:false,error:e.message}));
   return true;
 }
 if(msg.type==='productPreview'){
   updateProductPreview(msg,sender).then(()=>respond({ok:true}),()=>respond({ok:false}));
   return true;
 }
 if(msg.type!=='saveSites'||sender.url!==chrome.runtime.getURL('popup.html'))return;
 apply(msg.sites).then(()=>respond({ok:true}),e=>respond({error:e.message}));
 return true;
});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
 const s=await settings();
 if(info.menuItemId==='video'){
   if(!tab?.id||!enabled(s,tab.url||info.pageUrl||''))return;
   await downloadVideoAt(tab,info.frameId??0,info.mediaType==='video'?info.srcUrl:null,false);
   return;
 }
 if(info.frameId>0||!enabled(s,info.pageUrl||tab.url||''))return;
 const send=msg=>chrome.tabs.sendMessage(tab.id,msg,{frameId:info.frameId??0});
 try{
   const action=info.menuItemId;
   if(action==="product"){
     const page=info.pageUrl||tab.url||'';
     if(!shopPlatform(new URL(page).hostname)||!shopPlatform(new URL(tab.url||page).hostname))return;
     let id=parseProductId(info.linkUrl);
     if(!id){
       try{
         const context=await send({action:'getProductContext'});
         id=parseProductId(context?.link)||(validProductId(context?.id)?String(context.id):'');
       }catch{}
     }
     if(!id)id=parseProductId(info.frameUrl,info.pageUrl);
     await send(id?{action,src:id}:{error:"未能识别此处的商品 ID，请右键商品卡片或打开商品详情页后重试。"});
     return;
   }
   const url=await send({action,src:info.mediaType==="image"?info.srcUrl:null});
   if(!url||!/^https?:\/\//i.test(url))return;
   if(action==="save")await promptDownloadName({url,kind:"image"},tab);
   else if(action==="open"||action==="hd")await openImageGroup(url,info,tab,send);
 }catch(e){if(/cancel|取消/i.test(e?.message||""))return;send({error:"操作失败，请刷新页面后重试，或复制图片地址。"}).catch(()=>{});}
});

// 视频下载只响应 Chrome 原生菜单、扩展工具栏或用户在视频列表中的点击。
function cleanVideoURL(raw){
 try{const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}
}
const imageExtensions=/\.(jpe?g|png|webp|gif|avif|bmp|svg|ico|tiff?|heic|heif|jxl)$/i;
const videoExtensions=/\.(mp4|webm|mov|m4v|ogv|ogg|flv|avi|mkv)$/i;
const invalidFilename=/[<>:"/\\|?*\x00-\x1f\x7f]/;
const reservedFilename=/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
function fileTitle(title,fallback='视频'){
 let name=String(title||fallback).replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').trim().slice(0,100).replace(/[. ]+$/,'')||fallback;
 if(reservedFilename.test(name))name='_'+name;
 return name;
}
function filenameParts(job,tab){
 let name='';
 try{const last=new URL(job.url).pathname.split('/').pop()||'';try{name=decodeURIComponent(last)}catch{name=last}}catch{}
 if(job.kind==='image'){
   const ext=name.match(imageExtensions)?.[0]||'';
   return {base:fileTitle(ext?name.slice(0,-ext.length):name,'图片'),ext};
 }
 const ext=job.kind==='direct'?(job.ext?'.'+job.ext:name.match(videoExtensions)?.[0]||''):'';
 let base=fileTitle(tab.title,'视频');
 if(ext&&base.toLowerCase().endsWith(ext.toLowerCase()))base=fileTitle(base.slice(0,-ext.length),'视频');
 return {base,ext};
}
function validateFilename(value,ext){
 let name=typeof value==='string'?value.trim():'';
 if(ext&&name.toLowerCase().endsWith(ext.toLowerCase()))name=name.slice(0,-ext.length).trim();
 if(!name||name.length>150||invalidFilename.test(name)||/[. ]$/.test(name)||reservedFilename.test(name))throw Error('请输入有效的文件名（1–150 字符，不含路径或系统保留名称）');
 return name;
}
// 图片与视频共用最近一次确认并发起下载的文件名（不含自动识别的扩展名），重启后保留。
const lastDownloadNameKey='lastMediaDownloadName';
async function getLastDownloadName(){
 try{
   const data=await chrome.storage.local.get(lastDownloadNameKey);
   return validateFilename(data[lastDownloadNameKey],'');
 }catch{return ''}
}
async function rememberDownloadName(base){
 try{await chrome.storage.local.set({[lastDownloadNameKey]:base})}catch{}
}
// 相册只保存本次右键识别出的地址，不主动遍历其他商品或猜测地址。
const galleryJobKey=id=>'galleryJob:'+id;
const galleryTabKey=tabId=>'galleryTab:'+tabId;
async function openImageGroup(url,info,tab,send){
 let scope;
 try{scope=await send({action:'imageGroup',src:url})}catch{}
 let urls=ImageRightGallery.unique(scope?.urls||[url],tab.url);
 const selected=ImageRightGallery.url(url,tab.url);
 if(!selected)return;
 if(ImageRightGallery.indexOf(urls,selected,tab.url)<0)urls.unshift(selected);
 const expected=Number.isInteger(scope?.expected)&&scope.expected>=2&&scope.expected<=40?scope.expected:0;
 // DOM 只挂载当前图或缺少部分懒加载图时，尝试读取当前轮播已有的组件数据。
 if((urls.length<2||expected>urls.length)&&Number.isFinite(scope?.x)&&Number.isFinite(scope?.y)){
   try{
     const results=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',func:readImageGroupState,args:[scope.x,scope.y,selected,urls,expected]});
     const extra=ImageRightGallery.unique(results?.[0]?.result||[],tab.url);
     if(extra.length>urls.length&&(!expected||extra.length===expected)&&ImageRightGallery.indexOf(extra,selected,tab.url)>=0&&urls.every(u=>ImageRightGallery.indexOf(extra,u,tab.url)>=0))urls=extra;
   }catch{}
 }
 if(urls.length<2){await chrome.tabs.create({url,windowId:tab.windowId});return}
 const id=crypto.randomUUID(),key=galleryJobKey(id),index=Math.max(0,ImageRightGallery.indexOf(urls,selected,tab.url));
 await chrome.storage.session.set({[key]:{urls,index,expected,time:Date.now()}});
 try{
   const viewer=await chrome.tabs.create({url:chrome.runtime.getURL('image-viewer.html')+'?id='+id,windowId:tab.windowId});
   if(viewer?.id!=null)await chrome.storage.session.set({[galleryTabKey(viewer.id)]:id});
 }catch(e){await chrome.storage.session.remove(key);throw e}
}
async function galleryAction(msg,sender){
 const id=typeof msg.id==='string'&&/^[a-f0-9-]{36}$/i.test(msg.id)?msg.id:'';
 if(!id||sender.url!==chrome.runtime.getURL('image-viewer.html')+'?id='+id)throw Error('无效的图片查看任务');
 const key=galleryJobKey(id),stored=await chrome.storage.session.get(key),job=stored[key];
 if(!job||!Number.isInteger(msg.index)||msg.index<0||msg.index>=job.urls.length)throw Error('图片查看任务已失效，请回到原网页重新打开');
 const url=job.urls[msg.index],parts=filenameParts({url,kind:'image'},sender.tab||{});
 if(msg.type==='galleryFilename')return {...parts,base:await getLastDownloadName()||parts.base};
 const base=validateFilename(msg.name,parts.ext);
 await chrome.downloads.download({url,filename:base+parts.ext,saveAs:false,conflictAction:'uniquify'});
 await rememberDownloadName(base);return {started:true};
}
async function cleanupGallery(tabId){
 const key=galleryTabKey(tabId),stored=await chrome.storage.session.get(key);
 if(stored[key])await chrome.storage.session.remove([key,galleryJobKey(stored[key])]);
}
// 每个标签页仅保留最新的命名任务；先确认文件名，才发送下载请求。
const nameKey=tabId=>'downloadName:'+tabId;
async function promptDownloadName(media,tab){
 const url=cleanVideoURL(media?.url);
 if(!url||!['image','direct','hls'].includes(media?.kind))throw Error('未识别到可下载的媒体地址');
 const id=crypto.randomUUID(),kind=media.kind;
 const ext=kind==='direct'&&/^(?:mp4|webm|mov|m4v|ogv|ogg|flv|avi|mkv)$/i.test(media.ext||'')?media.ext.toLowerCase():'';
 const parts=filenameParts({url,kind,ext},tab);
 const lastName=await getLastDownloadName();
 const job={id,kind,url,...parts,base:lastName||parts.base,page:tab.url,time:Date.now()};
 const key=nameKey(tab.id);
 await chrome.storage.session.set({[key]:job});
 const msg={type:'downloadNamePrompt',id,kind,base:job.base,ext:job.ext};
 const send=()=>chrome.tabs.sendMessage(tab.id,msg,{frameId:0});
 try{
   let result;
   try{result=await send()}catch{}
   if(!result?.ok){
     await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},files:['download-name.js']});
     result=await send();
   }
   if(!result?.ok)throw Error('无法打开下载命名窗口，请刷新页面后重试');
 }catch(e){
   const stored=await chrome.storage.session.get(key);
   if(stored[key]?.id===id)await chrome.storage.session.remove(key);
   throw e;
 }
}
const nameBusy=new Set();
async function finishDownloadName(msg,sender){
 const tab=sender.tab;
 if(!tab?.id||sender.frameId!==0||typeof msg.id!=='string')throw Error('无效的下载任务');
 const key=nameKey(tab.id);
 if(nameBusy.has(key))throw Error('正在处理下载，请稍候');
 nameBusy.add(key);
 try{
   const stored=await chrome.storage.session.get(key),job=stored[key];
   if(!job||job.id!==msg.id||Date.now()-job.time>30*60*1000){
     if(msg.type==='downloadNameCancel')return {canceled:true};
     throw Error('下载任务已过期，请重新打开下载菜单');
   }
   if(msg.type==='downloadNameCancel'){await chrome.storage.session.remove(key);return {canceled:true}}
   if(job.page!==tab.url||!enabled(await settings(),tab.url||''))throw Error('网页已变化或停用，请重新下载');
   const base=validateFilename(msg.name,job.ext);
   if(job.kind==='hls'){
     const id=crypto.randomUUID();
     await chrome.storage.session.set({['videoJob:'+id]:{url:job.url,title:base,time:Date.now(),confirmed:true}});
     await chrome.tabs.create({url:chrome.runtime.getURL('video-download.html')+'?id='+id,windowId:tab.windowId});
   }else{
     await chrome.downloads.download({url:job.url,filename:base+job.ext,saveAs:false,conflictAction:'uniquify'});
   }
   await rememberDownloadName(base);
   const current=await chrome.storage.session.get(key);
   if(current[key]?.id===job.id)await chrome.storage.session.remove(key);
   return {started:true};
 }finally{nameBusy.delete(key)}
}
chrome.tabs.onRemoved.addListener(tabId=>{chrome.storage.session.remove(nameKey(tabId)).catch(()=>{});cleanupGallery(tabId).catch(()=>{})});
async function saveVideo(media,tab){return promptDownloadName(media,tab)}
async function sendVideo(tabId,frameId,msg,inject=false){
 try{
   const result=await chrome.tabs.sendMessage(tabId,msg,{frameId});
   if(result!==undefined||!inject)return result;
 }catch(e){if(!inject)throw e}
 // 当用户主动操作了非匹配域名的嵌入播放器时，仅注入本次目标框架。
 await chrome.scripting.executeScript({target:{tabId,frameIds:[frameId]},files:['video.js']});
 return chrome.tabs.sendMessage(tabId,msg,{frameId});
}
async function downloadVideoAt(tab,frameId,src,pageWide){
 const toast=(text,warning=false)=>sendVideo(tab.id,frameId,{action:'videoToast',text,warning}).catch(()=>{});
 let result;
 try{
   result=await sendVideo(tab.id,frameId,{action:'videoContext',src,pageWide},true);
   if(!result)throw Error('无法读取播放器，请刷新页面后重试');
   if(result.preferred){
     await saveVideo(result.preferred,tab);return;
   }
   await sendVideo(tab.id,frameId,{action:'videoPicker',result});
 }catch(e){
   if(/cancel|取消/i.test(e?.message||''))return;
   // 系统可直接提供普通视频 URL 的框架仍可下载；不处理 blob/播放清单/片段。
   const url=cleanVideoURL(src);
   if(!result&&url){
     const ext=new URL(url).pathname.match(/\.(mp4|webm|mov|m4v|ogv|ogg)$/i)?.[1]?.toLowerCase();
     if(ext){
       try{await saveVideo({url,kind:'direct',ext},tab);return}catch{}
     }
   }
   await toast(e.message||'视频下载失败，请刷新页面后重试。',true);
   if(pageWide)throw e;
 }
}
async function videoFrames(tabId){
 const detect=()=>{
   let best=0,count=0;
   for(const v of document.querySelectorAll('video')){
     const r=v.getBoundingClientRect(),style=getComputedStyle(v);
     const visible=r.width>=8&&r.height>=8&&style.display!=='none'&&style.visibility!=='hidden';
     if(!visible&&(v.paused||v.readyState<2))continue;
     count++;const area=Math.max(1,r.width*r.height)*(v.paused?1:2);best=Math.max(best,area);
   }
   if(!count){
     const candidate=performance.getEntriesByType('resource').slice(-200).some(e=>{
       try{const u=new URL(e.name);return /\.(?:mp4|webm|m3u8|mpd)$/i.test(u.pathname)||/(^|\.)video\.taobao\.com$/i.test(u.hostname)&&/^\/play\//i.test(u.pathname)}catch{return false}
     });
     if(candidate){count=1;best=1}
   }
   return {count,best};
 };
 let results;
 try{results=await chrome.scripting.executeScript({target:{tabId,allFrames:true},func:detect})}
 catch{results=await chrome.scripting.executeScript({target:{tabId},func:detect})}
 return results.filter(r=>r.result?.count).sort((a,b)=>b.result.best-a.result.best);
}
async function videoPageAction(msg){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const s=await settings();
 if(!tab?.id||tab.id!==msg.tabId||!enabled(s,tab.url||''))return {detected:false};
 const frames=await videoFrames(tab.id);
 if(!frames.length)return {detected:false};
 if(msg.type==='videoPageDownload')await downloadVideoAt(tab,frames[0].frameId,null,true);
 return {detected:true};
}
