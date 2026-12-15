const items={open:"在新标签页打开图片",hd:"打开高清原图（优先大图）",copy:"复制图片地址",save:"下载当前图片",layers:"查看遮罩下的图片"};
chrome.runtime.onInstalled.addListener(async()=>{
 await chrome.contextMenus.removeAll();
 for(const [id,title] of Object.entries(items))
   chrome.contextMenus.create({id,title,contexts:["all"],documentUrlPatterns:["http://*/*","https://*/*"]});
});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
 const send=msg=>chrome.tabs.sendMessage(tab.id,msg,{frameId:info.frameId??0});
 try{
   const action=info.menuItemId;
   const url=await send({action,src:info.mediaType==="image"?info.srcUrl:null});
   if(!url||!/^https?:\/\//i.test(url))return;
   if(action==="save")await chrome.downloads.download({url});
   else if(action==="open"||action==="hd")await chrome.tabs.create({url,windowId:tab.windowId});
 }catch(e){send({error:"操作失败，请刷新页面后重试，或复制图片地址。"}).catch(()=>{});}
});
