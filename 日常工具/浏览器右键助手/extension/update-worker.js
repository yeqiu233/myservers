// 所有安装操作在扩展后台串行执行，关闭弹窗不会中断更新。
(()=>{
 const U=ImageRightUpdate,alarmName='image-right-auto-update',current=chrome.runtime.getManifest().version;
 let busy=false,reloading=false;
 async function status(text,extra={}){
  await chrome.storage.local.set({updateStatus:{text,time:Date.now(),...extra}});
 }
 async function reloadAfter(message,version){
  reloading=true;
  await status(message,{target:version});
  setTimeout(()=>chrome.runtime.reload(),600);
 }
 async function schedule(){
  const {autoUpdate}=await chrome.storage.local.get('autoUpdate');
  if(autoUpdate){
   if(!await chrome.alarms.get(alarmName))await chrome.alarms.create(alarmName,{delayInMinutes:5,periodInMinutes:360});
  }else await chrome.alarms.clear(alarmName);
 }
 async function exclusive(fn){
  if(busy||reloading)throw Error('正在处理更新或重新加载，请稍候');
  busy=true;
  try{return await fn()}finally{busy=false}
 }
 async function recoverIfNeeded(){
  const result=await U.recover();
  if(result){
   const text=result.completed?'上次更新已完成：v'+result.version:'上次更新已中断，已恢复 v'+result.version;
   await reloadAfter(text,result.version);return true;
  }
  return false;
 }
 async function check(){
  const release=await U.latest();
  return {latest:release.version,available:U.compare(release.version,current)>0};
 }
 async function install(expected,automatic=false){
  return exclusive(async()=>{
   if(await recoverIfNeeded())return {reloading:true};
   const dir=await U.get('directory');
   if(!await U.granted(dir))throw Error('安装目录读写权限未授权或已失效，请打开更新管理重新授权');
   const release=await U.latest();
   if(U.compare(release.version,current)<=0){await status('当前已是最新版本');return {latest:current,available:false}}
   if(!automatic&&expected!==release.version)throw Error('检测到发布版本已变化，请重新检查更新后确认');
   if(automatic&&!(await chrome.storage.local.get('autoUpdate')).autoUpdate)return {skipped:true};
   await status('正在下载、校验并安装 v'+release.version+'…');
   const version=await U.install(dir,release);
   await reloadAfter('v'+version+' 已写入，正在重新加载扩展；网页请刷新。',version);
   return {latest:version,reloading:true};
  });
 }
 async function automatic(){
  if(busy||reloading)return;
  const {autoUpdate}=await chrome.storage.local.get('autoUpdate');
  if(!autoUpdate){
   try{await exclusive(recoverIfNeeded)}catch(e){await status(e.message)}
   return;
  }
  try{
   if(await U.get('journal')){await exclusive(recoverIfNeeded);return}
   const dir=await U.get('directory');
   if(!await U.granted(dir)){
    // 允许继续手动 ZIP 更新；不要反复弹授权框。
    await status('自动更新暂停：请重新授权安装目录');return;
   }
   await install(null,true);
  }catch(e){await status('自动更新暂停：'+e.message)}
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  const admin=sender.url===chrome.runtime.getURL('updater.html'),popup=sender.url===chrome.runtime.getURL('popup.html');
  if(!admin&&!popup)return;
  let task;
  if(msg?.type==='updateCheck')task=check();
  else if(admin&&msg?.type==='updateAuthorize')task=exclusive(async()=>{
   const journal=await U.get('journal');
   if(journal){
    if(!await U.granted(journal.dir))throw Error('请重新授权原安装目录，然后恢复上次更新');
    await recoverIfNeeded();return {reloading:true};
   }
   const dir=await U.get('candidate');
   await U.verifyDirectory(dir);
   await U.probeWritable(dir);
   await U.put('directory',dir);await U.del('candidate');
   await status('安装目录已授权，脚本写入测试通过，可以直接安装更新');
   return {authorized:true};
  });
  else if(admin&&msg?.type==='updateForget')task=exclusive(async()=>{
   if(await U.get('journal'))throw Error('请先恢复上次更新，再解除授权');
   await U.del('directory');await U.del('candidate');await chrome.storage.local.set({autoUpdate:false});await schedule();
   await status('已解除安装目录授权');return {};
  });
  else if(admin&&msg?.type==='updateAuto')task=exclusive(async()=>{
   if(msg.enabled===true&&!await U.granted(await U.get('directory')))throw Error('请先授权实际安装目录');
   await chrome.storage.local.set({autoUpdate:msg.enabled===true});await schedule();
   return {autoUpdate:msg.enabled===true};
  });
  else if(admin&&msg?.type==='updateInstall'&&typeof msg.version==='string')task=install(msg.version);
  else if(admin&&msg?.type==='updateRecover')task=exclusive(async()=>({reloading:await recoverIfNeeded()}));
  else return;
  task.then(value=>reply({ok:true,...value}),async error=>{
   if(msg.type==='updateInstall'||msg.type==='updateRecover')await status('更新未完成：'+error.message).catch(()=>{});
   reply({ok:false,error:error.message});
  });
  return true;
 });
 chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===alarmName)automatic().catch(()=>{})});
 chrome.runtime.onStartup.addListener(()=>{schedule().then(automatic).catch(()=>{})});
 chrome.runtime.onInstalled.addListener(()=>{schedule().then(async()=>{
  const {updateStatus}=await chrome.storage.local.get('updateStatus');
  if(updateStatus?.target===current)await status('已更新到 v'+current+'，刷新已打开的商品页即可。');
  if(await U.get('journal'))await automatic();
 }).catch(()=>{})});
 schedule().catch(()=>{});
})();
