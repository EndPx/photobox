import {DEFAULTS,POSE_COUNT} from './model.mjs';
import {FILTERS,FRAMES,loadFrame,loadPaperTexture,composeSheet,placements,PAPER,ADJUSTMENTS,DOWNLOAD_BYTES} from './frame-art.mjs';
import {api,createCheckout} from './checkout.js';
const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal');
const settings = {...DEFAULTS};
const countdownOptions = [3,5,8];
let shopConfig = null;
let shopLoad = null;
function loadShop() {
  if (!shopLoad) shopLoad = api('shop').then(config => {
    shopConfig = config;
    settings.price = config.price;
    settings.countdown = config.countdown;
    return config;
  }).finally(() => { shopLoad = null; });
  return shopLoad;
}
const checkout = createCheckout({
  root:app,
  dialog:$('#qris-dialog'),
  onPaid(id) {
    state.sessionId = id;
    startCapture();
  },
  onHome:() => resetHome()
});
let state={screen:'home',studioView:'capture',retake:null,frame:FRAMES[0].id,copies:1,filter:'original',editorTab:'frame',editPose:0,edits:[],demo:false,photos:[],stream:null,busy:false,sessionId:null,ready:false,result:null,file:null};
let timer,run=0,toastTimer;
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
function toast(text,duration=4500){$('#toast').textContent=text;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),duration)}
function bind(id,fn){const el=document.getElementById(id);if(el)el.addEventListener('click',fn)}
function stopCamera(){run++;clearTimeout(timer);state.busy=false;if(state.stream)state.stream.getTracks().forEach(t=>t.stop());state.stream=null;state.ready=false;}
function selectedFrame() {
  return FRAMES.find(item=>item.id===state.frame) || FRAMES[0];
}

function framePoses(frame=selectedFrame()) {
  return frame.windows.map((_,index)=>index);
}

function missingPoses(frame=selectedFrame()) {
  return framePoses(frame).filter(index=>!state.photos[index]);
}

function frameRegion(frame,[left,top,right,bottom]) {
  return `left:${left/frame.width*100}%;top:${top/frame.height*100}%;width:${(right-left)/frame.width*100}%;height:${(bottom-top)/frame.height*100}%`;
}

function frameBackdrop(frame) {
  const artwork = frame.src
    ? `<img class="studio-strip-art ${frame.overlay?'frame-overlay':''}" loading="lazy"
           src="${frame.src}" alt="" width="${frame.width}" height="${frame.height}">
        ${frame.mount?`<span class="frame-mount" style="${frameRegion(frame,frame.mount)};background:${frame.color}"></span>`:''}`
    : '<span class="studio-strip-art plain-strip"></span>';
  const lines = frame.dividers.map(box=>
    `<span class="frame-mount" style="${frameRegion(frame,box)};background:${frame.ink}"></span>`
  ).join('');
  return artwork+lines;
}

function frameOptions() {
  return FRAMES.map(frame=>`
    <button class="frame-option ${state.frame===frame.id?'selected':''}" data-frame="${frame.id}" data-photo-count="${frame.windows.length}" aria-pressed="${state.frame===frame.id}">
      <span class="frame-tile" aria-hidden="true" style="aspect-ratio:${frame.width}/${frame.height}">
        ${frameBackdrop(frame)}
        ${frame.windows.map(box=>`<span class="frame-tile-slot" style="${frameRegion(frame,box)}"></span>`).join('')}
      </span>
      <span>${frame.name}</span><small>${frame.windows.length} foto</small>
    </button>`).join('');
}
function attachFrames(callback){document.querySelectorAll('[data-frame]').forEach(b=>b.addEventListener('click',()=>{state.frame=b.dataset.frame;document.querySelectorAll('[data-frame]').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',x===b)});callback()}));}
function thumbnailRail(label,tiles) {
  return `<section class="thumbnail-picker" aria-label="${label}">
    <div class="thumbnail-picker-heading">
      <h3>${label}</h3>
      <div class="thumbnail-arrows" hidden>
        <button type="button" data-scroll="-1" aria-label="${label} sebelumnya">‹</button>
        <button type="button" data-scroll="1" aria-label="${label} berikutnya">›</button>
      </div>
    </div>
    <div class="thumbnail-track">${tiles}</div>
  </section>`;
}

let thumbnailObserver;

function connectThumbnailRails() {
  const updates = new Map();
  thumbnailObserver = new ResizeObserver(entries=>{
    for (const {target} of entries) updates.get(target)?.();
  });
  for (const picker of document.querySelectorAll('.thumbnail-picker')) {
    const track = picker.querySelector('.thumbnail-track');
    const arrows = picker.querySelector('.thumbnail-arrows');
    const [prev,next] = arrows.querySelectorAll('button');
    let initialized = false;
    const update = ()=>{
      if (!track.clientWidth) return;
      const max = track.scrollWidth-track.clientWidth;
      if (!initialized) {
        initialized=true;
        const selected = track.querySelector('[aria-pressed="true"]');
        if (selected) {
          const right = selected.offsetLeft + selected.offsetWidth;
          if (right > track.clientWidth) track.scrollTo({left:right-track.clientWidth,behavior:'instant'});
        }
      }
      arrows.hidden=max<=1;
      prev.disabled=track.scrollLeft<=1;
      next.disabled=track.scrollLeft>=max-1;
    };
    for (const button of [prev,next]) {
      button.addEventListener('click',()=>{
        const tile = track.firstElementChild;
        const step = tile.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap);
        track.scrollBy({left:Number(button.dataset.scroll)*step});
      });
    }
    track.addEventListener('scroll',update,{passive:true});
    updates.set(track,update);
    thumbnailObserver.observe(track);
    update();
  }
}

const KIOSK_IDLE_LIMIT = 600_000;
const KIOSK_IDLE_WARNING = 15_000;
let idleDeadline = 0;
let idleTimer;
let idleWarningShown = false;

function checkKioskIdle() {
  clearTimeout(idleTimer);
  if (state.screen === 'home') {
    idleDeadline = 0;
    idleWarningShown = false;
    return;
  }
  if (!idleDeadline) idleDeadline = Date.now() + KIOSK_IDLE_LIMIT;
  const remaining = idleDeadline - Date.now();
  if (remaining <= 0) {
    if (modal.open) modal.close();
    resetHome();
    $('#start-button').focus({preventScroll:true});
    toast('Sesi dijeda karena tidak ada aktivitas.');
    return;
  }
  if (remaining <= KIOSK_IDLE_WARNING && !idleWarningShown) {
    idleWarningShown = true;
    toast(state.photos.length
      ? 'Kembali ke awal dalam 15 detik. Simpan foto atau sentuh layar untuk lanjut.'
      : 'Kembali ke awal dalam 15 detik. Sentuh layar untuk lanjut.', KIOSK_IDLE_WARNING);
  }
  idleTimer = setTimeout(checkKioskIdle,idleWarningShown ? remaining : remaining-KIOSK_IDLE_WARNING);
}

function markKioskActivity() {
  if (state.screen === 'home') return;
  idleDeadline = Date.now() + KIOSK_IDLE_LIMIT;
  if (idleWarningShown) {
    idleWarningShown = false;
    $('#toast').classList.remove('visible');
    checkKioskIdle();
  }
}

function render() {
  thumbnailObserver?.disconnect();
  document.body.dataset.screen = state.screen==='studio' ? state.studioView : state.screen;
  checkKioskIdle();
  if (state.result) $('#print-image').src = state.result;
  else $('#print-image').removeAttribute('src');
  if (state.screen === 'home') home();
  if (state.screen === 'studio') studioScreen();
}
function homeFrame(frame,layer) {
  const samples = [1,2,3,1];
  const slots = frame.windows.map((box,index)=>
    `<img class="home-print-photo" src="/art/sample-pose-${samples[index]}.jpg" alt="" style="${frameRegion(frame,box)}">`
  ).join('');
  return `<div class="home-print home-print-${layer}" style="aspect-ratio:${frame.width}/${frame.height}">
    ${frameBackdrop(frame)}
    ${slots}
  </div>`;
}

function home() {
  app.innerHTML = `<section class="obor-home" aria-label="Photobox Simpang Samping Obor">
    <div class="home-copy">
      <h1>Photobox</h1>
      <p class="home-subtitle">Empat pose. Satu kenangan.</p>
      <button class="primary hero-start" id="start-button">${checkout.hasActive()&&!shopConfig?.passwordAccess?'Lanjutkan sesi':'Tap to Start'}</button>
      <p class="home-price">${shopConfig?.passwordAccess?'Masuk dengan password dari kasir':money(settings.price)+' per sesi'}</p>
    </div>
    <div class="home-art" aria-hidden="true">
      ${homeFrame(FRAMES[1],'back')}
      ${homeFrame(FRAMES[0],'front')}
    </div>
  </section>`;
  bind('start-button',()=>newSession(false));
  for (const frame of FRAMES) loadFrame(frame).catch(()=>{});
}
async function newSession(demo) {
  if ($('#start-button')?.disabled) return;
  stopCamera();
  checkout.hide();
  Object.assign(state,{
    frame:FRAMES[0].id,copies:1,demo,photos:[],sessionId:null,filter:'original',result:null,file:null
  });
  if (demo) return startCapture();
  const launch = $('#start-button');
  if (launch) launch.disabled = true;
  try {
    const config = await loadShop();
    state.screen = 'payment';
    document.body.dataset.screen = 'payment';
    checkKioskIdle();
    checkout.open(config);
    window.scrollTo(0,0);
  } catch (error) {
    toast(error.message);
  } finally {
    if (launch) launch.disabled = false;
  }
}
function openModal(html){$('#modal-content').innerHTML=html;if(!modal.open)modal.showModal();bind('close-modal',()=>modal.close())}
function closeButton(){return '<button class="icon-button" id="close-modal" aria-label="Tutup">×</button>'}
function startCapture() {
  Object.assign(state,{screen:'studio',studioView:'capture',retake:null,photos:[],result:null,file:null,
    filter:'original',editorTab:'frame',editPose:0,edits:[],tone:{},selectedSlot:null,removedPose:null,countdown:settings.countdown});
  render();
  window.scrollTo(0,0);
}

function studioScreen() {
  app.innerHTML = '<section id="studio" class="studio-workbench" aria-label="Studio foto PhotoBox"></section>';
  showStudioView(state.studioView);
}

function showStudioView(view) {
  thumbnailObserver?.disconnect();
  poseEditorEvents?.abort();
  stopCamera();
  state.studioView = view;
  $('#brand-home').disabled=false;
  document.body.dataset.screen = view;
  const studio = $('#studio');
  studio.classList.toggle('studio-capture',view==='capture');
  studio.classList.toggle('studio-edit',view==='result');
  if (view==='capture') {
    captureScreen();
    if (state.demo) {state.ready=true;drawDemoLive();updateCameraControls();}
  } else {
    state.retake=null;
    state.selectedSlot=null;
    resultScreen();
  }
  connectThumbnailRails();
}

function studioStrip() {
  const frame=selectedFrame();
  const editable=state.studioView==='result';
  const copies=editable ? 1 : state.copies;
  const positions=placements(frame,copies);
  return `<div id="camera-thumbs" class="studio-strip ${editable?'':'studio-paper-preview'}" data-frame-name="${frame.id}"
    data-preview-copies="${copies}" style="--strip-ratio:${frame.width}/${frame.height}">
    ${positions.map((area,copy)=>`<div class="studio-strip-copy" ${copy?'aria-hidden="true"':''}
      ${editable?'':`style="left:${area.x/PAPER.width*100}%;top:${area.y/PAPER.height*100}%;width:${area.width/PAPER.width*100}%;height:${area.height/PAPER.height*100}%"`}>
      ${frameBackdrop(frame)}
      ${frame.windows.map((box,i)=>{
        const slotStyle=frameRegion(frame,box);
        return editable
          ? `<button type="button" class="shot-thumb" data-pose-index="${i}" data-slot="${i}" aria-pressed="false" style="${slotStyle}"><span>${i+1}</span></button>`
          : `<div class="shot-thumb" data-pose-index="${i}" style="${slotStyle}"><span>${i+1}</span></div>`;
      }).join('')}
    </div>`).join('')}
  </div>`;
}

function printFormatOptions() {
  return `<div class="studio-format">
    <p class="studio-format-label">Format cetak 4R · 10 × 14,8 cm</p>
    <div class="filter-options print-formats" aria-label="Jumlah salinan per lembar">
      ${[['1','1 frame besar'],['2','2 salinan kecil']].map(([id,name])=>`<button class="pill ${state.copies===Number(id)?'selected':''}" type="button"
        data-copies="${id}" aria-pressed="${state.copies===Number(id)}">${name}</button>`).join('')}
    </div>
  </div>`;
}

function connectPrintFormat(callback) {
  const buttons=[...document.querySelectorAll('[data-copies]')];
  buttons.forEach(button=>button.addEventListener('click',()=>{
    const copies=Number(button.dataset.copies);
    if(state.busy || copies===state.copies)return;
    state.copies=copies;
    buttons.forEach(option=>{
      option.classList.toggle('selected',option===button);
      option.setAttribute('aria-pressed',option===button);
    });
    callback();
  }));
}

function deliveryActions() {
  return `<div class="result-actions">
    <button class="primary" id="print-button" type="button" disabled>Cetak foto</button>
    <button class="secondary" id="share-button" type="button" disabled>QR unduhan</button>
  </div>`;
}

const filterSample = '/art/sample-pose-1.jpg';

function filterTiles(source) {
  return Object.entries(FILTERS).map(([id,{label,css}])=>`
    <button class="filter-preview ${state.filter===id?'selected':''}" type="button"
      data-filter="${id}" aria-pressed="${state.filter===id}">
      <img src="${source}" style="filter:${css}" alt=""><span>${label}</span>
    </button>`).join('');
}

function captureScreen() {
  $('#studio').innerHTML = `
    <div class="studio-stage">
    <div class="camera-stage" id="camera-stage">
      <div class="camera-viewport">
        ${state.demo ? '<canvas id="demo-live" width="1000" height="750"></canvas>' : '<video id="camera-video" autoplay playsinline muted></video>'}
      </div>
      ${state.demo ? '' : `
        <div class="camera-idle" id="camera-idle">
          <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 16h7l4-5h10l4 5h7v23H8z"/><circle cx="24" cy="27" r="7"/></svg>
          <h2>Siap berpose?</h2>
          <p id="camera-message">Izinkan kamera untuk mulai mengambil foto.</p>
          <button class="primary" id="enable-camera" type="button">Aktifkan kamera</button>
        </div>`}
      <span class="camera-caption" ${state.demo?'':'hidden'}>${state.demo?'Ilustrasi demo':''}</span>
      <div class="countdown" id="countdown" style="display:none"></div>
    </div>
      <div class="studio-shutter-row">
        <button class="studio-shutter" id="take-photos" type="button" disabled><span class="shutter-disc" aria-hidden="true"></span><span id="shutter-label">Mulai Foto</span></button>
        <p class="camera-status" id="camera-status" role="status"></p>
      </div>
    </div>
    <section class="capture-controls studio-tools" aria-label="Pengaturan foto">
      <h2 class="studio-panel-title">Pengaturan foto</h2>
      <fieldset class="capture-timing">
        <legend>Hitung mundur per pose</legend>
        <div class="countdown-options">${countdownOptions.map(seconds=>`
          <label><input type="radio" name="capture-countdown" value="${seconds}" ${state.countdown===seconds?'checked':''}>
          <span>${seconds} detik</span></label>`).join('')}</div>
      </fieldset>
      ${thumbnailRail('Frame',frameOptions())}
      ${printFormatOptions()}
      <div class="capture-filter">${thumbnailRail('Filter',filterTiles(filterSample))}</div>
    </section>
    <aside class="studio-delivery" aria-label="Pratinjau pose">
      <div class="capture-section-heading"><h2 class="studio-panel-title">Pratinjau</h2><span id="pose-progress"></span></div>
      ${studioStrip()}
      ${deliveryActions()}
      ${state.retake?'<button class="quiet" id="cancel-retake" type="button">Batal foto ulang</button>':''}
    </aside>
  `;

  bind('enable-camera',()=>enableCamera());
  bind('take-photos',takeSequence);
  bind('cancel-retake',()=>showStudioView('result'));
  $('.countdown-options').addEventListener('change',event=>{
    const seconds = Number(event.target.value);
    if (!state.busy && countdownOptions.includes(seconds)) state.countdown=seconds;
  });
  updateCameraFraming();
  attachFrames(()=>{
    updateCameraFraming();
    updateCameraControls();
    if (state.ready && !state.demo) previewFilterOnCamera($('#camera-video'),run);
    refreshStudioStrip();
  });
  connectPrintFormat(refreshStudioStrip);
  const filters = [...document.querySelectorAll('.capture-filter [data-filter]')];
  filters.forEach(button=>button.addEventListener('click',()=>{
    if (state.busy) return;
    state.filter=button.dataset.filter;
    filters.forEach(tile=>{
      tile.classList.toggle('selected',tile===button);
      tile.setAttribute('aria-pressed',tile===button);
    });
    applyCaptureFilter();
    updateThumbs();
  }));
  applyCaptureFilter();
  updateThumbs();
  updateCameraControls();
}

function updateCameraFraming() {
  const {photoRatio} = selectedFrame();
  const viewport = $('.camera-viewport');
  viewport.style.setProperty('--pose-ratio',photoRatio);
  viewport.style.setProperty('--pose-width',photoRatio*100+'cqh');
}

function applyCaptureFilter() {
  const viewfinder=$('#camera-video') || $('#demo-live');
  viewfinder.style.filter=FILTERS[state.filter].css;
}

function setFilterThumbnail(source) {
  document.querySelectorAll('.capture-filter img').forEach(image=>image.src=source);
}

function previewFilterOnCamera(video, token) {
  const snapshot = ()=>{
    if(token!==run || !video.isConnected || video.readyState<2 || !video.videoWidth) return;
    const canvas=document.createElement('canvas');
    canvas.height=144;
    canvas.width=Math.round(canvas.height*selectedFrame().photoRatio);
    const scale=Math.max(canvas.width/video.videoWidth,canvas.height/video.videoHeight);
    const width=video.videoWidth*scale, height=video.videoHeight*scale;
    const context=canvas.getContext('2d');
    if (!context) return;
    if (video.classList.contains('mirror')) {
      context.translate(canvas.width,0);
      context.scale(-1,1);
    }
    context.drawImage(video,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
    setFilterThumbnail(canvas.toDataURL('image/jpeg',.8));
  };
  if(video.readyState>=2) snapshot();
  else video.addEventListener('loadeddata',snapshot,{once:true});
}

async function enableCamera(facing='user'){if(state.busy)return;const btn=$('#enable-camera');if(btn){btn.disabled=true;btn.textContent='Membuka kamera…'}const token=++run;if(state.stream)state.stream.getTracks().forEach(t=>t.stop());state.stream=null;state.ready=false;updateCameraControls();try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('unsupported');const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:2560},height:{ideal:1920},resizeMode:{ideal:'none'}}});if(token!==run||(state.screen!=='studio'||state.studioView!=='capture')){stream.getTracks().forEach(t=>t.stop());return;}state.stream=stream;facing=stream.getVideoTracks()[0]?.getSettings().facingMode||facing;state.facing=facing;const video=$('#camera-video');video.srcObject=stream;await video.play();if(token!==run)return;state.ready=true;video.classList.toggle('mirror',settings.mirror&&facing==='user');previewFilterOnCamera(video,token);$('#camera-idle').hidden=true;$('.camera-caption').hidden=false;$('.camera-caption').textContent=(facing==='user'?'Kamera depan':'Kamera belakang')+' · '+selectedFrame().windows.length+' pose';updateCameraControls();}catch(error){if(token!==run)return;state.ready=false;if(state.stream)state.stream.getTracks().forEach(t=>t.stop());state.stream=null;$('#camera-idle').hidden=false;$('.camera-caption').hidden=true;$('#camera-message').textContent=error.name==='NotAllowedError'?'Akses kamera belum diizinkan. Buka pengaturan situs di Safari, izinkan kamera, lalu coba lagi.':error.name==='NotFoundError'?'Kamera tidak ditemukan. Sambungkan kamera lalu coba lagi.':'Kamera belum bisa dibuka. Coba Safari lewat HTTPS dan tutup aplikasi lain yang memakai kamera.';if(btn){btn.disabled=false;btn.textContent='Coba kamera lagi'}updateCameraControls();}}
function updateCameraControls() {
  const take = $('#take-photos');
  if (!take) return;
  const complete = !state.retake && missingPoses().length===0;
  take.disabled = state.busy || (!complete && !state.ready);
  $('#shutter-label').textContent = complete ? 'Lihat hasil' : state.busy ? 'Sedang mengambil foto…' : 'Mulai Foto';
  const cancelRetake = $('#cancel-retake');
  if (cancelRetake) cancelRetake.disabled=state.busy;
  document.querySelectorAll('.studio-capture [data-copies]').forEach(button=>button.disabled=state.busy);
  document.querySelectorAll('.studio-capture [data-frame]').forEach(button=>{
    button.disabled=state.busy || Boolean(state.retake?.some(index=>index>=Number(button.dataset.photoCount)));
  });
  document.querySelectorAll('.capture-filter [data-filter]').forEach(button=>button.disabled=state.busy);
  $('#brand-home').disabled=state.busy;
  document.querySelectorAll('[name="capture-countdown"]').forEach(input=>input.disabled=state.busy);
  if (!state.busy) $('#camera-status').textContent=state.retake ? 'Ambil '+state.retake.map(index=>'pose '+(index+1)).join(', ') : '';
}
function drawDemoLive(){const el=$('#demo-live');if(!el)return;el.getContext('2d').drawImage(demoPhoto(state.photos.length),0,0,el.width,el.height)}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function takeSequence() {
  if (state.busy) return;
  const indices=state.retake || missingPoses();
  if (!indices.length) {
    showStudioView('result');
    return;
  }
  if (!state.ready) return;
  state.busy=true;
  const token=run;
  const replacement=[...state.photos];
  const seconds=state.countdown;
  updateCameraControls();
  try {
    for (const index of indices) {
      if (token!==run || state.screen!=='studio' || state.studioView!=='capture') return;
      $('#camera-status').textContent=`Siap-siap untuk pose ${index+1}…`;
      if(state.demo)drawDemoLive();
      const clock=$('#countdown');
      clock.style.display='grid';
      for(let n=seconds;n>0;n--){
        clock.textContent=n;
        await delay(1000);
        if(token!==run)return;
      }
      clock.style.display='none';
      let shot;
      if(state.demo)shot=demoPhoto(index);
      else {
        const video=$('#camera-video');
        if(!video.videoWidth||state.stream?.getVideoTracks()[0]?.readyState!=='live')throw new Error();
        shot=document.createElement('canvas');
        shot.width=video.videoWidth;
        shot.height=video.videoHeight;
        const ctx=shot.getContext('2d');
        if(settings.mirror&&state.facing==='user'){
          ctx.translate(shot.width,0);
          ctx.scale(-1,1);
        }
        ctx.drawImage(video,0,0);
      }
      replacement[index]=shot;
      if (!state.retake) state.photos[index]=shot;
      updateThumbs(replacement);
      const flash=document.createElement('div');
      flash.className='countdown flash';
      $('#camera-stage').append(flash);
      setTimeout(()=>flash.remove(),400);
      await delay(800);
      if(token!==run)return;
    }
    if(state.retake) {
      state.photos=replacement;
      state.removedPose=null;
      for(const index of indices) state.edits[index]=null;
    }
    showStudioView('result');
  } catch {
    toast('Foto terhenti. Aktifkan kamera dan coba lagi.');
  } finally {
    if(token===run){
      state.busy=false;
      $('#countdown').style.display='none';
      updateCameraControls();
    }
  }
}
const photoThumbnails = new WeakMap();
function photoThumbnail(photo) {
  if (!photoThumbnails.has(photo)) {
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,320/Math.max(photo.width,photo.height));
    canvas.width=Math.round(photo.width*scale);
    canvas.height=Math.round(photo.height*scale);
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(photo,0,0,canvas.width,canvas.height);
    photoThumbnails.set(photo,canvas.toDataURL('image/jpeg',.86));
  }
  return photoThumbnails.get(photo);
}

function updateThumbs(photos=state.photos) {
  const progress=$('#pose-progress');
  const frame=selectedFrame();
  if(progress)progress.textContent=framePoses(frame).filter(index=>photos[index]).length+' / '+frame.windows.length;
  document.querySelectorAll('.shot-thumb').forEach(slot=>{
    const index=Number(slot.dataset.poseIndex);
    if(!photos[index]){
      if (slot.querySelector('img')) {
        const number=document.createElement('span');
        number.textContent=index+1;
        slot.replaceChildren(number);
      }
      return;
    }
    const image=slot.querySelector('img') || document.createElement('img');
    image.src=photoThumbnail(photos[index]);
    const rotated=frame.oriented?.[index];
    if (rotated) {
      const [left,top,right,bottom]=frame.windows[index];
      const [x,y,width,height,degrees]=rotated;
      const w=right-left, h=bottom-top;
      Object.assign(image.style,{
        left:(x-left)/w*100+'%',top:(y-top)/h*100+'%',
        width:width/w*100+'%',height:height/h*100+'%',
        right:'auto',bottom:'auto',transform:`translate(-50%,-50%) rotate(${degrees}deg)`
      });
    }
    image.alt=slot.matches('button')?'':'Pose '+(index+1);
    image.draggable=false;
    image.style.filter=FILTERS[state.filter].css;
    slot.replaceChildren(image);
  });
}

const defaultEdit = {zoom:1,x:0,y:0};

function resultScreen() {
  const photoThumb = state.photos.find(Boolean)?.toDataURL('image/jpeg',.55) || filterSample;
  const edit = state.edits[state.editPose] || defaultEdit;
  $('#studio').innerHTML = `
      <div class="preview-board result-board studio-stage">
        <div class="editable-sheet" id="editable-sheet" hidden>
          <img class="sheet-preview" id="result-preview" alt="Pratinjau lembar cetak">
          <div class="sheet-slots" id="sheet-slots"></div>
        </div>
        <p class="board-caption" id="result-status" role="status"></p>
      </div>
      <div class="result-controls studio-tools">
        <h2 class="studio-panel-title">Edit foto</h2>
        <nav class="editor-nav" aria-label="Alat edit">
          ${[['frame','Frame'],['filter','Filter'],['tone','Warna'],['crop','Crop']].map(([id,label])=>`<button class="pill" data-editor="${id}" aria-pressed="${state.editorTab===id}">${label}</button>`).join('')}
        </nav>
        <section class="control-section" data-editor-panel="frame" ${state.editorTab==='frame'?'':'hidden'}>
          ${thumbnailRail('Frame',frameOptions())}
          ${printFormatOptions()}
        </section>
        <section class="control-section" data-editor-panel="filter" ${state.editorTab==='filter'?'':'hidden'}>
          ${thumbnailRail('Filter',filterTiles(photoThumb))}
        </section>
        <section class="control-section tone-settings" data-editor-panel="tone" ${state.editorTab==='tone'?'':'hidden'}>
          ${ADJUSTMENTS.map(([id,label,min,max])=>`<label>
            <span>${label}</span><output>${state.tone[id] || 0}</output>
            <input type="range" min="${min}" max="${max}" step="1" value="${state.tone[id] || 0}" data-tone="${id}">
          </label>`).join('')}
          <button class="quiet" id="reset-tone" type="button">Reset warna</button>
        </section>
        <section class="control-section crop-settings" data-editor-panel="crop" ${state.editorTab==='crop'?'':'hidden'}>
          <div class="crop-pose-group">
            <p class="crop-pose-label">Pose yang diedit</p>
            <div class="crop-pose-buttons" role="group" aria-label="Pose yang diedit">
            ${Array.from({length:POSE_COUNT},(_,i)=>`<button class="pill" data-pose="${i}" aria-pressed="${i===state.editPose}">Pose ${i+1}</button>`).join('')}
              </div>
          </div>
          <label>Perbesar <input type="range" min="1" max="1.75" step=".025" value="${edit.zoom}" data-crop="zoom"></label>
          <label>Geser kanan-kiri <input type="range" min="-1" max="1" step=".05" value="${edit.x}" data-crop="x"></label>
          <label>Geser atas-bawah <input type="range" min="-1" max="1" step=".05" value="${edit.y}" data-crop="y"></label>
          <button class="quiet" id="reset-crop">Reset crop</button>
        </section>
      </div>
      <aside class="result-controls studio-delivery" aria-label="Simpan hasil">
        <div class="capture-section-heading"><h2 class="studio-panel-title">Hasil foto</h2></div>
        ${studioStrip()}
        <div class="pose-arrange">
          <p id="pose-arrange-hint" role="status"></p>
          <button class="secondary" id="add-poses" type="button" hidden></button>
          <button class="quiet" id="remove-pose" type="button" hidden></button>
          <button class="quiet" id="undo-remove-pose" type="button" hidden>Urungkan hapus</button>
        </div>
        ${deliveryActions()}
        <div class="footer-actions">
          <button class="retake" id="retake-button" type="button">Foto ulang</button>
        </div>
      </aside>`;

  updateThumbs();
  connectPoseEditor();
  updateResult();
  attachFrames(()=>{
    state.selectedSlot=null;
    syncCrop();
    updateResult();
  });
  const editorButtons = [...document.querySelectorAll('[data-editor]')];
  editorButtons.forEach(button=>button.addEventListener('click',()=>{
    state.editorTab = button.dataset.editor;
    editorButtons.forEach(tab=>tab.setAttribute('aria-pressed',tab===button));
    document.querySelectorAll('[data-editor-panel]').forEach(panel=>panel.hidden=panel.dataset.editorPanel!==state.editorTab);
  }));
  const toneSliders = [...document.querySelectorAll('[data-tone]')];
  toneSliders.forEach(slider=>slider.addEventListener('input',()=>{
    state.tone[slider.dataset.tone]=Number(slider.value);
    slider.previousElementSibling.value=slider.value;
    queueResult();
  }));
  bind('reset-tone',()=>{
    state.tone={};
    for (const slider of toneSliders) {
      slider.value=0;
      slider.previousElementSibling.value=0;
    }
    updateResult();
  });
  const sliders = [...document.querySelectorAll('[data-crop]')];
  const poses = [...document.querySelectorAll('[data-pose]')];
  function syncCrop() {
    const count=selectedFrame().windows.length;
    state.editPose=Math.min(state.editPose,count-1);
    const pose = state.edits[state.editPose] || defaultEdit;
    sliders.forEach(slider=>slider.value=pose[slider.dataset.crop]);
    for (const button of poses) {
      button.hidden=Number(button.dataset.pose)>=count;
      button.setAttribute('aria-pressed',Number(button.dataset.pose)===state.editPose);
    }
  }
  poses.forEach(button=>button.addEventListener('click',()=>{
    state.editPose = Number(button.dataset.pose);
    syncCrop();
  }));
  sliders.forEach(slider=>slider.addEventListener('change',()=>{
    state.edits[state.editPose] = {...defaultEdit,...state.edits[state.editPose],[slider.dataset.crop]:Number(slider.value)};
    updateResult();
  }));
  bind('reset-crop',()=>{
    state.edits[state.editPose] = null;
    syncCrop();
    updateResult();
  });
  syncCrop();
  connectPrintFormat(updateResult);
  const filters=document.querySelectorAll('.studio-edit [data-filter]');
  filters.forEach(button=>button.addEventListener('click',()=>{
    state.filter=button.dataset.filter;
    filters.forEach(option=>{
      option.classList.toggle('selected',option===button);
      option.setAttribute('aria-pressed',option===button);
    });
    updateResult();
  }));

  bind('print-button',event=>confirmPrint(event.currentTarget));
  bind('share-button',openAlbumDialog);
  bind('retake-button',openRetakeDialog);
  bind('add-poses',()=>beginRetake(missingPoses()));
}

let poseEditorEvents;
function connectPoseEditor() {
  poseEditorEvents=new AbortController();
  const listener={signal:poseEditorEvents.signal};
  const editor=$('#studio');
  const remove=$('#remove-pose');
  const undo=$('#undo-remove-pose');
  let drag=null;
  let suppressClick=false;

  const swap=(from,to)=>{
    if (from===to) return;
    [state.photos[to],state.photos[from]]=[state.photos[from],state.photos[to]];
    [state.edits[to],state.edits[from]]=[state.edits[from],state.edits[to]];
    state.selectedSlot=null;
    state.removedPose=null;
    updateResult();
  };

  editor.addEventListener('click',event=>{
    const button=event.target.closest('[data-slot]');
    if(!button || (suppressClick && event.detail>0))return;
    const slot=Number(button.dataset.slot);
    if(state.selectedSlot!==null && state.selectedSlot!==slot) swap(state.selectedSlot,slot);
    else if(!state.photos[slot]) beginRetake([slot]);
    else {
      state.selectedSlot=state.selectedSlot===slot?null:slot;
      syncPoseControls();
    }
  },listener);
  editor.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-slot]');
    suppressClick=false;
    if(!button || !state.photos[Number(button.dataset.slot)] || event.button!==0)return;
    drag={button,id:event.pointerId,x:event.clientX,y:event.clientY,active:false};
    button.setPointerCapture(event.pointerId);
  },listener);
  editor.addEventListener('pointermove',event=>{
    if(!drag || drag.id!==event.pointerId)return;
    if(!drag.active && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<8)return;
    drag.active=true;
    drag.button.classList.add('drag-source');
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-slot]');
    editor.querySelectorAll('[data-slot]').forEach(button=>button.classList.toggle('drag-target',button===target && button!==drag.button));
  },listener);
  const endDrag=event=>{
    if(!drag || drag.id!==event.pointerId)return;
    const {button,active}=drag;
    drag=null;
    button.classList.remove('drag-source');
    editor.querySelector('.drag-target')?.classList.remove('drag-target');
    if(!active)return;
    suppressClick=true;
    if(event.type!=='pointerup')return;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-slot]');
    if(target && editor.contains(target))swap(Number(button.dataset.slot),Number(target.dataset.slot));
  };
  editor.addEventListener('pointerup',endDrag,listener);
  editor.addEventListener('pointercancel',endDrag,listener);
  remove.addEventListener('click',()=>{
    const slot=state.selectedSlot;
    if(slot===null || !state.photos[slot])return;
    state.removedPose={slot,photo:state.photos[slot],edit:state.edits[slot]};
    state.photos[slot]=null;
    state.edits[slot]=null;
    state.selectedSlot=null;
    updateResult();
  });
  undo.addEventListener('click',()=>{
    const {slot,photo,edit}=state.removedPose;
    state.photos[slot]=photo;
    state.edits[slot]=edit;
    state.removedPose=null;
    updateResult();
  });
}

function syncPoseControls() {
  const hint=$('#pose-arrange-hint');
  const remove=$('#remove-pose');
  const undo=$('#undo-remove-pose');
  const selected=state.selectedSlot;
  document.querySelectorAll('[data-slot]').forEach(button=>{
    const slot=Number(button.dataset.slot);
    button.setAttribute('aria-pressed',slot===selected);
    const label=button.classList.contains('sheet-slot')?'Posisi '+(slot+1)+' di lembar cetak':'Posisi '+(slot+1);
    button.setAttribute('aria-label',label+(state.photos[slot]?'':' kosong, ambil ulang'));
    button.classList.toggle('empty-slot',!state.photos[slot]);
  });
  remove.hidden=selected===null;
  if (selected!==null) remove.textContent='Hapus pose '+(selected+1);
  undo.hidden=!state.removedPose || state.removedPose.slot>=selectedFrame().windows.length;
  const missing=missingPoses().length;
  const add=$('#add-poses');
  add.hidden=missing===0;
  add.textContent=missing?'Ambil '+missing+' foto lagi':'';
  hint.textContent=selected!==null
    ? 'Pilih posisi tujuan.'
    : missing ? 'Lengkapi slot kosong untuk mencetak atau mengunduh.' : 'Geser foto atau ketuk dua posisi.';
}

function refreshStudioStrip() {
  const strip=$('#camera-thumbs');
  const copies=state.studioView==='result' ? 1 : state.copies;
  if (strip.dataset.frameName===state.frame && Number(strip.dataset.previewCopies)===copies) return;
  strip.outerHTML=studioStrip();
  updateThumbs();
  if(state.studioView==='result')syncPoseControls();
}

function syncSheetSlots(frame,copies) {
  const overlay=$('#sheet-slots');
  const layout=frame.id+':'+copies;
  if(overlay.dataset.layout===layout)return;
  overlay.dataset.layout=layout;
  overlay.hidden=true;
  overlay.innerHTML=placements(frame,copies).map((area,copy)=>frame.windows.map(([x,y,right,bottom],index)=>{
    const left=(area.x+x*area.scale)/PAPER.width*100;
    const top=(area.y+y*area.scale)/PAPER.height*100;
    const width=(right-x)*area.scale/PAPER.width*100;
    const height=(bottom-y)*area.scale/PAPER.height*100;
    return `<button class="sheet-slot" type="button" data-slot="${index}" ${copy?'tabindex="-1" aria-hidden="true"':''}
      aria-pressed="false" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%"><span>${index+1}</span></button>`;
  }).join('')).join('');
}

let renderToken = 0;
let renderFrame;
function queueResult() {
  if (renderFrame) return;
  renderFrame=requestAnimationFrame(()=>{
    renderFrame=null;
    if (state.screen==='studio' && state.studioView==='result') updateResult();
  });
}
async function updateResult() {
  const token = ++renderToken;
  const frame = selectedFrame();
  refreshStudioStrip();
  updateThumbs();
  syncSheetSlots(frame,state.copies);
  syncPoseControls();
  const options = {copies:state.copies,filter:state.filter,demo:state.demo,edits:[...state.edits],tone:{...state.tone}};
  const preview = $('#result-preview');
  const status = $('#result-status');
  const resultButtons = document.querySelectorAll('.result-actions button');
  const complete=missingPoses(frame).length===0;
  resultButtons.forEach(button=>button.disabled=true);
  state.result = null;
  state.file = null;
  status.textContent = 'Menyiapkan frame…';
  const isCurrent = ()=>token===renderToken && state.screen==='studio' && state.studioView==='result' && preview.isConnected;
  try {
    const [artwork,paperTexture] = await Promise.all([
      loadFrame(frame),
      loadPaperTexture().catch(()=>null)
    ]);
    if (!isCurrent()) return;
    const canvas = composeSheet(frame,artwork,state.photos,{...options,paperTexture});
    const result = canvas.toDataURL('image/jpeg',.95);
    preview.src = result;
    await preview.decode();
    if (!isCurrent()) return;
    const print = $('#print-image');
    print.src = result;
    await print.decode();
    if (!isCurrent()) return;
    if(complete)state.result = result;
    $('#editable-sheet').hidden=false;
    $('#sheet-slots').hidden=false;
    status.textContent = !complete ? 'Isi slot kosong sebelum mencetak atau mengunduh.' : options.copies===2 ? '2 salinan kecil dalam 1 lembar' : '1 frame besar dalam 1 lembar';
    if(!complete)return;
    state.file={frame,artwork,photos:[...state.photos],options:{...options,paperTexture}};
    resultButtons.forEach(button=>button.disabled=button.id==='share-button' && (!state.sessionId || !shopConfig?.photoAlbum));
  } catch (error) {
    if (isCurrent()) {
      $('#editable-sheet').hidden=true;
      status.textContent = 'Frame gagal dimuat. Pilih ulang frame untuk mencoba lagi.';
    }
  }
}

function openRetakeDialog() {
  openModal(`<div class="modal-head"><h2>Foto ulang</h2>${closeButton()}</div>
    <p>Pilih pose yang ingin diambil ulang. Foto lama tetap tersedia sampai foto pengganti berhasil diambil.</p>
    <div class="retake-options">
      ${framePoses().map(index=>`<button class="secondary" data-retake="${index}">Pose ${index+1}</button>`).join('')}
      <button class="primary" data-retake="all">Ulangi semua pose</button>
    </div>`);
  modal.querySelectorAll('[data-retake]').forEach(button=>button.addEventListener('click',()=>{
    const poses=button.dataset.retake==='all' ? framePoses() : [Number(button.dataset.retake)];
    modal.close();
    beginRetake(poses);
  }));
}

function beginRetake(poses) {
  state.retake=poses;
  showStudioView('capture');
  if (!state.demo) enableCamera(state.facing || 'user');
}

async function downloadJpeg({frame,artwork,photos,options}) {
  // Stay below 13 MP for mobile canvas memory, and keep quality high before shrinking.
  for (const scale of [4096/PAPER.height,2,1.75]) {
    const canvas=composeSheet(frame,artwork,photos,{...options,scale});
    try {
      for (const quality of [.98,.96,.94,.92]) {
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if (blob && blob.size<=DOWNLOAD_BYTES) return blob;
      }
    } finally {
      canvas.width=1;
      canvas.height=1;
    }
  }
  throw new Error('JPG 4R belum bisa disiapkan. Coba lagi.');
}

function exportFile(result) {
  return result.export ??= downloadJpeg(result).then(blob=>
    new File([blob],'photobox-4R.jpg',{type:'image/jpeg'})
  ).catch(error=>{
    delete result.export;
    throw error;
  });
}

function openAlbumDialog() {
  if (!state.file || !state.sessionId) return;
  const file=state.file;
  const sessionId=state.sessionId;
  openModal(`<div class="modal-head"><h2>Unduh foto ke HP</h2>${closeButton()}</div>
    <p>Pindai QR untuk mengunduh satu JPG hasil edit sesuai format cetak pilihanmu. JPG resolusi tinggi · sisi panjang hingga 4096 px. Tautan berlaku sementara.</p>
    <button class="primary" id="create-album">Buat QR unduhan</button>
    <div class="album-output" id="album-output" role="status"></div>`);
  bind('create-album',async event=>{
    const button=event.currentTarget;
    const output=$('#album-output');
    button.disabled=true;
    output.textContent='Menyiapkan JPG…';
    try {
      const [{default:qrCode},jpg]=await Promise.all([
        import('./qrcode.mjs'),
        exportFile(file)
      ]);
      if(!output.isConnected || !modal.open)return;
      const response=await fetch('/api/photo/album',{
        method:'POST',headers:{'Content-Type':'image/jpeg','X-Photo-Session':sessionId},body:jpg
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      if(!output.isConnected || !modal.open)return;
      const url=new URL(result.url);
      if(url.protocol!=='https:' || url.hostname!=='api.cloudinary.com')throw new Error('Tautan JPG belum siap.');
      const qr=qrCode(0,'M');
      qr.addData(url.href);
      qr.make();
      const image=document.createElement('img');
      image.alt='Pindai untuk mengunduh JPG';
      image.src=qr.createDataURL(5,20);
      const link=document.createElement('a');
      link.href=url.href;
      link.textContent='Unduh JPG';
      link.rel='noreferrer';
      output.replaceChildren(image,link);
      button.hidden=true;
    } catch(error) {
      output.textContent=error.message || 'QR belum bisa dibuat. Coba lagi.';
      button.disabled=false;
    }
  });
}

function confirmPrint(printButton) {
  const snapshot=state.file;
  if (!snapshot) return;
  const standalone=navigator.standalone===true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const description=standalone
    ? 'Pilih Cetak di menu Bagikan, lalu pilih printer Canon. Setelah diteruskan, PhotoBox kembali ke layar awal.'
    : 'Simpan lewat QR sekarang jika diperlukan. Setelah dialog cetak ditutup, sesi berakhir dan PhotoBox kembali ke layar awal.';
  openModal(`<div class="modal-head"><h2>Cetak foto sekarang?</h2>${closeButton()}</div>
    <p>${description}</p>
    <div class="modal-actions">
      <button class="secondary" id="cancel-print" type="button">Kembali ke hasil</button>
      <button class="primary" id="confirm-print" type="button" ${standalone?'disabled':''}>Ya, cetak</button>
    </div>`);
  const confirm=$('#confirm-print');
  let shareData;
  if (standalone) {
    confirm.textContent='Menyiapkan JPG 4R…';
    exportFile(snapshot).then(file=>{
      if (!confirm.isConnected || state.file!==snapshot) return;
      shareData={files:[file]};
      confirm.textContent='Ya, cetak';
      confirm.disabled=false;
    }).catch(error=>{
      if (!confirm.isConnected) return;
      confirm.textContent='JPG belum siap';
      toast(error.message);
    });
  }
  bind('cancel-print',()=>modal.close());
  bind('confirm-print',async()=>{
    if (state.file!==snapshot || printButton.disabled) return;
    printButton.disabled=true;
    modal.close();
    if (standalone) {
      try {
        if (navigator.canShare?.(shareData)) {
          await navigator.share(shareData);
          await finishPrintSession(printButton);
        } else printFallback();
      } catch (error) {
        if (error.name!=='AbortError' && printButton.isConnected && !modal.open) printFallback();
      } finally {
        printButton.disabled=false;
      }
      return;
    }
    let waiting;
    function cleanup() {
      clearTimeout(waiting);
      window.removeEventListener('beforeprint',printOpened);
      window.removeEventListener('afterprint',afterPrint);
    }
    function printOpened() {
      clearTimeout(waiting);
    }
    function unavailable() {
      cleanup();
      if (!printButton.isConnected) return;
      printButton.disabled=false;
      if (!modal.open) printFallback();
    }
    function afterPrint() {
      cleanup();
      finishPrintSession(printButton);
    }
    window.addEventListener('beforeprint',printOpened,{once:true});
    window.addEventListener('afterprint',afterPrint,{once:true});
    waiting=setTimeout(unavailable,2500);
    try { window.print(); }
    catch { unavailable(); }
  });
}

async function finishPrintSession(printButton) {
  if (!printButton.isConnected) return;
  try {
    if (state.sessionId) await checkout.complete();
    if (printButton.isConnected) resetHome();
  } catch (error) {
    if (printButton.isConnected) {
      printButton.disabled=false;
      toast(error.message);
    }
  }
}

async function printFallback() {
  const snapshot=state.file;
  if (!snapshot) return;
  openModal(`<div class="modal-head"><h2>Dialog cetak belum terbuka</h2>${closeButton()}</div>
    <p>Hasil fotomu masih tersedia. Bagikan atau simpan JPG 4R untuk mencetak.</p>
    <div class="modal-actions">
      <button class="secondary" id="stay-after-print" type="button">Kembali ke hasil</button>
      <button class="primary" id="share-print-file" type="button" disabled>Menyiapkan JPG 4R…</button>
    </div>`);
  bind('stay-after-print',()=>modal.close());
  const button=$('#share-print-file');
  try {
    const file=await exportFile(snapshot);
    if (!button.isConnected || !modal.open || state.file!==snapshot) return;
    const data={files:[file]};
    function showDownload() {
      if (!button.isConnected || !modal.open) return;
      const link=document.createElement('a');
      const url=URL.createObjectURL(file);
      link.className='primary';
      link.id='save-print-file';
      link.href=url;
      link.download=file.name;
      link.textContent='Simpan JPG 4R';
      button.replaceWith(link);
      modal.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    }
    if (navigator.canShare?.(data)) {
      button.textContent='Bagikan JPG 4R';
      button.disabled=false;
      button.addEventListener('click',async()=>{
        try { await navigator.share(data); }
        catch (error) { if(error.name!=='AbortError') showDownload(); }
      });
    } else showDownload();
  } catch (error) {
    if (!button.isConnected) return;
    button.textContent='JPG belum siap';
    toast(error.message);
  }
}

function exitSession() {
  if (state.screen === 'home') return;
  if (state.screen === 'payment' && checkout.hasActive() && !shopConfig?.passwordAccess) {
    toast('Selesaikan atau batalkan QRIS di layar pembayaran.');
    return;
  }
  if (state.screen === 'payment') return resetHome();
  openModal(`<div class="modal-head"><h2>${state.demo || state.studioView==='result'?'Kembali ke menu awal?':'Jeda sesi foto?'}</h2>${closeButton()}</div><p>${state.demo?'Foto demo akan dihapus.':shopConfig?.passwordAccess?'Foto sementara akan dihapus. Masukkan password lagi untuk memulai sesi berikutnya.':'Foto sementara akan dihapus. Sesi bisa dilanjutkan dari layar awal.'}</p><div class="modal-actions"><button class="secondary" id="stay-session">Lanjut sesi</button><button class="primary" id="exit-confirm">Kembali ke awal</button></div>`);
  bind('stay-session',()=>modal.close());
  bind('exit-confirm',()=>{modal.close();resetHome()});
}
function resetHome(){checkout.hide();stopCamera();state.photos=[];state.result=null;state.file=null;state.sessionId=null;state.demo=false;state.screen='home';$('#brand-home').disabled=false;render();window.scrollTo(0,0)}
function help() {
  const paymentHint = shopConfig?.passwordAccess ? 'Masukkan password dari kasir, lalu pilih frame untuk memulai.' : shopConfig?.mode === 'sandbox'
    ? 'Untuk mode uji, pindai QRIS menggunakan simulator resmi Midtrans Sandbox.'
    : 'Buka QRIS dan ikuti petunjuk pembayaran yang tampil.';
  openModal(`<div class="modal-head"><h2>Cara pakai Photobox</h2>${closeButton()}</div>
    <ol class="help-list"><li>Ketuk layar untuk mulai.</li><li>${paymentHint}</li><li>Aktifkan kamera dan tekan Mulai Foto untuk hitung mundur. Jumlah pose mengikuti frame yang dipilih.</li><li>Ambil ulang jika perlu, pilih frame, lalu cetak atau unduh lewat QR.</li></ol>
    <p>Hasil foto dibuat di perangkat ini. Simpan sebelum sesi ditutup.</p>
    <button class="primary" id="help-done">Siap</button>`);
  bind('help-done',()=>modal.close());
}
function demoPhoto(index){const c=document.createElement('canvas');c.width=1000;c.height=750;const x=c.getContext('2d'),bg=['#b9c8b1','#c0ad93','#a5b8ae','#d7b7a7'][index%4];x.fillStyle=bg;x.fillRect(0,0,1000,750);x.fillStyle='#e4dbc3';x.beginPath();x.roundRect(650,65,240,470,[130,130,0,0]);x.fill();x.strokeStyle='#a9997a';x.lineWidth=5;x.beginPath();x.moveTo(770,65);x.lineTo(770,535);x.moveTo(650,280);x.lineTo(890,280);x.stroke();x.fillStyle='#566c53';for(let i=0;i<5;i++){x.beginPath();x.ellipse(110+i*16,460-i*55,32,70,i*.4,0,Math.PI*2);x.fill()}x.fillStyle='#a96e4e';x.fillRect(80,495,140,170);person(x,390,490,'#b74e38','#322d27',index,false);person(x,660,510,'#e5d9b7','#352b26',index,true);x.fillStyle='#ffffffc9';x.font='19px Arial';x.textAlign='left';x.fillText('ILLUSTRATED DEMO',28,40);x.fillStyle='#f5e8ca';for(let i=0;i<3;i++){const sx=100+i*360,sy=90+(i%2)*70;x.font='55px Georgia';x.fillText('✳',sx,sy)}return c;}
function person(x,cx,cy,shirt,hair,pose,second){x.save();x.translate(cx,cy);x.rotate((pose%3-1)*(second?-.06:.06));x.fillStyle=shirt;x.beginPath();x.ellipse(0,270,180,225,0,0,Math.PI*2);x.fill();x.fillStyle='#c18b68';x.fillRect(-30,50,60,95);x.fillStyle=hair;x.beginPath();x.ellipse(0,-47,107,144,0,0,Math.PI*2);x.fill();x.fillStyle=second?'#dba47e':'#d4a17f';x.beginPath();x.ellipse(0,-13,86,112,0,0,Math.PI*2);x.fill();x.fillStyle=hair;x.beginPath();x.ellipse(-10,-101,95,48,-.16,0,Math.PI*2);x.fill();if(second){x.fillRect(67,-84,32,205);x.fillRect(-102,-80,30,190)}x.strokeStyle='#352b26';x.lineWidth=6;x.lineCap='round';for(const ex of [-32,32]){x.beginPath();x.arc(ex,-20,11,Math.PI,Math.PI*2);x.stroke()}x.beginPath();x.arc(0,24,25,0,Math.PI);x.stroke();x.fillStyle='#c77868';x.globalAlpha=.5;x.beginPath();x.ellipse(-53,17,17,10,0,0,Math.PI*2);x.ellipse(53,17,17,10,0,0,Math.PI*2);x.fill();x.globalAlpha=1;if(pose%3===1){x.strokeStyle=second?'#dba47e':'#d4a17f';x.lineWidth=25;const side=second?1:-1;x.beginPath();x.moveTo(side*115,170);x.lineTo(side*145,25);x.stroke();x.lineWidth=13;x.beginPath();x.moveTo(side*145,25);x.lineTo(side*130,-20);x.moveTo(side*145,25);x.lineTo(side*163,-15);x.stroke()}x.restore();}
bind('help-button',help);bind('result-home',exitSession);bind('brand-home',()=>state.screen==='home'?null:exitSession());
function pauseCamera() {
  if ((state.screen !== 'studio' || state.studioView !== 'capture') || (!state.stream && !state.busy)) return;
  stopCamera();
  setFilterThumbnail(filterSample);
  $('#countdown').style.display = 'none';
  if (state.demo) state.ready = true;
  else {
    $('#camera-video').srcObject = null;
    $('#camera-idle').hidden = false;
    $('#camera-message').textContent = 'Kamera dijeda. Aktifkan kembali untuk melanjutkan.';
    const enable = $('#enable-camera');
    enable.disabled = false;
    enable.textContent = 'Aktifkan kamera';
    $('.camera-caption').hidden = true;
  }
  updateCameraControls();
}
document.addEventListener('click',event=>{
  if (state.screen==='home' && event.target instanceof Element && event.target.isConnected && !modal.open && !event.target.closest('#start-button,#help-button,#modal')) newSession(false);
});
for (const event of ['pointerdown','pointermove','click','keydown','input','scroll','wheel']) {
  document.addEventListener(event,markKioskActivity,{capture:true,passive:true});
}
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) pauseCamera();
  else checkKioskIdle();
});
window.addEventListener('pagehide',pauseCamera);
window.addEventListener('pageshow',checkKioskIdle);
render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
