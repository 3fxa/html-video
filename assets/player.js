/* Reusable HTML video preview. Input timestamps always use the original media clock. */
(() => {
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const pad=n=>String(n).padStart(2,'0');
const clock=n=>pad(Math.floor(n/60))+':'+pad(Math.floor(n%60));
const rateLabel=n=>String(Number(n.toFixed(2)))+'×';
const icons={
 save:'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
 full:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5',
 reset:'M4 9a8 8 0 1 1 0 6m0-11v5h5',hide:'M5 5h14v14H5zM14 5v14'
};
const icon=k=>'<svg class="hv-'+k+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const btn=(id,name,k,txt='')=>'<button type="button" data-id="'+id+'" title="'+name+'" aria-label="'+name+'">'+icon(k)+txt+'</button>';
// Navigation follows editorial scenes. Never mutate the raw rendering cues.
function groupShots(parts){
 const grouped=[];
 const signature=part=>part.sceneId!=null ? 'id:'+part.sceneId :
  part.section&&part.layout&&part.action ? JSON.stringify([part.section,part.layout,part.action]) : null;
 for(const part of parts){
  const last=grouped.at(-1),key=signature(part);
  if(last&&key!==null&&!part.newShot&&key===signature(last)&&Math.abs(last.end-part.start)<.002){
   last.end=part.end;
   if(!last.samples)last.samples=[{start:last.start,thumb:last.thumb}];
   last.samples.push(...(part.samples||[{start:part.start,thumb:part.thumb}]))
  }else grouped.push({...part,...(part.samples?{samples:part.samples.slice()}:{}),label:part.sceneLabel||part.label})
 }
 return grouped
}
const rateStops=Array.from({length:21},(_,i)=>({x:i*3.75,rate:(100+i*5)/100}))
 .concat([{x:87.5,rate:2.5},{x:100,rate:3}]);
function stopAt(x){
 return x<=75?clamp(Math.round(x/3.75),0,20):20+clamp(Math.round((x-75)/12.5),0,2)
}
// Both orientations assemble the same regions. CSS assigns their positions.
function headerTemplate(canExport){
 const label='<span>导出 MP4 · <span data-id="estimate"></span></span>';
 return `<header class="hv-head">
  <strong data-id="title"></strong>
  ${canExport?btn('save','按当前倍速导出完整 MP4','save',label):''}
 </header>`;
}
function controlsTemplate(duration){
 return `<div class="hv-controls" data-id="controls">
  <input class="hv-progress" data-id="progress" type="range" min="0" max="${duration}" step="any" value="0" aria-label="播放进度" disabled>
  <div class="hv-controlrow">
  ${btn('reset','回到片头','reset')}
  <time><b data-id="clock">00:00</b> / ${clock(duration)}</time>
  <div class="hv-speed" data-id="speed">
   <button type="button" data-id="speedButton" aria-expanded="false" title="播放与导出倍速">1×</button>
   <div class="hv-speed-panel" data-id="speedPanel" role="group" aria-label="选择倍速" hidden>
    <div class="hv-speedscale">
     <input type="range" aria-label="播放与导出倍速" data-id="rate" min="0" max="100" step=".25" value="0">
     <div class="hv-stops" data-id="stops"></div>
     <output data-id="value"></output>
    </div>
   </div>
  </div>
  ${btn('full','全屏预览（F）','full')}
  </div>
 </div>`;
}
function timelineTemplate(){
 return `<section class="hv-edit" data-id="edit" aria-label="镜头时间轴">
  <div class="hv-strip-handle hv-height-handle hv-panel-handle" data-id="stripHandle" role="separator" tabindex="0"
   aria-label="调整镜头缩略图高度" aria-orientation="horizontal" aria-valuemin="48" aria-valuemax="280"
   title="上下拖动调整缩略图高度"></div>
  <div class="hv-timeline"><div data-id="scroll" class="hv-scroll">
   <div data-id="track" class="hv-track" role="group" aria-label="镜头缩略图，按加号或减号缩放" tabindex="0">
    <div class="hv-clips" data-id="clips"></div><i class="hv-mark" data-id="mark" aria-hidden="true"></i>
   </div>
  </div><output class="hv-hover-time" data-id="hoverTime" aria-hidden="true" hidden></output></div>
 </section>`;
}
const transcriptTemplate='<aside class="hv-copy"><div class="hv-lines" data-id="lines" aria-label="完整口播稿"></div></aside>';
const dividerTemplate='<div class="hv-divider hv-panel-handle" data-id="divider" role="separator" aria-label="调整画面与口播稿宽度" aria-orientation="vertical" aria-valuemin="28" aria-valuemax="72" aria-valuenow="50" tabindex="0"></div>';
function previewTemplate(duration,hasText,canExport){
 return `${headerTemplate(canExport)}
 <div class="hv-deck" data-id="deck">
  <section class="hv-left">
   <div class="hv-stage" data-id="stage"></div>
   ${hasText?`<div class="hv-stage-handle hv-height-handle hv-panel-handle" data-id="stageHandle" role="separator" tabindex="0"
    aria-label="调整预览画面高度" aria-orientation="horizontal" title="上下拖动调整画面高度"></div>`:''}
   ${controlsTemplate(duration)}
  </section>
  ${hasText?dividerTemplate:''}
  <div class="hv-stack">
   ${timelineTemplate()}
   ${hasText?transcriptTemplate:''}
  </div>
 </div>
 <div class="hv-toast" data-id="notice" role="status" hidden></div>`;
}
function mount(root,opt){
 const {frame,title,duration:D,cues=[]}=opt,shots=groupShots(opt.shots);
 if(!shots.length||shots.some(s=>!(s.end>s.start)))throw Error('需要有效的镜头起止时间');
 const hasText=!!cues.length;
 const storageKey='html-video:playback:'+ (opt.storageKey??window.location?.pathname+'#'+(root.id||'player'));
 let storage,saved;
 try {
  storage=window.localStorage;
  saved=JSON.parse(storage.getItem(storageKey));
 } catch {}
 const startTime=Number.isFinite(opt.startTime)?opt.startTime:saved?.time;
 const initialTime=Number.isFinite(startTime)?clamp(startTime,0,D):0;
 root.classList.add('hvp');if(!hasText)root.classList.add('hv-silent');
 root.insertAdjacentHTML('beforeend',previewTemplate(D,hasText,typeof opt.exportVideo==='function'));
 const el=k=>root.querySelector('[data-id="'+k+'"]');
 const {seek,toggle}=opt,scroll=el('scroll'),track=el('track'),lines=el('lines'),mark=el('mark');
 let time=0,playing=false,ready=false,current=-1,spoken=-1,zoom=1,rate=1,drag=null,manualUntil=0,quietTimer,noticeTimer,downloadURL,saving=false;
 let browsingTimeline=false,lastSave=0,lastSaved;
 function rememberPlayback(force=false){
  if(!ready||!storage)return;
  const now=Date.now();
  if(!force&&now-lastSave<750)return;
  const value=JSON.stringify({time:Math.round(time*100)/100,rate});
  if(value===lastSaved)return;
  try {
   storage.setItem(storageKey,value);
   lastSave=now;
   lastSaved=value;
  } catch {
   storage=null;
  }
 }
 el('title').textContent=title;el('stage').append(frame);frame.classList.add('hv-frame');
 frame.tabIndex=0;
 frame.setAttribute('aria-keyshortcuts','Space Enter');
 const save=el('save'),rateInput=el('rate'),progress=el('progress');
 const speed=el('speed'),speedButton=el('speedButton'),speedPanel=el('speedPanel');
 if(save)save.disabled=true;
 const posters=[];
 const clips=shots.map((s,i)=>{
  const b=document.createElement('button');b.type='button';b.dataset.shot=i;
  b.style.left=(100*s.start/D)+'%';b.style.width=(100*(s.end-s.start)/D)+'%';
  b.setAttribute('aria-label',clock(s.start)+' – '+clock(s.end));
  const img=document.createElement('img');img.src=s.thumb;img.alt='';img.draggable=false;posters.push(img);
  b.append(img);
  b.onclick=e=>{if(e.detail===0)jump(i)};
  el('clips').append(b);return b
 });
 const sentences=cues.map((c,i)=>{
  const b=document.createElement('button');b.type='button';
  const stamp=document.createElement('time'),text=document.createElement('span');
  stamp.textContent=clock(c.start);text.textContent=c.text;
  b.append(text,stamp);b.onclick=()=>go(c.start);lines.append(b);return b
 });
 const indexAt=(list,t)=>{let i=list.length-1;while(i>0&&list[i].start>t+1e-6)i--;return i};
 function centerSentence(force){
  if(!lines||spoken<0||(!force&&Date.now()<manualUntil))return;
  const b=sentences[spoken],y=b.offsetTop,h=lines.clientHeight;
  if(force||y<lines.scrollTop+3||y+b.offsetHeight>lines.scrollTop+h-5)
   lines.scrollTop=Math.max(0,y-(h-b.offsetHeight)*.35)
 }
 if(lines){
  for(const event of ['wheel','touchmove'])lines.addEventListener(event,()=>manualUntil=Date.now()+3200,{passive:true})
 }
 function update(t,running=playing,force=false){
  time=clamp(t,0,D);
  const i=indexAt(shots,time),j=indexAt(cues,time);
  if(playing!==running||force){
   playing=running;root.classList.toggle('is-playing',playing);wake();
   frame.title=playing?'点击暂停（空格）':'点击播放（空格）';
  }
  mark.hidden=time<=0||time>=D;
  mark.style.left=(100*time/D)+'%';
  const samples=shots[i].samples;
  if(samples?.length){
   const sample=samples[indexAt(samples,time)];
   if(posters[i].dataset.source!==sample.thumb){
    posters[i].dataset.source=sample.thumb;posters[i].src=sample.thumb
   }
  }
  const code=clock(time);
  progress.value=String(time);
  progress.style.setProperty('--fill',(100*time/D)+'%');
  progress.setAttribute('aria-valuetext',code+' / '+clock(D));
  if(el('clock').textContent!==code)el('clock').textContent=code;
  if(current!==i||force){
   clips[current]?.removeAttribute('aria-current');current=i;clips[i].setAttribute('aria-current','true');
  }
  if(lines&&(spoken!==j||force)){
   sentences[spoken]?.removeAttribute('aria-current');spoken=j;
   sentences[j].setAttribute('aria-current','true');
   centerSentence(force)
  }
  if(!drag&&zoom>1&&(force||(running&&!browsingTimeline))){
   const x=time/D*track.clientWidth;
   if(x<scroll.scrollLeft||x>scroll.scrollLeft+scroll.clientWidth-2)
    scroll.scrollLeft=Math.max(0,x-scroll.clientWidth*.24)
  }
  rememberPlayback(force||!running);
 }
 function go(t){
  if(!ready)return;
  manualUntil=0;const n=clamp(t,0,D);update(n,playing,true);seek(n)
 }
 progress.oninput=()=>go(Number(progress.value));
 progress.onkeydown=event=>{
  const position={ArrowLeft:time-5,ArrowRight:time+5,Home:0,End:D}[event.key];
  if(position===undefined)return;
  event.preventDefault();
  go(position);
 };
 const jump=i=>{const s=shots[clamp(i,0,shots.length-1)];go(s.focus??s.start)};
 let rateIndex=-1;
 function changeRate(){
  const idx=stopAt(Number(rateInput.value)),stop=rateStops[idx];
  rateInput.value=String(stop.x);
  if(rateIndex===idx)return;
  rateIndex=idx;rate=stop.rate;
  speedButton.textContent=rateLabel(rate);
  rateInput.style.setProperty('--fill',stop.x+'%');
  el('value').style.left='calc(' + stop.x + '% + ' + (6.5 - stop.x * .13) + 'px)';
  el('value').textContent=rateLabel(rate);rateInput.setAttribute('aria-valuetext',rateLabel(rate));
  for(const {button,index} of anchors)button.setAttribute('aria-pressed',String(idx===index));
  if(save){
   const estimate=clock(Math.round(D/rate));
   el('estimate').textContent=estimate;
   save.title='按 '+rateLabel(rate)+' 导出整片 · '+estimate;
   save.setAttribute('aria-label',save.title);
  }
  opt.rate(rate);
  rememberPlayback(true);
 }
 function setStop(idx){rateInput.value=String(rateStops[clamp(idx,0,22)].x);changeRate()}
 const anchors=[];
 for(const [index,stop] of rateStops.entries()){
  const major=[0,20,22].includes(index);
  const tick=document.createElement(major?'button':'i');
  tick.style.left=stop.x+'%';
  if(major){
   tick.type='button';tick.textContent=stop.rate+'×';tick.title='切换到 '+stop.rate+' 倍速';
   tick.onclick=()=>{
    setStop(index);
    confirmRate();
   };
   anchors.push({index,button:tick})
  }else tick.className=index%2===0?'hv-tenth':'';
  el('stops').append(tick)
 }
 rateInput.onkeydown=e=>{
  if(e.key==='Enter'){
   e.preventDefault();
   confirmRate();
   return;
  }
  const key={ArrowLeft:rateIndex-1,ArrowDown:rateIndex-1,ArrowRight:rateIndex+1,ArrowUp:rateIndex+1,Home:0,End:22,PageDown:rateIndex-5,PageUp:rateIndex+5}[e.key];
  if(key!==undefined){e.preventDefault();e.stopPropagation();setStop(key)}
 };
 function scale(z,anchor){
  const viewportWidth=scroll.clientWidth,trackWidth=track.clientWidth;
  if(!viewportWidth||!trackWidth)return;
  const x=clamp(anchor??(time/D*trackWidth-scroll.scrollLeft),0,viewportWidth);
  const ratio=(scroll.scrollLeft+x)/trackWidth;
  zoom=clamp(z,1,16);track.style.width=(100*zoom)+'%';
  root.style.setProperty('--thumb-scale',Math.min(2.5,zoom));
  const newWidth=track.clientWidth;
  scroll.scrollLeft=clamp(ratio*newWidth-x,0,Math.max(0,newWidth-viewportWidth));
 }
 scroll.addEventListener('pointerenter',()=>{browsingTimeline=true});
 const hoverTime=el('hoverTime');
 let hoverX=null;
 function showTime(clientX){
  if(!Number.isFinite(clientX))return;
  hoverX=clientX;
  const left=scroll.getBoundingClientRect().left;
  const x=clamp(clientX-left,0,scroll.clientWidth);
  const seconds=clamp((scroll.scrollLeft+x)/track.clientWidth,0,1)*D;
  const tenths=Math.round(seconds*10);
  hoverTime.textContent=clock(tenths/10)+'.'+tenths%10;
  hoverTime.style.left=clamp(x,32,scroll.clientWidth-32)+'px';
  hoverTime.hidden=false;
 }
 scroll.addEventListener('scroll',()=>{if(hoverX!==null)showTime(hoverX)});
 scroll.addEventListener('pointerleave',()=>{
  browsingTimeline=false;
  hoverX=null;
  hoverTime.hidden=true;
 });
 scroll.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?scroll.clientHeight:1;
  const increment=clamp(e.deltaY*unit,-160,160);
  scale(zoom*2**(-increment/320),e.clientX-scroll.getBoundingClientRect().left);
  showTime(e.clientX)
 },{passive:false});
 const point=e=>clamp((e.clientX-track.getBoundingClientRect().left)/track.clientWidth,0,1)*D;
 track.onpointerdown=e=>{
  if(!ready||e.button!==0||drag)return;
  const clip=e.target.closest('[data-shot]');
  drag={id:e.pointerId,x:e.clientX,clip,move:false,playing};
  track.setPointerCapture(e.pointerId);if(playing)toggle();
  if(!clip)go(point(e))
 };
 track.onpointermove=e=>{
  if(browsingTimeline||drag)showTime(e.clientX);
  if(!drag||drag.id!==e.pointerId)return;
  if(Math.abs(e.clientX-drag.x)>3)drag.move=true;
  if(drag.move)go(point(e))
 };
 function release(e){
  if(!drag||drag.id!==e.pointerId)return;
  const prev=drag;drag=null;
  if(e.type==='pointerup'){
   if(prev.clip&&!prev.move)jump(+prev.clip.dataset.shot);else go(point(e))
  }
  if(e.pointerType==='touch'||!browsingTimeline){hoverX=null;hoverTime.hidden=true}
  if(prev.playing)toggle()
 }
 track.onpointerup=track.onpointercancel=track.onlostpointercapture=release;
 track.onkeydown=e=>{
  if(!['+','=','-'].includes(e.key))return;
  e.preventDefault();
  e.stopPropagation();
  scale(zoom*(e.key==='-'?Math.SQRT1_2:Math.SQRT2));
 };
 function setSpeedPanel(open,returnFocus=false){
  speedPanel.hidden=!open;
  speedButton.setAttribute('aria-expanded',String(open));
  if(open)rateInput.focus({preventScroll:true});
  else if(returnFocus)speedButton.focus({preventScroll:true});
  wake();
 }
 function confirmRate(){
  if(!speedPanel.hidden)setSpeedPanel(false,true);
 }
 speedButton.onclick=()=>setSpeedPanel(speedPanel.hidden);
 speed.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||speedPanel.hidden)return;
  event.preventDefault();
  setSpeedPanel(false,true);
 });
 speed.addEventListener('focusout',event=>{
  if(!speedPanel.hidden&&event.relatedTarget&&!speed.contains(event.relatedTarget))setSpeedPanel(false);
 });
 document.addEventListener('pointerdown',event=>{
  if(!speedPanel.hidden&&!speed.contains(event.target))setSpeedPanel(false);
 });
 rateInput.oninput=changeRate;
 rateInput.onchange=confirmRate;
 // A click on the current value may not emit a native change event.
 rateInput.addEventListener('pointerup',event=>{
  if(event.button===0)requestAnimationFrame(confirmRate);
 });
 const savedStop=rateStops.findIndex(stop=>stop.rate===saved?.rate);
 setStop(Math.max(0,savedStop));
 el('reset').onclick=()=>{if(playing)toggle();go(0)};
 const deck=el('deck'),stage=el('stage'),strip=el('clips'),edit=el('edit');
 const stageHandle=el('stageHandle'),controls=el('controls');
 const portrait=()=>root.classList.contains('hv-portrait');
 const panelKey=storageKey+':panels';
 let savedPanels;
 try {savedPanels=JSON.parse(storage?.getItem(panelKey))} catch {}
 const panelSizes={};
 function storePanelSizes(){
  try {storage?.setItem(panelKey,JSON.stringify(panelSizes))} catch {}
 }

 function bindPanelResize(handle,panel,options){
  if(!handle)return;
  let drag=null;
  const coordinate=(event,axis)=>axis==='x'?event.clientX:event.clientY;
  function apply(spec,value){
   const size=Math.round(clamp(value,spec.min,spec.max())*100)/100;
   panelSizes[spec.property]=size;
   root.style.setProperty(spec.property,size+spec.unit);
  }
  function describe(){
   if(!handle.offsetHeight)return;
   const spec=options(),value=Math.round(spec.read());
   handle.setAttribute('aria-valuemin',spec.min);
   handle.setAttribute('aria-valuemax',Math.round(spec.max()));
   handle.setAttribute('aria-valuenow',value);
   handle.setAttribute('aria-valuetext',value+(spec.unit==='%'?'%':' 像素'));
  }
  handle.addEventListener('pointerdown',event=>{
   if(event.button!==0||drag)return;
   const spec=options();
   drag={id:event.pointerId,spec,position:coordinate(event,spec.axis),size:spec.read()};
   handle.setPointerCapture(event.pointerId);
   handle.focus({preventScroll:true});
  });
  handle.addEventListener('pointermove',event=>{
   if(drag?.id!==event.pointerId)return;
   const {spec,position,size}=drag;
   const distance=coordinate(event,spec.axis)-position;
   apply(spec,size+distance*spec.direction());
  });
  handle.addEventListener('lostpointercapture',()=>{
   if(!drag)return;
   drag=null;
   storePanelSizes();
  });
  handle.addEventListener('keydown',event=>{
   const spec=options(),size=spec.read();
   const previous=spec.axis==='x'?'ArrowLeft':'ArrowUp';
   const next=spec.axis==='x'?'ArrowRight':'ArrowDown';
   const delta=spec.step*Math.sign(spec.direction());
   const value={[previous]:size-delta,[next]:size+delta,Home:spec.min,End:spec.max()}[event.key];
   if(value===undefined)return;
   event.preventDefault();
   event.stopPropagation();
   apply(spec,value);
   storePanelSizes();
   describe();
  });
  new ResizeObserver(describe).observe(panel);
 }
 const portraitWidth={
  property:'--hv-stage-width',axis:'x',unit:'%',min:28,max:()=>72,step:3,
  read:()=>stage.clientWidth/deck.clientWidth*100,direction:()=>100/deck.clientWidth
 };
 const landscapeHeight={
  property:'--hv-stage-height',axis:'y',unit:'px',min:90,step:12,
  max:()=>Math.max(90,deck.clientHeight-controls.offsetHeight-edit.offsetHeight-stageHandle.offsetHeight-72),
  read:()=>stage.clientHeight,direction:()=>1
 };
 const portraitStrip={
  property:'--hv-portrait-thumb-height',axis:'y',unit:'px',min:48,step:12,
  max:()=>Math.max(48,Math.min(280,root.clientHeight*.4)),
  read:()=>strip.clientHeight,direction:()=>-1
 };
 const landscapeStrip={
  property:'--hv-landscape-thumb-height',axis:'y',unit:'px',min:30,step:12,
  max:()=>Math.max(30,Math.min(220,root.clientHeight*.3)),
  read:()=>strip.clientHeight,direction:()=>1
 };
 for(const spec of [portraitWidth,landscapeHeight,portraitStrip,landscapeStrip]){
  const size=savedPanels?.[spec.property];
  if(!Number.isFinite(size))continue;
  panelSizes[spec.property]=size;
  root.style.setProperty(spec.property,size+spec.unit);
 }
 bindPanelResize(el('divider'),stage,()=>portraitWidth);
 bindPanelResize(stageHandle,stage,()=>landscapeHeight);
 bindPanelResize(el('stripHandle'),strip,()=>portrait()?portraitStrip:landscapeStrip);
 const picture=frame.querySelector('canvas,video');
 // Use intrinsic dimensions so resizing the preview never changes the film orientation.
 const isVideo=picture?.localName==='video';
 let lastRatio;
 function fitPreview(){
  const w=isVideo?picture.videoWidth:picture?.width;
  const h=isVideo?picture.videoHeight:picture?.height;
  const ratio=w>0&&h>0?w/h:Number(opt.aspectRatio);
  const next=Number.isFinite(ratio)&&ratio>0?ratio:16/9;
  if(next===lastRatio)return;
  lastRatio=next;
  root.style.setProperty('--hv-ratio',String(next));
  root.classList.toggle('hv-portrait',next<1);
 }
 fitPreview();
 if(isVideo){
  picture.addEventListener('loadedmetadata',fitPreview);
  picture.addEventListener('resize',fitPreview);
 }else if(picture && typeof MutationObserver!=='undefined'){
  new MutationObserver(fitPreview).observe(picture,{attributes:true,attributeFilter:['width','height']});
 }
 if(picture){
  let pictureScale=1,offsetX=0,offsetY=0,gestureStart=1,pan=null,suppressClick=false;
  const reset=document.createElement('button');
  reset.type='button';reset.className='hv-picture-reset';reset.textContent='恢复画面';
  reset.hidden=true;reset.setAttribute('aria-label','恢复完整画面');
  frame.append(reset);
  function renderPicture(){
   const rect=frame.getBoundingClientRect();
   const limitX=rect.width*(pictureScale-1)/2,limitY=rect.height*(pictureScale-1)/2;
   offsetX=clamp(offsetX,-limitX,limitX);offsetY=clamp(offsetY,-limitY,limitY);
   picture.style.transform='translate('+offsetX+'px,'+offsetY+'px) scale('+pictureScale+')';
   frame.classList.toggle('hv-picture-zoomed',pictureScale>1);
   reset.hidden=pictureScale<=1;
  }
  function zoomPicture(next,clientX,clientY){
   const rect=frame.getBoundingClientRect(),previous=pictureScale;
   pictureScale=clamp(next,1,5);
   const x=clientX-(rect.left+rect.width/2),y=clientY-(rect.top+rect.height/2);
   offsetX=x-(x-offsetX)*pictureScale/previous;
   offsetY=y-(y-offsetY)*pictureScale/previous;
   renderPicture();
  }
  frame.addEventListener('wheel',e=>{
   if(!e.deltaY)return;
   e.preventDefault();
   const unit=e.deltaMode===1?16:e.deltaMode===2?frame.clientHeight:1;
   zoomPicture(pictureScale*Math.exp(-clamp(e.deltaY*unit,-200,200)*.002),e.clientX,e.clientY);
  },{passive:false});
  frame.addEventListener('gesturestart',e=>{e.preventDefault();gestureStart=pictureScale},{passive:false});
  frame.addEventListener('gesturechange',e=>{
   e.preventDefault();const r=frame.getBoundingClientRect();
   zoomPicture(gestureStart*e.scale,e.clientX||r.left+r.width/2,e.clientY||r.top+r.height/2);
  },{passive:false});
  frame.addEventListener('gestureend',e=>e.preventDefault(),{passive:false});
  frame.addEventListener('pointerdown',e=>{
   if(pictureScale<=1||e.button!==0||e.target===reset)return;
   pan={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY};
   frame.setPointerCapture(e.pointerId);
  });
  frame.addEventListener('pointermove',e=>{
   if(!pan||e.pointerId!==pan.id)return;
   offsetX+=e.clientX-pan.x;offsetY+=e.clientY-pan.y;pan.x=e.clientX;pan.y=e.clientY;
   if(Math.hypot(e.clientX-pan.startX,e.clientY-pan.startY)>3)suppressClick=true;
   renderPicture();
  });
  const endPan=e=>{if(pan&&e.pointerId===pan.id)pan=null};
  frame.addEventListener('pointerup',endPan);frame.addEventListener('pointercancel',endPan);
  frame.addEventListener('lostpointercapture',endPan);
  frame.onclick=e=>{if(e.target===reset)return;if(suppressClick){suppressClick=false;return}if(ready)toggle()};
  reset.onclick=e=>{e.stopPropagation();pictureScale=1;offsetX=offsetY=0;renderPicture()};
  new ResizeObserver(renderPicture).observe(frame);
 }else frame.onclick=()=>{if(ready)toggle()};
 function message(text,delay){
  clearTimeout(noticeTimer);const box=el('notice');box.hidden=false;box.textContent=text;
  if(delay)noticeTimer=setTimeout(()=>box.hidden=true,delay)
 }
 function wake(){
  root.classList.remove('hv-quiet');clearTimeout(quietTimer);
  if(document.fullscreenElement===root&&playing&&speedPanel.hidden)quietTimer=setTimeout(()=>root.classList.add('hv-quiet'),2300)
 }
 async function full(){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await root.requestFullscreen();wake()}
  catch{message('当前窗口不支持全屏预览。',3000)}
 }
 el('full').onclick=full;root.addEventListener('pointermove',wake);
 document.addEventListener('fullscreenchange',()=>{setSpeedPanel(false);centerSentence(true)});
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||!ready)return;
  const node=e.target;
  if(node.matches?.('input,textarea,select,[contenteditable="true"]'))return;
  if((e.code==='Space'&&!node.closest?.('button'))||(e.key==='Enter'&&node===frame)){
   e.preventDefault();
   if(!e.repeat)toggle();
  }
  if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();go(time+(e.key==='ArrowRight'?5:-5))}
  if(e.key.toLowerCase()==='f')full()
 });
 if(save)save.onclick=async()=>{
  if(!ready||saving)return;
  saving=true;save.disabled=true;
  const fixed=rate,filename=title.replace(/[\\/:*?"<>|]/g,'-')+'-'+rateLabel(fixed)+'.mp4';
  try{
   const blob=await opt.exportVideo(fixed,message);
   if(!blob?.size||blob.type!=='video/mp4')throw Error('没有生成有效的 MP4 文件。');
   if(downloadURL){const old=downloadURL;setTimeout(()=>URL.revokeObjectURL(old),60000)}
   downloadURL=URL.createObjectURL(blob);
   message(rateLabel(fixed)+' MP4 已生成 · ',20000);
   const link=document.createElement('a');link.href=downloadURL;link.download=filename;link.textContent='重新下载';
   el('notice').append(link);link.click()
  }catch(e){message('导出失败 · '+e.message,10000)}
  finally{saving=false;save.disabled=false}
 };
 new ResizeObserver(()=>centerSentence(true)).observe(scroll);
 update(0,false,true);
 window.addEventListener?.('pagehide',()=>rememberPlayback(true));
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden')rememberPlayback(true);
 });
 return {
  initialTime,
  ready(positionedAt){
   if(ready)return;
   ready=true;
   progress.disabled=false;
   if(save)save.disabled=false;
   if(Number.isFinite(positionedAt))update(positionedAt,false,true);
   else if(initialTime>0)go(initialTime);
   else rememberPlayback(true);
  },
  update,seek:go,zoom:scale
 }
}
const playerScript=document.currentScript?.src;
let exporterLoading;
function packedExport(folder){
 let exportPack;
 return async(rate,report)=>{
  if(!exportPack){
   exporterLoading??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('packed-export.js',playerScript||document.baseURI);
    script.onload=()=>{script.remove();resolve()};
    script.onerror=()=>{script.remove();reject(Error('缺少 packed-export.js'))};
    document.head.append(script);
   }).catch(error=>{exporterLoading=null;throw error});
   await exporterLoading;
   exportPack=window.HVP.packedExport(folder);
  }
  return exportPack(rate,report);
 };
}
window.HVP={mount,packedExport,groupShots};
})();
