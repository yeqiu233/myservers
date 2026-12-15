importScripts('sites.js');
const items={open:"在新标签页打开图片",hd:"打开高清原图",copy:"复制图片地址",save:"下载当前图片",layers:"查看遮罩下的图片",product:"复制商品 ID"};
let queue=Promise.resolve();
const all=['http://*/*','https://*/*'];
async function configure(s){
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
   chrome.contextMenus.create({id,title,visible:s.mode!=='deny',contexts:['all'],documentUrlPatterns:docPatterns});
 }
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
let revision=0;
async function syncMenus(){
 const n=++revision;
 const s=await settings();
 if(s.mode!=='deny')return;
 const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
 if(n!==revision)return;
 const visible=enabled(s,tab?.url||'');
 for(const id of Object.keys(items))chrome.contextMenus.update(id,{visible},()=>void chrome.runtime.lastError);
}
chrome.tabs.onActivated.addListener(syncMenus);
chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(tab.active&&change.url)syncMenus()});
chrome.windows.onFocusChanged.addListener(syncMenus);
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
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
