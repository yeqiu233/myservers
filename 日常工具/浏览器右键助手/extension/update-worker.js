// 所有安装操作在扩展后台串行执行，关闭弹窗不会中断更新。
(()=>{
 const U=ImageRightUpdate,alarmName='image-right-auto-update',current=chrome.runtime.getManifest().version;
 let busy=false,reloading=false,automaticBusy=false,checkTask=null,lastCheck=null;
 async function status(text,extra={}){
  await chrome.storage.local.set({updateStatus:{text,time:Date.now(),...extra}});
 }
 async function reloadAfter(message,version){
  reloading=true;
  await status(message,{target:version});
  setTimeout(()=>chrome.runtime.reload(),600);
 }
 async function schedule(){
  // 自动检测与自动安装分开：关闭自动安装仍可获得版本提示。
  const {minutes:period}=await U.settings();
  if(period===0){await chrome.alarms.clear(alarmName);return}
  const alarm=await chrome.alarms.get(alarmName);
  if(!alarm||alarm.periodInMinutes!==period)await chrome.alarms.create(alarmName,{delayInMinutes:period,periodInMinutes:period});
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
 async function setCheckBadge(info){
  try{
   await chrome.action?.setBadgeBackgroundColor?.({color:'#08745c'});
   await chrome.action?.setBadgeText?.({text:info.available?'NEW':''});
  }catch{}
 }
 async function remembered(){
  const settingsKey=U.settingsKey(await U.settings());
  if(lastCheck?.settingsKey===settingsKey)return lastCheck;
  lastCheck=null;
  try{
   const {updateLastCheck}=await chrome.storage.session.get('updateLastCheck');
   if(lastCheck?.settingsKey===settingsKey)return lastCheck;
   if(updateLastCheck?.settingsKey===settingsKey&&updateLastCheck.release&&Date.now()-updateLastCheck.info.checkedAt<300000){
    U.validateRelease(updateLastCheck.release);
    const delta=U.compare(updateLastCheck.release.version,current);
    lastCheck={settingsKey,release:updateLastCheck.release,info:{...updateLastCheck.info,latest:updateLastCheck.release.version,available:delta>0,stale:delta<0}};
   }
  }catch{}
  return lastCheck;
 }
 async function checked(passive=false){
  // 只对打开面板时的被动检查复用 15 秒内的结果；点击检查更新始终读取新清单。
  if(checkTask)return checkTask;
  if(passive){
   const previous=await remembered();
   if(checkTask)return checkTask;
   if(previous&&Date.now()-previous.info.checkedAt<15000)return previous;
  }
  if(checkTask)return checkTask;
  checkTask=(async()=>{
   const config=await U.settings(),settingsKey=U.settingsKey(config);
   const release=await U.latest(config),delta=U.compare(release.version,current);
   const info={latest:release.version,available:delta>0,stale:delta<0,source:release.source||'Raw',checkedAt:Date.now()};
   lastCheck={settingsKey,release,info};
   try{await chrome.storage.session.set({updateLastCheck:lastCheck})}catch{}
   await chrome.storage.local.set({updateCheckResult:info});
   await setCheckBadge(info);
   return lastCheck;
  })().finally(()=>{checkTask=null});
  return checkTask;
 }
 async function check(passive=false){return (await checked(passive)).info}
 async function install(expected,automatic=false,validatedCheck=null){
  return exclusive(async()=>{
   if(await recoverIfNeeded())return {reloading:true};
   const dir=await U.get('directory');
   if(!await U.granted(dir))throw Error('安装目录读写权限未授权或已失效，请打开更新管理重新授权');
   // 用户确认过的版本使用同一份已校验清单，避免安装时被旧 CDN 清单覆盖。
   const previous=await remembered();
   const recent=previous&&Date.now()-previous.info.checkedAt<300000&&previous.release.version===expected?previous.release:null;
   if(automatic&&validatedCheck?.settingsKey!==U.settingsKey(await U.settings()))return {skipped:true};
   const release=validatedCheck?.release||recent||(await checked()).release;
   U.validateRelease(release);
   if(U.compare(release.version,current)<=0){await status('当前版本不低于检测到的版本');return {latest:current,available:false}}
   if(!automatic&&expected!==release.version)throw Error('检测到发布版本已变化，请重新检查更新后确认');
   if(automatic&&!(await chrome.storage.local.get('autoUpdate')).autoUpdate)return {skipped:true};
   await status('正在下载、校验并安装 v'+release.version+'…');
   const version=await U.install(dir,release);
   await reloadAfter('v'+version+' 已写入，正在重新加载扩展；网页请刷新。',version);
   return {latest:version,reloading:true};
  });
 }
 async function automatic(force=false){
  if(busy||reloading||automaticBusy)return;
  automaticBusy=true;
  try{
   if(await U.get('journal')){await exclusive(recoverIfNeeded);return}
   if(!force&&(await U.settings()).minutes===0)return;
   const found=await checked();
   if(!found.info.available)return;
   const {autoUpdate}=await chrome.storage.local.get('autoUpdate');
   if(!autoUpdate)return;
   const dir=await U.get('directory');
   if(!await U.granted(dir)){
    await status('发现 v'+found.release.version+'，自动安装暂停：请重新授权安装目录');return;
   }
   await install(null,true,found);
  }catch(e){await status('自动更新检查暂未完成：'+e.message)}
  finally{automaticBusy=false}
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  const admin=sender.url===chrome.runtime.getURL('updater.html'),popup=sender.url===chrome.runtime.getURL('popup.html');
  if(!admin&&!popup)return;
  let task;
  if(msg?.type==='updateCheck')task=check(msg.passive===true);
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
  else if(admin&&msg?.type==='updateSettings')task=exclusive(async()=>{
   const config=U.normalizeSettings(msg.settings,true);
   // 等正在检查的请求结束，再切换代理与周期，避免旧线路覆盖新设置。
   if(checkTask)await checkTask.catch(()=>{});
   await chrome.storage.local.set({updateSettings:config});
   lastCheck=null;
   try{await chrome.storage.session.remove('updateLastCheck')}catch{}
   await schedule();
   return {settings:config};
  });
  else if(admin&&msg?.type==='updateAuto')task=exclusive(async()=>{
   if(msg.enabled===true&&!await U.granted(await U.get('directory')))throw Error('请先授权实际安装目录');
   await chrome.storage.local.set({autoUpdate:msg.enabled===true});await schedule();
   if(msg.enabled===true)setTimeout(()=>automatic(true).catch(()=>{}),0);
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
  if(updateStatus?.target===current){await setCheckBadge({available:false});await status('已更新到 v'+current+'，刷新已打开的商品页即可。');}
  await automatic();
 }).catch(()=>{})});
 schedule().catch(()=>{});
})();
