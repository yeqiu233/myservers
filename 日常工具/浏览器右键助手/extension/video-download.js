(()=>{
 const $=id=>document.getElementById(id),status=$('status');
 let job,controller=null,objectURL=null,downloadId=null;
 function message(text,error=false){status.textContent=text;status.classList.toggle('error',error)}
 function release(){if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}}
 chrome.downloads.onChanged.addListener(change=>{
  if(change.id!==downloadId)return;
  if(change.state?.current==='complete'){message('下载完成。');release()}
  else if(change.state?.current==='interrupted'){message('浏览器下载中断，请重试。',true);release()}
 });
 $('start').onclick=async()=>{
  if(!job||controller)return;
  controller=new AbortController();const signal=controller.signal;
  $('start').disabled=true;$('cancel').disabled=false;$('progress').hidden=true;
  try{
   message('正在检测播放列表…');
   const plan=await ImageRightHLS.inspect(job.url,signal);
   $('progress').hidden=false;$('progress').value=0;
   const blob=await ImageRightHLS.download(plan,signal,(done,total,size)=>{
    $('progress').value=done/total*100;message('正在下载分片 '+done+'/'+total+' · '+(size/1024/1024).toFixed(1)+' MB');
   });
   if(signal.aborted)throw new DOMException('已取消','AbortError');
   release();objectURL=URL.createObjectURL(blob);
   downloadId=await chrome.downloads.download({url:objectURL,filename:job.title+'.'+plan.extension,saveAs:false,conflictAction:'uniquify'});
   message('视频已合并并交给浏览器下载，请等下载完成后再关闭此页。');
   const [item]=await chrome.downloads.search({id:downloadId});
   if(item?.state==='complete'){message('下载完成。');release()}
  }catch(e){release();const canceled=e.name==='AbortError'||/cancel|取消/i.test(e.message||'');message(canceled?'已取消下载或保存。':e.message+'。可复制播放地址。',!canceled)}
  finally{controller=null;$('start').disabled=false;$('cancel').disabled=true;}
 };
 $('cancel').onclick=()=>controller?.abort();
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(job.url);message('已复制播放地址。')}catch{message('复制失败：请在检测到的视频列表中复制。',true)}};
 (async()=>{
  const id=new URL(location.href).searchParams.get('id');
  if(!id||!/^[a-f0-9-]{36}$/i.test(id))throw Error('未找到视频下载任务');
  const key='videoJob:'+id,stored=await chrome.storage.session.get(key);
  job=stored[key];await chrome.storage.session.remove(key);
  if(!job||Date.now()-job.time>30*60*1000)throw Error('视频地址任务已过期，请回到原网页重新检测');
  $('title').textContent=job.title;
  message('准备就绪。普通 HLS 点播可合并为 TS 或 fMP4；若服务端需要登录、加密或独立音视频轨，则不会继续。');
  $('start').disabled=false;$('copy').disabled=false;
  if(job.confirmed)$('start').click();
 })().catch(e=>message(e.message,true));
})();
