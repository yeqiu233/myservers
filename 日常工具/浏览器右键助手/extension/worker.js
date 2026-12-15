const items={open:"在新标签页打开图片",hd:"打开高清原图",copy:"复制图片地址",save:"下载当前图片",layers:"查看遮罩下的图片",product:"复制商品 ID"};
chrome.runtime.onInstalled.addListener(async()=>{
 await chrome.contextMenus.removeAll();
 for(const [id,title] of Object.entries(items))
   chrome.contextMenus.create({id,title,visible:id!=="product",contexts:["all"],documentUrlPatterns:["http://*/*","https://*/*"]});
});
function productId(...links){
 for(const link of links){
   if(!link)continue;
   try{
     const u=new URL(link);
     if(!/^https?:$/.test(u.protocol)||!/(^|\.)(tmall\.com|taobao\.com|tmall\.hk)$/i.test(u.hostname))continue;
     if(!/\/(?:item|detail)(?:\.html?)?\/?$/i.test(u.pathname))continue;
     const id=u.searchParams.get("id");
     if(/^\d+$/.test(id))return id;
   }catch{}
 }
 return "";
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
 if(msg.type!=="productMenu"||!sender.tab?.active)return;
 const id=productId(msg.link,sender.url,sender.tab.url);
 chrome.contextMenus.update("product",{visible:!!id,title:id?"复制商品 ID："+id:"复制商品 ID"},()=>void chrome.runtime.lastError);
});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
 const send=msg=>chrome.tabs.sendMessage(tab.id,msg,{frameId:info.frameId??0});
 try{
   const action=info.menuItemId;
   if(action==="product"){
     const id=productId(info.linkUrl,info.frameUrl,info.pageUrl);
     await send(id?{action,src:id}:{error:"未能识别此处的商品 ID，请重新右键。"});
     return;
   }
   const url=await send({action,src:info.mediaType==="image"?info.srcUrl:null});
   if(!url||!/^https?:\/\//i.test(url))return;
   if(action==="save")await chrome.downloads.download({url});
   else if(action==="open"||action==="hd")await chrome.tabs.create({url,windowId:tab.windowId});
 }catch(e){send({error:"操作失败，请刷新页面后重试，或复制图片地址。"}).catch(()=>{});}
});
