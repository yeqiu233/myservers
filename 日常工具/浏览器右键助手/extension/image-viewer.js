(()=>{
 const $=id=>document.getElementById(id),photo=$('photo'),dialog=$('nameDialog'),field=$('filename');
 const id=new URL(location.href).searchParams.get('id');
 let urls=[],index=0,native=false,noticeTimer,downloadIndex=null,busy=false,thumbs=[];
 function status(text='',temporary=false){clearTimeout(noticeTimer);$('notice').textContent=text;if(temporary)noticeTimer=setTimeout(()=>$('notice').textContent='',1800)}
 function show(i){
  if(!urls.length)return;
  index=(i+urls.length)%urls.length;
  $('count').textContent=(index+1)+' / '+urls.length;
  status();
  photo.hidden=false;photo.src=urls[index];
  $('viewport').scrollTo(0,0);
  thumbs.forEach((b,n)=>b.setAttribute('aria-current',n===index?'true':'false'));
  thumbs[index]?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function send(type,i,name){return chrome.runtime.sendMessage({type,id,index:i,name}).then(r=>{if(!r?.ok)throw Error(r?.error||'操作失败，请重试');return r})}
 $('prev').onclick=()=>show(index-1);$('next').onclick=()=>show(index+1);
 document.addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target?.tagName==='INPUT')return;
  if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}
  else if(e.key==='ArrowRight'){e.preventDefault();show(index+1)}
  else if(e.key==='Home'){e.preventDefault();show(0)}
  else if(e.key==='End'){e.preventDefault();show(urls.length-1)}
 });
 $('fit').onclick=()=>{native=!native;$('viewport').classList.toggle('native',native);$('fit').textContent=native?'适应屏幕':'原始尺寸'};
 photo.addEventListener('dblclick',()=>$('fit').click());
 photo.addEventListener('error',()=>status('原图加载失败，可点击“打开原图”尝试直接访问。'));
 $('raw').onclick=()=>chrome.tabs.create({url:urls[index]}).catch(()=>status('无法打开原图，请稍后重试。',true));
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(urls[index]);status('已复制高清原图地址',true)}catch{status('复制失败，可先打开原图复制地址。',true)}};
 $('download').onclick=async()=>{
  const i=index;$('download').disabled=true;
  try{
   const parts=await send('galleryFilename',i);downloadIndex=i;field.value=parts.base;
   $('suffix').textContent=parts.ext||'自动识别';$('error').textContent='';dialog.showModal();field.focus();field.select();
  }catch(e){status(e.message,true)}finally{$('download').disabled=false}
 };
 $('cancel').onclick=()=>{if(!busy)dialog.close()};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('nameForm').onsubmit=async e=>{
  e.preventDefault();if(busy||downloadIndex===null)return;
  if(!field.value.trim()){$('error').textContent='请输入文件名';return}
  busy=true;field.disabled=$('cancel').disabled=$('confirm').disabled=true;
  try{await send('galleryDownload',downloadIndex,field.value);dialog.close();status('已提交下载',true)}
  catch(e){$('error').textContent=e.message}
  finally{busy=false;field.disabled=$('cancel').disabled=$('confirm').disabled=false}
 };
 (async()=>{
  if(!id||!/^[a-f0-9-]{36}$/i.test(id))throw Error('找不到图片查看任务');
  const key='galleryJob:'+id,stored=await chrome.storage.session.get(key),job=stored[key];
  if(!job||!Array.isArray(job.urls)||!job.urls.length)throw Error('图片查看任务已失效，请回到商品页重新打开');
  urls=job.urls;
  for(const [i,url] of urls.entries()){
   const b=document.createElement('button');b.className='thumb';b.title='第 '+(i+1)+' 张';b.setAttribute('aria-label',b.title);
   const img=new Image();img.alt=String(i+1);img.referrerPolicy='no-referrer';img.src=url;b.append(img);b.onclick=()=>show(i);$('thumbs').append(b);thumbs.push(b);
  }
  $('prev').disabled=$('next').disabled=urls.length<2;
  for(const name of ['fit','raw','copy','download'])$(name).disabled=false;
  show(Number.isInteger(job.index)&&job.index>=0&&job.index<urls.length?job.index:0);
  if(job.expected>urls.length)status('页面目前只提供 '+urls.length+' / '+job.expected+' 张可识别原图。');
 })().catch(e=>{$('count').textContent='无法查看图片';status(e.message)});
})();
