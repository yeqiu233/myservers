importScripts('sites.js','update-core.js','update-worker.js');
const items={open:"在新标签页打开图片",hd:"打开高清原图",copy:"复制图片地址",save:"下载当前图片",layers:"查看遮罩下的图片",product:"复制商品ID"};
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
 const spec={id:'images',matches,js:['sites.js','image.js'],runAt:'document_start',allFrames:false,persistAcrossSessions:true};
 const exists=(await chrome.scripting.getRegisteredContentScripts({ids:['images']})).length;
 if(!matches.length){
   if(exists)await chrome.scripting.unregisterContentScripts({ids:['images']});
 }else if(exists)await chrome.scripting.updateContentScripts([{...spec,excludeMatches}]);
 else await chrome.scripting.registerContentScripts([excludeMatches.length?{...spec,excludeMatches}:spec]);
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
   if(action==="save")await chrome.downloads.download({url});
   else if(action==="open"||action==="hd")await chrome.tabs.create({url,windowId:tab.windowId});
 }catch(e){send({error:"操作失败，请刷新页面后重试，或复制图片地址。"}).catch(()=>{});}
});
