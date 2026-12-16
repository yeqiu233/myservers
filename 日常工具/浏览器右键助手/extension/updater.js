(()=>{
 const U=ImageRightUpdate,$=id=>document.getElementById(id),version=chrome.runtime.getManifest().version;
 let busy=false,authorized=false,pending=false,latestVersion='',reloading=false,storedDir=null,pendingDir=null,settingsLoaded=false;
 $('version').textContent='当前 v'+version;
 function message(id,text,warning=false){$(id).textContent=text;$(id).classList.toggle('warning',warning)}
 function controls(){
  $('authorize').disabled=busy||reloading||typeof window.showDirectoryPicker!=='function'&&!storedDir&&!pendingDir;
  $('forget').disabled=busy||reloading||pending||!storedDir;
  $('recover').hidden=!pending;$('recover').disabled=busy||reloading||!authorized;
  $('check').disabled=busy||reloading;$('download').disabled=busy||reloading;
  $('install').disabled=busy||reloading||pending||!authorized||!latestVersion||U.compare(latestVersion,version)<=0;
  $('auto').disabled=busy||reloading||!authorized||pending;
  for(const id of ['interval','proxyEnabled','resetUpdate','saveUpdate'])$(id).disabled=busy||reloading||!settingsLoaded;
  $('proxyAddress').disabled=busy||reloading||!settingsLoaded||!$('proxyEnabled').checked;
 }
 async function send(type,extra={}){
  const r=await chrome.runtime.sendMessage({type,...extra});
  if(!r?.ok)throw Error(r?.error||'扩展后台无响应，请重新加载扩展');
  if(r.reloading)reloading=true;
  return r;
 }
 async function refresh(){
  const journal=await U.get('journal');pending=!!journal;pendingDir=journal?.dir||null;
  storedDir=await U.get('directory')||null;
  const dir=pendingDir||storedDir;
  authorized=await U.granted(dir).catch(()=>false);
  $('directory').textContent=pending?'上次更新等待恢复'+(authorized?' · 已授权':' · 需要重新授权'):dir?(authorized?'已授权 · '+dir.name:'授权已失效 · '+dir.name):'尚未授权安装目录';
  $('authorize').textContent=pending?'重新授权原目录':dir&&!authorized?'重新授权':authorized?'更换安装目录':'授权安装目录';
  const state=await chrome.storage.local.get(['autoUpdate','updateStatus']);
  $('auto').checked=state.autoUpdate===true;
  showStatus(state.updateStatus);
  if(!settingsLoaded){fillSettings(await U.settings());settingsLoaded=true;}
  controls();
 }
 function fillSettings(config){
  $('interval').value=config.minutes;
  $('proxyAddress').value=config.proxy;
  $('proxyEnabled').checked=config.proxyEnabled;
 }
 $('proxyEnabled').onchange=()=>{controls();message('settingsMsg','修改后请保存')};
 for(const id of ['interval','proxyAddress'])$(id).oninput=()=>message('settingsMsg','修改后请保存');
 $('resetUpdate').onclick=()=>{fillSettings(U.defaultSettings);controls();message('settingsMsg','已恢复默认值，请保存')};
 $('saveUpdate').onclick=()=>run(async()=>{
  if($('interval').value.trim()==='')throw Error('请输入检测周期');
  const config=U.normalizeSettings({minutes:Number($('interval').value),proxyEnabled:$('proxyEnabled').checked,proxy:$('proxyAddress').value},true);
  const r=await send('updateSettings',{settings:config});
  fillSettings(r.settings);message('settingsMsg','已保存，立即生效');
  latestVersion='';$('latest').textContent='';$('checkSource').hidden=true;controls();
  try{await check(false)}catch(e){message('checkMsg','检查失败：'+e.message,true)}
 },'settingsMsg');
 function showStatus(s){
  if(s?.target&&s.target!==version&&U.compare(s.target,version)>0&&!reloading){
   message('lastStatus','文件已写入 v'+s.target+'，但当前仍是 v'+version+'。如果重新加载后仍不变，请确认授权的是实际安装目录。',true);
  }else message('lastStatus',s?.text||'');
 }
 async function run(fn,errorId='checkMsg'){
  if(busy||reloading)return;busy=true;controls();
  try{await fn()}catch(e){if(e.name!=='AbortError')message(errorId,e.message||'操作失败',true)}
  finally{busy=false;if(!reloading)await refresh().catch(e=>message('directoryMsg',e.message,true));controls()}
 }
 // 用户手势必须直接触发目录选择或权限请求，不经过异步网络调用。
 $('authorize').onclick=()=>{
  if(busy||reloading)return;
  const previous=pendingDir||storedDir;
  let selection;
  try{
   if(previous&&!authorized)selection=previous.requestPermission(U.permission).then(result=>{
    if(result!=='granted')throw Error('未获得读写权限，请手动下载 ZIP 或重试');
    return previous;
   });
   else selection=window.showDirectoryPicker({mode:'readwrite',id:'image-right-install'});
  }catch(e){message('directoryMsg',e.message,true);return}
  run(async()=>{
   const chosen=await selection;
   if(!await U.granted(chosen))throw Error('没有读写权限');
   if(pending){await send('updateRecover');return}
   await U.put('candidate',chosen);
   await send('updateAuthorize');
   message('directoryMsg','已核对当前版本和写入权限，可以直接更新。');
  },'directoryMsg');
 };
 $('forget').onclick=()=>run(async()=>{await send('updateForget');message('directoryMsg','已解除授权，自动更新已关闭。')},'directoryMsg');
 $('recover').onclick=()=>run(async()=>{await send('updateRecover');message('directoryMsg','恢复完成，正在重新加载。')},'directoryMsg');
 function applyCheckResult(r){
  latestVersion=r.latest;
  $('latest').textContent='最新 v'+r.latest;
  $('checkSource').hidden=!r.source;
  $('checkSource').textContent=r.source?'检测线路：'+(r.source.startsWith('代理')?r.source:'GitHub '+r.source):'';
  if(r.available)message('checkMsg',authorized?'发现新版本，可直接安装。':'发现新版本，请先授权安装目录，或下载 ZIP。');
  else if(r.stale)message('checkMsg','远程线路返回较旧版本，可能正在同步，请稍后重新检查。',true);
  else message('checkMsg','当前已是最新版本。');
  controls();
 }
 async function check(passive=false){
  message('checkMsg','正在检查更新…');
  applyCheckResult(await send('updateCheck',{passive}));
 }
 $('check').onclick=()=>run(()=>check(false));
 $('install').onclick=()=>run(async()=>{
  message('checkMsg','正在下载、校验、备份并安装…');
  const r=await send('updateInstall',{version:latestVersion});
  message('checkMsg',r.reloading?'安装完成，正在重新加载扩展。':'当前已是最新版本。');
 });
 $('auto').onchange=e=>{const enabled=e.target.checked;run(async()=>{await send('updateAuto',{enabled});message('checkMsg',enabled?'已开启自动安装更新。':'已关闭自动安装更新。')})};
 $('download').onclick=()=>run(async()=>{
  message('checkMsg','正在获取并校验最新版 ZIP…');
  const release=await U.latest(),{bytes,source}=await U.downloadArchive(release);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
  try{
   const id=await chrome.downloads.download({url,filename:'ImageRight.zip',conflictAction:'uniquify'});
   const releaseURL=delta=>{if(delta.id===id&&delta.state?.current&&delta.state.current!=='in_progress'){chrome.downloads.onChanged.removeListener(releaseURL);URL.revokeObjectURL(url)}};
   chrome.downloads.onChanged.addListener(releaseURL);
   setTimeout(()=>{chrome.downloads.onChanged.removeListener(releaseURL);URL.revokeObjectURL(url)},120000);
  }catch(e){URL.revokeObjectURL(url);throw e}
  message('checkMsg','已通过 '+source+' 下载 v'+release.version+'，请解压覆盖安装目录并重新加载。');
 });
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  if(changes.updateStatus)showStatus(changes.updateStatus.newValue);
  if(changes.updateCheckResult?.newValue&&!busy&&!reloading)applyCheckResult(changes.updateCheckResult.newValue);
 });
 refresh().then(()=>run(()=>check(true))).catch(e=>message('directoryMsg','无法初始化：'+e.message,true));
})();
