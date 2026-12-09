/* Offline MP4 export provider. Load after player.js when using a local export pack. */
(() => {
'use strict';
function decode(str){
 if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(str);
 const data=new Uint8Array(Math.floor(str.length/4)*3);
 let at=0;
 for(let pos=0;pos<str.length;pos+=65536){
  const part=atob(str.slice(pos,pos+65536));
  for(let i=0;i<part.length;i++)data[at++]=part.charCodeAt(i)
 }
 return data.subarray(0,at)
}
function combine(video,pack){
 const sources=[video,decode(pack.other)],at=[0,0];
 const bytes=new Uint8Array(sources[0].length+sources[1].length);
 let out=0;
 for(const run of pack.runs){
  const k=Number(run<0),n=Math.abs(run),src=sources[k];
  if(!Number.isSafeInteger(n)||!n||at[k]+n>src.length)throw Error('导出资源不完整');
  bytes.set(src.subarray(at[k],at[k]+n),out);at[k]+=n;out+=n
 }
 if(out!==bytes.length)throw Error('导出资源与当前版本不匹配');
 return new Blob([bytes],{type:'video/mp4'})
}
function loadScript(url){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=url;script.onload=()=>{script.remove();resolve()};
  script.onerror=()=>{script.remove();reject(Error('导出资源加载失败，请保留 HTML 旁的播放器资源文件夹。'))};
  document.head.append(script)
 })
}
function packedExport(folder){
 const base=folder.replace(/\/?$/,'/');
 let video;
 return async(rate,report=()=>{})=>{
  const value=Math.round(rate*100);
  if(Math.abs(rate*100-value)>1e-6)throw Error('此倍速没有对应的导出资源');
  report('正在读取画面…');
  if(!video){
   await loadScript(base+'video.js');
   const info=window.HVP_VIDEO;delete window.HVP_VIDEO;
   if(typeof info==='string')video=decode(info);
   else{
    const bytes=new Uint8Array(info.size);let written=0;
    for(let n=0;n<info.parts;n++){
     report('正在读取画面 '+Math.round(n/info.parts*100)+'%');
     await loadScript(base+'video-'+n+'.js');
     const segment=decode(window.HVP_SEGMENT);delete window.HVP_SEGMENT;
     bytes.set(segment,written);written+=segment.length
    }
    if(written!==info.size)throw Error('视频资源缺失');
    video=bytes
   }
  }
  report('正在合成 '+rate+'×'+' MP4…');
  await loadScript(base+value+'.js');
  const pack=window.HVP_PART;delete window.HVP_PART;
  if(pack?.rate!==value)throw Error('未找到此倍速的导出资源');
  return combine(video,pack)
 }
}
window.HVP.packedExport=packedExport;
})();
