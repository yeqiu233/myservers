const version=chrome.runtime.getManifest().version;
document.querySelector('#ver').textContent='v'+version;
const button=document.querySelector('#check'),msg=document.querySelector('#msg');
async function checkVersion(passive=false){
 if(button.disabled)return;
 button.disabled=true;if(!passive)msg.textContent='正在检查…';
 try{
  const r=await chrome.runtime.sendMessage({type:'updateCheck',passive});
  if(!r?.ok)throw Error(r?.error||'检查失败');
  if(r.available)msg.textContent='发现 v'+r.latest+'，点击更新管理直接安装。';
  else if(!passive)msg.textContent=r.stale?'远程返回较旧版本 v'+r.latest+'，请稍后重试。':r.source==='Raw'?'备用线路暂未发现新版本。':'当前已是最新版本。';
 }catch(e){if(!passive)msg.textContent='检查失败：'+e.message}
 finally{button.disabled=false}
}
button.onclick=()=>checkVersion();
checkVersion(true);
chrome.storage.onChanged.addListener((changes,area)=>{
 const r=changes.updateCheckResult?.newValue;
 if(area==='local'&&r?.available)msg.textContent='发现 v'+r.latest+'，点击更新管理直接安装。';
});
document.querySelector('#manage').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('updater.html')});
(async()=>{
 const $=id=>document.getElementById(id);
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const url=tab?.url||'',here=/^https?:/.test(url)?domain(url):'';
 let s=await settings();
 const videoButton=$('pageVideo');
 if(tab?.id&&enabled(s,url)){
   chrome.runtime.sendMessage({type:'videoPageAvailable',tabId:tab.id}).then(r=>{videoButton.hidden=!r?.detected}).catch(()=>{});
   videoButton.onclick=async()=>{
     videoButton.disabled=true;
     try{
       const r=await chrome.runtime.sendMessage({type:'videoPageDownload',tabId:tab.id});
       if(!r?.ok)throw Error(r?.error||'无法下载视频');
       if(r.detected)window.close();else msg.textContent='未检测到视频，请先播放后重试。';
     }catch(e){msg.textContent=e.message}
     finally{videoButton.disabled=false}
   };
 }

 function preview(){
  $('current').textContent=here?here+' · '+(enabled(s,url)?'图片功能启用':'停用')+(enabled(s,url)&&shopPlatform(here)?' · 商品 ID 支持':''):'当前页不支持网站管理，可手动输入域名';
 }
 function draw(){
  preview();$('mode').value=s.mode;$('editor').hidden=s.mode==='all';
  $('status').textContent='';
  if(s.mode==='all')return;
  $('here').disabled=!here;
  $('hint').textContent=(s.mode==='allow'?'勾选允许的网站':'勾选要禁用的网站')+'，包含其所有子域名。';
  const rows=$('rows');rows.replaceChildren();
  for(const rule of s[s.mode]){
   const row=document.createElement('label'),box=document.createElement('input'),name=document.createElement('span'),del=document.createElement('button');
   box.type='checkbox';box.checked=rule.on;name.textContent=rule.host;name.title=rule.host;
   box.onchange=()=>{rule.on=box.checked;preview();$('status').textContent='修改后请保存'};
   del.textContent='删除';del.onclick=e=>{e.preventDefault();s[s.mode]=s[s.mode].filter(r=>r!==rule);draw()};
   row.append(box,name,del);rows.append(row);
  }
  if(!rows.children.length)rows.textContent=s.mode==='allow'?'名单为空，所有网站均停用。':'名单为空，所有网站均启用。';
 }
 function add(host){
  if(!host){$('status').textContent='请输入有效域名，如 example.com';return}
  const list=s[s.mode],rule=list.find(r=>r.host===host);
  if(rule)rule.on=true;else list.unshift({host,on:true});
  $('host').value='';draw();$('rows').scrollTop=0;$('status').textContent='已添加 '+host+'，请保存';
 }
 $('mode').onchange=e=>{s.mode=e.target.value;draw()};
 document.querySelector('form').onsubmit=e=>{e.preventDefault();add(domain($('host').value))};
 $('here').onclick=()=>add(here);
 $('reset').onclick=()=>{s=defaults();draw();$('status').textContent='保存后恢复默认名单并清空黑名单'};
 $('save').onclick=async()=>{
  $('save').disabled=true;
  try{
   const result=await chrome.runtime.sendMessage({type:'saveSites',sites:s});
   $('status').textContent=result?.ok?'设置已保存，请刷新已打开的网页。':'保存失败：'+(result?.error||'请重新加载扩展');
  }catch{$('status').textContent='保存失败，请重新加载扩展。'}
  finally{$('save').disabled=false}
 };
 draw();
})();