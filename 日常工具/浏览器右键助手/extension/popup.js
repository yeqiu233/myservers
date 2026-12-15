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