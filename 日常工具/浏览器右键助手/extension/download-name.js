// 在当前网页先确认文件名；此脚本不访问媒体地址、不发起网络下载。
(()=>{
 if(globalThis.__imageRightDownloadName)return;
 globalThis.__imageRightDownloadName=true;
 let current=null;
 function show(job){
  current?.dismiss();
  const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
  host.style.cssText='all:initial!important;display:block!important;';
  const style=document.createElement('style');
  style.textContent=`
   :host{color-scheme:light}
   dialog{box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-width:none;padding:24px;border:1px solid #e0e8e5;border-radius:16px;background:#fff;color:#203a33;box-shadow:0 16px 52px #16372b38;font:14px/1.5 system-ui,-apple-system,"Microsoft YaHei",sans-serif}
   dialog::backdrop{background:#11292366}h2{font-size:18px;margin:0 0 20px;font-weight:650}label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
   .field{display:flex;align-items:center;gap:8px;border:1px solid #ccdcd5;border-radius:9px;padding:0 10px;background:#fff}
   .field:focus-within{border-color:#08745c;box-shadow:0 0 0 3px #08745c19}
   input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:#203a33;padding:12px 0;font:inherit;width:100%}
   .suffix{color:#647970;white-space:nowrap;font:13px system-ui}
   .hint{margin:9px 0 16px;color:#697d75;font-size:12px}
   .error{color:#b24337;font-size:12px;margin:0 0 12px;overflow-wrap:anywhere} .error:empty{display:none}
   .actions{display:flex;justify-content:flex-end;gap:8px}
   button{cursor:pointer;border:1px solid #d6e2dc;border-radius:9px;padding:9px 19px;background:#f6f9f7;color:#34574a;font:600 13px/1.5 system-ui}
   button.primary{background:#08745c;color:white;border-color:#08745c}button:disabled{opacity:.5;cursor:default}
  `;
  const el=(tag,props={})=>Object.assign(document.createElement(tag),props);
  const dialog=el('dialog'),form=el('form'),heading=el('h2',{textContent:job.kind==='image'?'下载高清原图':'下载视频'});
  const label=el('label',{textContent:'文件名',htmlFor:'filename'});
  const field=el('div',{className:'field'}),input=el('input',{id:'filename',type:'text',value:job.base,maxLength:150,autocomplete:'off',spellcheck:false});
  const suffix=el('span',{className:'suffix',textContent:job.ext||'自动识别'});
  const hint=el('p',{className:'hint',textContent:'保存到浏览器默认下载目录'});
  const error=el('p',{className:'error'});error.setAttribute('role','alert');
  const actions=el('div',{className:'actions'}),cancel=el('button',{type:'button',textContent:'取消'}),download=el('button',{type:'submit',textContent:'下载',className:'primary'});
  field.append(input,suffix);actions.append(cancel,download);form.append(heading,label,field,hint,error,actions);dialog.append(form);root.append(style,dialog);
  heading.id='downloadHeading';dialog.setAttribute('aria-labelledby',heading.id);
  let finished=false,busy=false;
  function dismiss(notify=true){
   if(finished)return;finished=true;
   if(dialog.open)dialog.close();
   host.remove();if(current?.dismiss===dismiss)current=null;
   if(notify)chrome.runtime.sendMessage({type:'downloadNameCancel',id:job.id}).catch(()=>{});
  }
  function stop(e){e.stopPropagation()}
  for(const type of ['keydown','keyup','keypress','pointerdown','click'])dialog.addEventListener(type,stop);
  cancel.onclick=()=>dismiss();
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)dismiss()});
  dialog.addEventListener('close',()=>{if(!finished)dismiss()});
  input.addEventListener('input',()=>{error.textContent=''});
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||finished)return;
   if(!input.value.trim()){error.textContent='请输入文件名';input.focus();return}
   busy=true;download.disabled=cancel.disabled=input.disabled=true;error.textContent='';
   try{
    const r=await chrome.runtime.sendMessage({type:'downloadNameConfirm',id:job.id,name:input.value});
    if(!r?.ok)throw Error(r?.error||'下载失败，请重试');
    dismiss(false);
   }catch(e){error.textContent=e.message||'下载失败，请重试';download.disabled=cancel.disabled=input.disabled=false;busy=false;input.focus()}
  };
  document.documentElement.append(host);current={dismiss};
  try{dialog.showModal();input.focus();input.select()}catch(e){dismiss();throw e}
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.type!=='downloadNamePrompt')return;
  try{show(msg);reply({ok:true})}catch(e){reply({ok:false,error:e.message})}
 });
})();
