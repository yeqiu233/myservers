// 仅处理公开、同源、未加密、单轨复用的 HLS 点播，不绕过 DRM 或登录限制。
const ImageRightHLS=(()=>{
 const maxSegments=600,maxBytes=200*1024*1024,maxSegment=32*1024*1024;
 function fail(msg){throw Error(msg)}
 function safeURL(raw,base){
  const u=new URL(raw,base);
  if(!/^https?:$/.test(u.protocol)||u.username||u.password)fail('播放地址协议不受支持');
  if(base&&u.origin!==new URL(base).origin)fail('视频分片来自其他域名，暂不支持自动合并');
  return u.href;
 }
 function attributes(line){
  const out={};
  for(const m of line.slice(line.indexOf(':')+1).matchAll(/([A-Z0-9-]+)=("(?:[^"]*)"|[^,]*)/g))out[m[1]]=m[2].startsWith('"')?m[2].slice(1,-1):m[2];
  return out;
 }
 function parse(text,url){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(lines[0]!=='#EXTM3U')fail('服务器没有返回有效的 M3U8 播放列表');
  for(const line of lines){
   if((/^#EXT-X-KEY(?::|$)/.test(line)&&attributes(line).METHOD!=='NONE')||/^#EXT-X-SESSION-KEY(?::|$)/.test(line))fail('此视频包含加密或 DRM，不支持下载');
   if(/^#EXT-X-(?:BYTERANGE|DISCONTINUITY(?:-SEQUENCE)?|I-FRAMES-ONLY|GAP|PART|PRELOAD-HINT)(?::|$)/.test(line))fail('暂不支持该分片格式或不连续播放列表');
  }
  const variants=[];
  for(let i=0;i<lines.length;i++)if(lines[i].startsWith('#EXT-X-STREAM-INF:')){
   const a=attributes(lines[i]),uri=lines[i+1];
   if(!uri||uri.startsWith('#'))fail('主播放列表不完整');
   if(a.AUDIO||a.VIDEO)continue;
   if(a.CODECS&&!/(?:avc|hvc|hev|vp0|vp8|vp9|av01)/i.test(a.CODECS))continue;
   variants.push({url:safeURL(uri,url),bandwidth:Number(a['AVERAGE-BANDWIDTH']||a.BANDWIDTH)||0});
  }
  if(lines.some(l=>l.startsWith('#EXT-X-STREAM-INF:'))){
   if(!variants.length)fail('独立音视频轨或音频播放列表，暂不支持自动合并');
   variants.sort((a,b)=>b.bandwidth-a.bandwidth);
   return {variant:variants[0].url};
  }
  if(!lines.includes('#EXT-X-ENDLIST'))fail('直播或尚未结束的流媒体暂不支持下载');
  let init='',duration=false;const segments=[];
  for(const line of lines){
   if(line.startsWith('#EXT-X-MAP:')){
    const a=attributes(line);
    if(!a.URI||a.BYTERANGE)fail('初始化分片格式不受支持');
    const next=safeURL(a.URI,url);if(init&&next!==init)fail('含多个初始化分片，暂不支持');
    if(segments.length&&!init)fail('初始化分片位置无效');
    init=next;
   }else if(line.startsWith('#EXTINF:'))duration=true;
   else if(!line.startsWith('#')){
    if(!duration)fail('播放列表含未识别的分片');
    segments.push(safeURL(line,url));duration=false;
    if(segments.length>maxSegments)fail('分片数量超过限制（600 个）');
   }
  }
  if(!segments.length||duration)fail('播放列表没有完整视频分片');
  return {init,segments,extension:init?'mp4':'ts'};
 }
 async function fetchLimited(url,limit,signal){
  const r=await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
  if(!r.ok||!r.body)fail('无法下载媒体（HTTP '+r.status+'）。地址可能已过期或需要授权');
  if(Number(r.headers.get('Content-Length'))>limit)fail('视频超过大小限制（200 MB）');
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{
   while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail('视频超过大小限制（200 MB）')}chunks.push(value)}
  }finally{reader.releaseLock()}
  return new Blob(chunks);
 }
 async function inspect(url,signal){
  let next=safeURL(url),seen=new Set();
  for(let i=0;i<4;i++){
   if(seen.has(next))fail('播放列表循环引用');seen.add(next);
   const blob=await fetchLimited(next,2*1024*1024,signal);
   const result=parse(await blob.text(),next);
   if(!result.variant)return result;
   next=result.variant;
  }
  fail('播放列表嵌套过深');
 }
 async function verifyPart(blob,ext,init=false){
  const bytes=new Uint8Array(await blob.slice(0,600).arrayBuffer());
  if(ext==='ts'){
   if(bytes.length<188||bytes[0]!==0x47||bytes.length>188&&bytes[188]!==0x47||bytes.length>376&&bytes[376]!==0x47)fail('分片不是可合并的 MPEG-TS 视频');
  }else{
   const box=String.fromCharCode(...bytes.slice(4,8));
   if(bytes.length<8||!(init?['ftyp','moov']:['styp','moof','sidx','emsg','prft']).includes(box))fail('分片不是可合并的 fMP4 视频');
  }
 }
 async function download(plan,signal,progress){
  const chunks=[],parts=plan.init?[plan.init,...plan.segments]:plan.segments;let total=0;
  for(let i=0;i<parts.length;i++){
   if(signal.aborted)throw new DOMException('已取消','AbortError');
   const blob=await fetchLimited(parts[i],Math.min(maxSegment,maxBytes-total),signal);
   await verifyPart(blob,plan.extension,!!plan.init&&i===0);
   total+=blob.size;chunks.push(blob);
   progress?.(i+1,parts.length,total);
  }
  return new Blob(chunks,{type:plan.extension==='mp4'?'video/mp4':'video/mp2t'});
 }
 return {parse,inspect,download};
})();
