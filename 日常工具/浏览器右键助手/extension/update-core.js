// 本地目录授权更新。只读取固定 GitHub 仓库的更新清单与 ZIP；不执行远程脚本。
const ImageRightUpdate=(()=>{
 const root='https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/';
 const apiRoot='https://api.github.com/repos/yeqiu233/myservers/contents/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/';
 const defaultSettings=Object.freeze({minutes:2,proxyEnabled:true,proxy:'https://gh-proxy.com'});
 const pendingChecks=new Map(),apiPauses=new Map();
 function normalizeSettings(value={},strict=false){
  value=value||{};
  const minutes=value.minutes??defaultSettings.minutes;
  const proxyEnabled=value.proxyEnabled??defaultSettings.proxyEnabled;
  let proxy=value.proxy??defaultSettings.proxy;
  try{
   if(!Number.isInteger(minutes)||minutes<0||minutes>1440||typeof proxyEnabled!=='boolean')fail('检测周期应为 0–1440 的整数分钟');
   if(typeof proxy!=='string'||!proxy.trim()||proxy.length>512)fail('请填写有效的 HTTPS 代理地址');
   const u=new URL(proxy.trim());
   if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.hostname||/\s/.test(proxy.trim()))fail('代理需为 HTTPS 地址，不含用户名、密码、查询参数或片段');
   proxy=u.href.replace(/\/+$/,'');
   return {minutes,proxyEnabled,proxy};
  }catch(e){if(strict)fail(e.message==='Invalid URL'?'请填写有效的 HTTPS 代理地址':e.message);return {...defaultSettings}}
 }
 async function settings(){
  try{const {updateSettings}=await chrome.storage.local.get('updateSettings');return normalizeSettings(updateSettings)}catch{return {...defaultSettings}}
 }
 const settingsKey=s=>JSON.stringify(s);
 function proxyURL(config,url){return config.proxy+'/'+url}

 const maxArchive=8*1024*1024,maxFile=4*1024*1024,maxTotal=16*1024*1024,maxFiles=64;
 const names=/^[a-z0-9][a-z0-9_.-]{0,95}\.(?:js|json|html|css|png|jpe?g|webp|svg|ico|txt)$/i;
 const hashPattern=/^[a-f0-9]{64}$/;
 const required=['manifest.json','worker.js','sites.js','image.js','popup.html','popup.js','update-core.js','update-worker.js','updater.html','updater.js','release-files.json'];
 const decoder=new TextDecoder('utf-8',{fatal:true});
 const permission={mode:'readwrite'};
 function fail(message){throw new Error(message)}
 function validName(name){return typeof name==='string'&&names.test(name)&&!name.includes('..')&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)}
 function validVersion(v){return typeof v==='string'&&/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(v)&&v.split('.').every(x=>Number(x)<=65535&&(x==='0'||!x.startsWith('0')))}
 function compare(a,b){
  if(!validVersion(a)||!validVersion(b))fail('版本号无效');
  const x=a.split('.').map(Number),y=b.split('.').map(Number);
  for(let i=0;i<4;i++){const n=(x[i]||0)-(y[i]||0);if(n)return Math.sign(n)}
  return 0;
 }
 function validateNames(list){
  if(!Array.isArray(list)||!list.length||list.length>maxFiles||list.some(x=>!validName(x))||new Set(list.map(x=>x.toLowerCase())).size!==list.length||required.some(x=>!list.includes(x)))fail('更新文件清单无效');
  return list;
 }
 function parseJSON(bytes){try{return JSON.parse(decoder.decode(bytes))}catch{fail('更新文件 JSON 无效')}}
 function integer(n,min,max){return Number.isSafeInteger(n)&&n>=min&&n<=max}
 function validateRelease(value){
  if(!value||value.schema!==1||!validVersion(value.version)||!hashPattern.test(value.sha256)||!integer(value.size,1,maxArchive)||!Array.isArray(value.files))fail('更新清单格式无效');
  if(value.archive!==undefined&&value.archive!=='updates/v'+value.version+'/ImageRight.zip')fail('更新包地址无效');
  validateNames(value.files.map(x=>x?.name));
  let total=0;
  for(const f of value.files){if(!hashPattern.test(f.sha256)||!integer(f.size,0,maxFile))fail('文件校验信息无效');total+=f.size}
  if(total>maxTotal)fail('更新包过大');
  return value;
 }
 async function digest(bytes){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 }
 function equal(a,b){return a!=null&&b!=null&&a.length===b.length&&a.every((v,i)=>v===b[i])}
 async function limited(stream,limit){
  const reader=stream.getReader(),parts=[];let size=0;
  try{
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail('文件超过大小限制')}parts.push(value)}
  }finally{reader.releaseLock()}
  const out=new Uint8Array(size);let pos=0;for(const p of parts){out.set(p,pos);pos+=p.length}return out;
 }
 async function fetchBytes(url,limit,remote=false,options={}){
  const res=await fetch(url,{cache:'no-store',credentials:'omit',redirect:options.proxy?'follow':'error',headers:options.headers,signal:AbortSignal.timeout(options.timeout||20000)});
  if(options.proxy&&res.url&&!res.url.startsWith('https://'))fail('代理返回非 HTTPS 地址');
  if(!res.ok||!res.body){
   const error=new Error(remote?'GitHub 更新文件访问失败（HTTP '+res.status+'）':'无法读取当前扩展文件');
   error.status=res.status;error.retryAfter=res.headers.get('Retry-After');error.rateReset=res.headers.get('X-RateLimit-Reset');throw error;
  }
  const length=Number(res.headers.get('Content-Length'));if(length>limit)fail('文件超过大小限制');
  return limited(res.body,limit);
 }
 function nonce(){return Date.now()+'-'+crypto.randomUUID()}
 async function pauseAPI(error,route){
  if(error.status!==403&&error.status!==429)return;
  const now=Date.now(),seconds=Number(error.retryAfter),reset=Number(error.rateReset)*1000;
  const requested=seconds>0?now+seconds*1000:reset>now?reset:now+120000;
  const until=Math.min(now+3600000,Math.max(now+60000,requested));
  apiPauses.set(route,until);
  try{
   if(route==='direct')await chrome.storage.session.set({updateApiPauseUntil:until});
   else await chrome.storage.session.set({updateProxyApiPause:{route,until}});
  }catch{}
 }
 async function apiBytes(file,limit,timeout=7000,config=null){
  if(file!=='update.json'&&file!=='ImageRight.zip'&&!/^updates\/v\d{1,5}(?:\.\d{1,5}){1,3}\/ImageRight\.zip$/.test(file))fail('更新文件路径无效');
  const route=config?config.proxy:'direct';
  try{
   const key=config?'updateProxyApiPause':'updateApiPauseUntil';
   const state=await chrome.storage.session.get(key);
   const stored=config?(state[key]?.route===route?state[key].until:0):state[key];
   apiPauses.set(route,Math.max(apiPauses.get(route)||0,Number(stored)||0));
  }catch{}
  if(Date.now()<(apiPauses.get(route)||0))fail('GitHub API 暂时限流');
  try{
   let url=apiRoot+file+'?ref=main&t='+nonce();
   if(config)url=proxyURL(config,url);
   const bytes=await fetchBytes(url,Math.ceil(limit*1.5)+4096,true,{proxy:!!config,timeout,headers:{Accept:'application/vnd.github.raw+json','Cache-Control':'no-cache'}});
   // 兼容返回普通 JSON/Base64 的 API 代理。
   if(bytes[0]===123){
    let obj;try{obj=JSON.parse(decoder.decode(bytes))}catch{}
    if(obj?.encoding==='base64'&&typeof obj.content==='string'){
     const decoded=atob(obj.content.replace(/\s/g,''));
     if(decoded.length>limit||(obj.size!==undefined&&(!integer(obj.size,0,limit)||obj.size!==decoded.length)))fail('GitHub API 文件长度不符');
     return Uint8Array.from(decoded,c=>c.charCodeAt(0));
    }
   }
   if(bytes.length>limit)fail('文件超过大小限制');
   return bytes;
  }catch(e){await pauseAPI(e,route);throw e}
 }
 function rawMeta(config=null){
  const url=root+'update.json?t='+nonce();
  return fetchBytes(config?proxyURL(config,url):url,128*1024,true,{proxy:!!config,timeout:7000,headers:{'Cache-Control':'no-cache'}});
 }
 function sameRelease(a,b){
  return a.version===b.version&&a.sha256===b.sha256&&a.size===b.size&&a.archive===b.archive&&
   a.files.length===b.files.length&&a.files.every(f=>b.files.some(g=>f.name===g.name&&f.size===g.size&&f.sha256===g.sha256));
 }
 async function fetchLatest(config){
  // 代理优先；并行官方线路避免代理缓存过期或不可用。比较所有有效版本。
  const routes=[];
  if(config.proxyEnabled)routes.push(['代理 API',true,()=>apiBytes('update.json',128*1024,7000,config)],['代理 Raw',true,()=>rawMeta(config)]);
  routes.push(['API',false,()=>apiBytes('update.json',128*1024)],['Raw',false,()=>rawMeta()]);
  const results=await Promise.allSettled(routes.map(async ([source,proxied,load])=>({...validateRelease(parseJSON(await load())),source,proxied})));
  const valid=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
  if(!valid.length)fail('无法检查更新：'+results.map((r,i)=>routes[i][0]+' '+(r.reason?.message||'不可用')).join('；'));
  valid.sort((a,b)=>compare(b.version,a.version));
  const newest=valid[0].version,same=valid.filter(v=>compare(v.version,newest)===0);
  const direct=same.find(v=>!v.proxied),proxy=same.find(v=>v.proxied);
  // 同版清单不一致时，以可访问的官方来源为准；代理包仍必须匹配该清单。
  const value=proxy&&(!direct||sameRelease(proxy,direct))?proxy:direct||proxy;
  return {...value,checkedAt:Date.now()};
 }
 async function latest(config=null){
  config=config||await settings();
  const key=settingsKey(config);
  if(!pendingChecks.has(key))pendingChecks.set(key,fetchLatest(config).finally(()=>pendingChecks.delete(key)));
  return pendingChecks.get(key);
 }
 // ZIP 只接受普通、单卷、未加密、平铺文件，拒绝路径穿越、重复名、异常长度和 ZIP64。
 async function unpack(bytes,release){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),len=bytes.length;
  const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
  let end=-1;
  for(let p=len-22;p>=Math.max(0,len-65557);p--){if(u32(p)===0x06054b50&&p+22+u16(p+20)===len){end=p;break}}
  if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail('不支持此 ZIP 格式');
  const count=u16(end+10),centralSize=u32(end+12),central=u32(end+16);
  if(count!==release.files.length||count>maxFiles||central+centralSize!==end)fail('ZIP 目录不匹配');
  const expected=new Map(release.files.map(x=>[x.name,x])),out=new Map(),ranges=[];
  let p=central;
  for(let i=0;i<count;i++){
   if(p+46>end||u32(p)!==0x02014b50)fail('ZIP 中央目录损坏');
   const flags=u16(p+8),method=u16(p+10),compressed=u32(p+20),size=u32(p+24),nameLength=u16(p+28),extra=u16(p+30),comment=u16(p+32),disk=u16(p+34),attrs=u32(p+38),offset=u32(p+42);
   const next=p+46+nameLength+extra+comment;
   if(next>end||disk||flags&~0x080e||![0,8].includes(method)||(attrs>>>16&0xf000)===0xa000)fail('ZIP 包含不受支持的文件');
   const name=decoder.decode(bytes.subarray(p+46,p+46+nameLength)),meta=expected.get(name);
   if(!validName(name)||!meta||out.has(name)||size!==meta.size||offset+30>central||u32(offset)!==0x04034b50)fail('ZIP 文件与清单不匹配');
   const localFlags=u16(offset+6),localMethod=u16(offset+8),localNameLength=u16(offset+26),localExtra=u16(offset+28),start=offset+30+localNameLength+localExtra,stop=start+compressed;
   if(localFlags!==flags||localMethod!==method||stop>central||decoder.decode(bytes.subarray(offset+30,offset+30+localNameLength))!==name||ranges.some(([a,b])=>offset<b&&stop>a))fail('ZIP 本地文件头无效');
   if(!(flags&8)&&(u32(offset+18)!==compressed||u32(offset+22)!==size))fail('ZIP 文件长度无效');
   ranges.push([offset,stop]);
   const data=bytes.subarray(start,stop);
   const plain=method===0?data.slice():await limited(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')),size);
   if(plain.length!==size||await digest(plain)!==meta.sha256)fail('文件校验失败：'+name);
   out.set(name,plain);p=next;
  }
  if(p!==end||out.size!==expected.size)fail('ZIP 文件数量不匹配');
  const manifest=parseJSON(out.get('manifest.json'));
  if(manifest.manifest_version!==3||manifest.name!=='图片右键助手'||manifest.version!==release.version||manifest.background?.service_worker!=='worker.js')fail('更新包不是匹配版本的图片右键助手');
  const actual=validateNames(parseJSON(out.get('release-files.json')));
  if(actual.length!==out.size||actual.some(n=>!out.has(n)))fail('包内文件清单不匹配');
  // 不允许更新时悄悄扩大当前扩展的常规权限；需要新增权限的版本由用户手动安装。
  const running=chrome.runtime.getManifest();
  if((manifest.key||'')!==(running.key||'')||(manifest.update_url||'')!==(running.update_url||''))fail('新版更改了扩展身份或更新来源，请手动安装');
  for(const key of ['permissions','host_permissions','optional_permissions','optional_host_permissions']){
   const before=new Set(running[key]||[]);if((manifest[key]||[]).some(x=>!before.has(x)))fail('新版需要新增扩展权限，请手动下载安装');
  }
  return out;
 }
 // 版本专属 ZIP 不随 main 的滚动最新版变化，避免清单与包命中不同 CDN 缓存。
 function archiveURL(release,legacy=false){
  validateRelease(release);
  const file=!legacy&&release.archive?release.archive:'ImageRight.zip';
  return root+file+'?v='+release.version+'&sha='+release.sha256+'&t='+Date.now()+'-'+crypto.randomUUID();
 }
 async function downloadArchive(release,config=null){
  validateRelease(release);config=config||await settings();
  const file=release.archive||'ImageRight.zip',routes=[];
  const raw=(legacy,proxy)=>fetchBytes(proxy?proxyURL(config,archiveURL(release,legacy)):archiveURL(release,legacy),maxArchive,true,{proxy,timeout:12000});
  if(config.proxyEnabled)routes.push(['代理 Raw',()=>raw(false,true)],['代理 API',()=>apiBytes(file,maxArchive,12000,config)]);
  routes.push(['Raw',()=>raw(false,false)],['API',()=>apiBytes(file,maxArchive,12000)]);
  if(release.archive){
   if(config.proxyEnabled)routes.push(['代理兼容包',()=>raw(true,true)]);
   routes.push(['Raw 兼容包',()=>raw(true,false)]);
  }
  let reason='';
  for(const [source,load] of routes){
   try{
    const bytes=await load(),actual=await digest(bytes);
    if(bytes.length===release.size&&actual===release.sha256)return {bytes,source};
    reason=source+'：应为 '+release.size+' 字节 / '+release.sha256.slice(0,12)+'，实际 '+bytes.length+' 字节 / '+actual.slice(0,12);
   }catch(e){reason=source+'：'+e.message}
  }
  fail('更新包未通过校验（已尝试 '+routes.length+' 条线路，未修改本地文件）。v'+release.version+'：'+reason+'。请检查代理或稍后重新检查更新。');
 }
 async function packageFiles(release){
  const {bytes}=await downloadArchive(release);
  return unpack(bytes,release);
 }
 let dbPromise;
 function db(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const request=indexedDB.open('image-right-update',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('state');
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  }).catch(e=>{dbPromise=null;throw e});
  return dbPromise;
 }
 async function state(op,key,value){
  const database=await db();
  return new Promise((resolve,reject)=>{
   const tx=database.transaction('state',op==='get'?'readonly':'readwrite'),store=tx.objectStore('state');
   const req=op==='get'?store.get(key):op==='put'?store.put(value,key):store.delete(key);
   tx.oncomplete=()=>resolve(req.result);tx.onerror=tx.onabort=()=>reject(tx.error||new Error('保存更新状态失败'));
  });
 }
 const get=key=>state('get',key),put=(key,value)=>state('put',key,value),del=key=>state('delete',key);
 async function granted(dir){return !!dir&&await dir.queryPermission(permission)==='granted'}
 async function localFile(dir,name){
  let handle;
  try{handle=await dir.getFileHandle(name)}catch(e){if(e.name==='NotFoundError')return null;throw e}
  const f=await handle.getFile();if(f.size>maxFile)fail('本地文件过大：'+name);
  return new Uint8Array(await f.arrayBuffer());
 }
 async function localPackage(){
  const list=validateNames(parseJSON(await fetchBytes(chrome.runtime.getURL('release-files.json'),128*1024)));
  const out=new Map();
  for(const name of list)out.set(name,await fetchBytes(chrome.runtime.getURL(name),maxFile));
  return out;
 }
 async function verifyDirectory(dir){
  if(!await granted(dir))fail('安装目录尚未获得读写权限，请先授权');
  const current=await localPackage();
  for(const [name,bytes] of current){
   if(!equal(await localFile(dir,name),bytes))fail('选择的目录与当前运行版本不一致：'+name+'。请选择 Chrome 实际加载的扩展目录');
  }
  return current;
 }
 async function write(dir,name,bytes){
  const handle=await dir.getFileHandle(name,{create:true}),w=await handle.createWritable();
  try{await w.write(bytes);await w.close()}catch(error){try{await w.abort()}catch{}throw error}
  if(!equal(await localFile(dir,name),bytes))fail('写入后校验失败：'+name);
 }
 async function remove(dir,name){try{await dir.removeEntry(name)}catch(e){if(e.name!=='NotFoundError')throw e}}
 // 授权后用未被引用的临时 JS 文件验证 Chrome 实际允许脚本写入。
 async function probeWritable(dir){
  const name='image-right-write-test-'+crypto.randomUUID()+'.js';
  if(await localFile(dir,name)!==null)fail('临时文件名冲突，请重试');
  try{await write(dir,name,new TextEncoder().encode('// ImageRight directory permission check\n'))}
  finally{await remove(dir,name)}
 }
 async function restore(journal){
  if(!await granted(journal.dir))fail('恢复旧版需要重新授权原安装目录');
  const errors=[];
  // 先恢复所有代码与资源，最后恢复旧 manifest；尽量不触碰未改变的文件。
  const entries=Object.entries(journal.original).sort(([a],[b])=>Number(a==='manifest.json')-Number(b==='manifest.json'));
  for(const [name,bytes] of entries){
   try{
    const actual=await localFile(journal.dir,name);
    if(bytes===null){if(actual!==null)await remove(journal.dir,name)}
    else if(!equal(actual,bytes))await write(journal.dir,name,bytes);
   }catch(e){errors.push(name+'：'+e.message)}
  }
  if(errors.length)fail('旧版恢复未完成：'+errors.join('；'));
  await del('journal');
 }
 async function verifyNew(journal){
  if(!await granted(journal.dir))return false;
  for(const f of journal.files){
   const b=await localFile(journal.dir,f.name);
   if(!b||b.length!==f.size||await digest(b)!==f.sha256)return false;
  }
  for(const name of journal.obsolete)if(await localFile(journal.dir,name)!==null)return false;
  return true;
 }
 async function recover(){
  const journal=await get('journal');if(!journal)return null;
  if(!await granted(journal.dir))fail('上次更新未完成，请重新授权原安装目录以恢复');
  if(await verifyNew(journal).catch(()=>false)){await del('journal');return {version:journal.to,completed:true}}
  await restore(journal);return {version:journal.from,completed:false};
 }
 async function install(dir,release){
  if(await get('journal'))fail('请先恢复上次未完成的更新');
  const currentVersion=chrome.runtime.getManifest().version;
  if(compare(release.version,currentVersion)<=0)fail('当前版本已是最新');
  const files=await packageFiles(release),original=await verifyDirectory(dir);
  for(const name of files.keys())if(!original.has(name)){
   if(await localFile(dir,name)!==null)fail('安装目录存在同名的非扩展文件：'+name);
   original.set(name,null);
  }
  const obsolete=[...original.keys()].filter(name=>original.get(name)!==null&&!files.has(name));
  const journal={dir,from:currentVersion,to:release.version,original:Object.fromEntries(original),files:release.files,obsolete};
  // 先持久化备份，确保即使更新页被关闭，后台仍可恢复；不删除用户的其他文件。
  await put('journal',journal);
  try{
   for(const [name,bytes] of files)if(name!=='manifest.json'&&!equal(original.get(name),bytes))await write(dir,name,bytes);
   for(const name of obsolete)await remove(dir,name);
   await write(dir,'manifest.json',files.get('manifest.json'));
   if(!await verifyNew(journal))fail('安装后校验失败');
   await del('journal');return release.version;
  }catch(e){
   try{await restore(journal)}catch(recovery){fail(e.message+'；'+recovery.message+'。请先不要卸载扩展，重新授权或手动覆盖 ZIP')}
   fail(e.message+'；已恢复旧版文件');
  }
 }
 return {root,permission,get,put,del,granted,compare,latest,archiveURL,downloadArchive,packageFiles,defaultSettings,settings,settingsKey,normalizeSettings,verifyDirectory,probeWritable,install,recover,validateRelease,unpack,digest};
})();
