// 本地目录授权更新。只读取固定 GitHub 仓库的更新清单与 ZIP；不执行远程脚本。
const ImageRightUpdate=(()=>{
 const root='https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/';
 const apiRoot='https://api.github.com/repos/yeqiu233/myservers/contents/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/';
 let apiPauseUntil=0,latestTask=null;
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
  const res=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',headers:options.headers,signal:AbortSignal.timeout(options.timeout||20000)});
  if(!res.ok||!res.body){
   const error=new Error(remote?'GitHub 更新文件访问失败（HTTP '+res.status+'）':'无法读取当前扩展文件');
   error.status=res.status;error.retryAfter=res.headers.get('Retry-After');error.rateReset=res.headers.get('X-RateLimit-Reset');throw error;
  }
  const length=Number(res.headers.get('Content-Length'));if(length>limit)fail('文件超过大小限制');
  return limited(res.body,limit);
 }
 function nonce(){return Date.now()+'-'+crypto.randomUUID()}
 async function pauseAPI(error){
  if(error.status!==403&&error.status!==429)return;
  const now=Date.now(),seconds=Number(error.retryAfter),reset=Number(error.rateReset)*1000;
  const requested=seconds>0?now+seconds*1000:reset>now?reset:now+120000;
  apiPauseUntil=Math.min(now+3600000,Math.max(now+60000,requested));
  try{await chrome.storage.session.set({updateApiPauseUntil:apiPauseUntil})}catch{}
 }
 async function apiBytes(file,limit,timeout=7000){
  // 只访问固定仓库的更新清单或经校验的版本专属 ZIP，无需登录或 Token。
  if(file!=='update.json'&&file!=='ImageRight.zip'&&!/^updates\/v\d{1,5}(?:\.\d{1,5}){1,3}\/ImageRight\.zip$/.test(file))fail('更新文件路径无效');
  try{const state=await chrome.storage.session.get('updateApiPauseUntil');apiPauseUntil=Math.max(apiPauseUntil,Number(state.updateApiPauseUntil)||0)}catch{}
  if(Date.now()<apiPauseUntil)fail('GitHub API 暂时限流');
  try{
   const bytes=await fetchBytes(apiRoot+file+'?ref=main&t='+nonce(),Math.ceil(limit*1.5)+4096,true,{timeout,headers:{Accept:'application/vnd.github.raw+json','Cache-Control':'no-cache'}});
   // 兼容返回普通 JSON/Base64 的 API 代理，同时继续验证文件实际长度和 SHA-256。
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
  }catch(e){await pauseAPI(e);throw e}
 }
 async function fetchLatest(){
  // REST API 与 Raw CDN 并行取清单，选有效且版本号较新的响应；Raw 缓存落后也能发现更新。
  const [api,raw]=await Promise.allSettled([
   apiBytes('update.json',128*1024).then(b=>validateRelease(parseJSON(b))),
   fetchBytes(root+'update.json?t='+nonce(),128*1024,true,{timeout:7000,headers:{'Cache-Control':'no-cache'}}).then(b=>validateRelease(parseJSON(b)))
  ]);
  if(api.status!=='fulfilled'&&raw.status!=='fulfilled')fail('无法检查 GitHub 更新：'+(api.reason?.message||'API 不可用')+'；'+(raw.reason?.message||'Raw 不可用'));
  const useAPI=api.status==='fulfilled'&&(raw.status!=='fulfilled'||compare(api.value.version,raw.value.version)>=0);
  const value=useAPI?api.value:raw.value;
  return {...value,source:useAPI?'API':'Raw',checkedAt:Date.now()};
 }
 function latest(){
  // 合并同一时刻的多个手动/自动检查，不缓存用户主动检查的结果。
  if(!latestTask)latestTask=fetchLatest().finally(()=>{latestTask=null});
  return latestTask;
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
 async function packageFiles(release){
  validateRelease(release);
  let reason='';
  for(let attempt=0;attempt<3;attempt++){
   if(attempt)await new Promise(resolve=>setTimeout(resolve,attempt*750));
   let bytes;
   try{
    // 仅最后一次可尝试兼容的根目录 ZIP，任何来源都必须匹配 SHA-256。
    bytes=attempt===1?await apiBytes(release.archive||'ImageRight.zip',maxArchive,20000):await fetchBytes(archiveURL(release,attempt===2),maxArchive,true);
   }catch(e){reason=e.message;continue}
   const actual=await digest(bytes);
   if(bytes.length===release.size&&actual===release.sha256)return unpack(bytes,release);
   reason='应为 '+release.size+' 字节 / '+release.sha256.slice(0,12)+'，实际 '+bytes.length+' 字节 / '+actual.slice(0,12);
  }
  fail('更新包未通过校验（已重试 3 次，未修改本地文件）。v'+release.version+'：'+reason+'。请稍后重新检查更新，或下载对应版本 ZIP。');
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
 return {root,permission,get,put,del,granted,compare,latest,archiveURL,packageFiles,verifyDirectory,probeWritable,install,recover,validateRelease,unpack,digest};
})();
