const version=chrome.runtime.getManifest().version;
document.querySelector('#ver').textContent='v'+version;
const button=document.querySelector('#check'),msg=document.querySelector('#msg');
function newer(a,b){
 const x=a.split('.').map(Number), y=b.split('.').map(Number);
 for(let i=0;i<4;i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);
 return false;
}
button.onclick=async()=>{
 button.disabled=true;
 msg.textContent='正在检查…';
 try{
  const response=await fetch('https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/extension/manifest.json?t='+Date.now(),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error();
  const {version:latest}=await response.json();
  if(!/^\d+(\.\d+){1,3}$/.test(latest))throw Error();
  download.textContent=(newer(latest,version)?'下载更新':'下载最新版')+' v'+latest+'（ZIP）';
  msg.textContent=newer(latest,version)?'发现 v'+latest+'，点击下方按钮下载更新包。':'当前已是最新版本。';
 }catch{msg.textContent='检查失败，请确认能访问 GitHub 后重试。'}
 finally{button.disabled=false}
};
const download=document.querySelector('#download');
download.onclick=async()=>{
 download.disabled=true;
 try{
  await chrome.downloads.download({url:'https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/ImageRight.zip?t='+Date.now(),filename:'ImageRight.zip',conflictAction:'uniquify'});
  msg.textContent='已开始下载，请在 Chrome 下载记录中查看进度。';
 }catch{msg.textContent='未能开始下载，请从安装说明页下载 ZIP。'}
 finally{download.disabled=false}
};
(async()=>{
 const $=id=>document.getElementById(id);
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const url=tab?.url||'',here=/^https?:/.test(url)?domain(url):'';
 let s=await settings();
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