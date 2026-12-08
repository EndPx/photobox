import {cropRect,POSE_COUNT} from './model.mjs';

export const FILTERS = {
  original: {label:'Original',css:'none',r:[1,0,0,0],g:[0,1,0,0],b:[0,0,1,0]},
  warm: {label:'Hangat',css:'sepia(.2) saturate(1.2)',r:[1.05,0,0,9],g:[0,1.01,0,2],b:[0,0,.91,0]},
  mono: {label:'Hitam putih',css:'grayscale(1) contrast(1.07)',r:[.227,.765,.077,-9],g:[.227,.765,.077,-9],b:[.227,.765,.077,-9]},
  vintage: {label:'Vintage',css:'sepia(.6) contrast(.9)',r:[.83,.18,0,14],g:[.08,.85,0,8],b:[.12,0,.73,10]},
  cream: {label:'Krim',css:'sepia(.2) brightness(1.12) contrast(.9)',r:[.92,.08,0,14],g:[0,.92,0,13],b:[.08,0,.88,12]},
  cool: {label:'Biru lembut',css:'hue-rotate(15deg) saturate(.85)',r:[.89,0,0,4],g:[0,.99,0,5],b:[0,0,1.06,12]},
  noir: {label:'Noir',css:'grayscale(1) contrast(1.36)',r:[.289,.973,.098,-46],g:[.289,.973,.098,-46],b:[.289,.973,.098,-46]},
  punch: {label:'Warna pekat',css:'saturate(1.4) contrast(1.1)',r:[1.19,-.10,-.01,-10],g:[-.03,1.13,-.01,-10],b:[-.03,-.09,1.22,-10]},
};

export function adjustedCrop(photo, width, height, edit) {
  const base = cropRect(photo.width,photo.height,width,height);
  if (!edit) return base;
  const w = base.w / edit.zoom;
  const h = base.h / edit.zoom;
  return {w,h,x:(photo.width-w)*(edit.x+1)/2,y:(photo.height-h)*(edit.y+1)/2};
}

export const PAPER = {width:1181,height:1748};
const FRAME_INSET = 48; // About 4 mm on a 100 x 148 mm postcard.
export const DOWNLOAD_BYTES = 3900000;
export const ADJUSTMENTS = [
  ['contrast','Kontras',-50,50], ['brightness','Pencahayaan',-40,40],
  ['temperature','Suhu (dingin/panas)',-50,50], ['vintage','Vintage',0,100],
  ['hue','Rona',-180,180], ['exposure','Exposure',-100,100], ['shadows','Bayangan',-50,50]
];

const portraitFrame = ({mount,...frame}) => {
  const inset = 12;
  const gap = 18;
  const [left,top,right,bottom] = mount;
  const photoWidth = Math.floor((right-left-2*inset-gap)/2);
  const photoHeight = Math.floor((bottom-top-2*inset-gap)/2);
  const gridWidth = 2*photoWidth+gap;
  const gridHeight = 2*photoHeight+gap;
  const startX = Math.round((left+right-gridWidth)/2);
  const startY = Math.round((top+bottom-gridHeight)/2);
  const windows = Array.from({length:POSE_COUNT},(_,index)=>{
    const x = startX+(index%2)*(photoWidth+gap);
    const y = startY+Math.floor(index/2)*(photoHeight+gap);
    return [x,y,x+photoWidth,y+photoHeight];
  });
  const midX = startX+photoWidth+gap/2;
  const midY = startY+photoHeight+gap/2;
  const dividers = [
    [midX-2,startY,midX+2,startY+gridHeight],
    [startX,midY-2,startX+gridWidth,midY+2]
  ];
  const src = frame.color ? '/art/'+frame.id+'.webp' : null;
  return {width:941,...frame,mount,windows,dividers,src,photoRatio:photoWidth/photoHeight};
};

export const FRAMES = [
  {id:'special-day',name:'Special Day',height:1671,mount:[106,351,650,1332],color:'#f4dfc7',ink:'#89363b'},
  {id:'momen-kita',name:'Momen Kita',height:1672,mount:[120,260,761,1402],color:'#671d22',ink:'#e8bb96'},
  {id:'obor-after-dark',name:'Obor After Dark',height:1671,mount:[190,253,751,1394],color:'#2c1017',ink:'#caa37f'},
  {id:'plain',name:'Tanpa frame',height:1671,mount:[26,26,915,1645],ink:'#8c8282'}
].map(portraitFrame);

const templates = [
  ['tanjung-news','Tanjung News',[[688,284,1132,840],[72,884,512,1440]]],
  ['cat-newspaper','Cat Newspaper',[[456,396,828,880],[112,928,520,1432],[664,968,1060,1468]],[[643,638,362,478,-3.6],[316,1179,361,478,-8.4],[863,1219,361,478,7]]],
  ['mono-music-scrapbook','Mono Music Scrapbook',[[108,332,528,920],[672,184,1088,800],[408,968,784,1520]],[[318,627,364,560,-8.6],[881,491,399,613,3.6],[597,1245,362,551,-3.6]]],
  ['scrapbook-maroon','Scrapbook Maroon',[[228,296,564,840],[640,296,976,840],[228,896,564,1440],[640,896,976,1440]]],
  ['analog-scrapbook','Analog Scrapbook',[[164,292,508,800],[672,200,1032,712],[164,888,528,1404],[684,808,1056,1328]],[[336,546,321,500,5.5],[852,457,321,500,-7.1],[345,1148,321,499,-7.5],[870,1067,321,500,8.4]]],
  ['love-letter','Love Letter',[[168,348,556,832],[644,348,1032,832],[168,888,556,1372],[644,888,1032,1372]]],
  ['happy-christmas','Happy Christmas',[[564,260,1032,868],[152,852,624,1468]],[[798,564,396,571,10],[388,1159,396,571,-11]]]
];
for (const [id,name,openings,oriented] of templates) {
  // Overscan beneath the transparent edge so the original frame masks each photo.
  const windows = openings.map(([l,t,r,b])=>[l-12,t-12,r+12,b+12]);
  const [l,t,r,b] = openings.reduce((n,box)=>box[2]-box[0]<n[2]-n[0]?box:n);
  FRAMES.push({id,name,width:1200,height:1800,windows,oriented,dividers:[],overlay:true,
    photoRatio:oriented ? Math.min(...oriented.map(([, ,w,h])=>w/h)) : (r-l+24)/(b-t+24),src:'/art/'+id+'.webp'});
}

export function placements(frame, copies) {
  const gap = 24;
  const availableWidth = (PAPER.width - 2*FRAME_INSET - (copies-1)*gap)/copies;
  const scale = Math.min(availableWidth/frame.width,(PAPER.height - 2*FRAME_INSET)/frame.height);
  const width = frame.width * scale;
  const height = frame.height * scale;
  const left = (PAPER.width - copies*width - (copies-1)*gap)/2;
  return Array.from({length:copies},(_,i)=>({
    x:left+i*(width+gap), y:(PAPER.height-height)/2, width,height,scale
  }));
}

const images = new Map();

function loadArtwork(src) {
  if (!images.has(src)) {
    const pending = new Promise((resolve,reject)=>{
      const image = new Image();
      image.onload = ()=>resolve(image);
      image.onerror = ()=>reject(new Error('Gambar desain belum bisa dibuka.'));
      image.src = src;
    });
    images.set(src,pending);
    pending.catch(()=>images.delete(src));
  }
  return images.get(src);
}

export function loadFrame(frame) {
  return frame.src ? loadArtwork(frame.src) : Promise.resolve(null);
}

export function loadPaperTexture() {
  return loadArtwork('/art/payment.webp');
}

function drawFrame(front,frame,artwork,photos,edits,effect,scale) {
  if (artwork && !frame.overlay) {
    front.drawImage(artwork,0,0);
    const [left,top,right,bottom] = frame.mount;
    front.fillStyle=frame.color;
    front.fillRect(left,top,right-left,bottom-top);
  } else {
    front.fillStyle='#ffffff';
    front.fillRect(0,0,frame.width,frame.height);
  }
  frame.windows.forEach(([left,top,right,bottom],i)=>{
    const photo = photos[i];
    const w = right-left, h = bottom-top;
    const rotated = frame.oriented?.[i];
    if (photo && rotated) {
      const [x,y,width,height,degrees] = rotated;
      front.save();
      front.translate(x,y);
      front.rotate(degrees*Math.PI/180);
      drawPhoto(front,photo,adjustedCrop(photo,width,height,edits?.[i]),-width/2,-height/2,width,height,effect,scale);
      front.restore();
    } else if (photo) drawPhoto(front,photo,adjustedCrop(photo,w,h,edits?.[i]),left,top,w,h,effect,scale);
    else {
      front.fillStyle='#f3ddca';
      front.fillRect(left,top,w,h);
    }
  });

  if (frame.overlay && artwork) front.drawImage(artwork,0,0);
  front.fillStyle=frame.ink ?? '#ffffff';
  for (const [left,top,right,bottom] of frame.dividers) {
    front.fillRect(left,top,right-left,bottom-top);
  }

}

export function composeSheet(frame, artwork, photos, {copies, filter, demo, paperTexture, edits, tone, scale=1}) {
  const sheet = document.createElement('canvas');
  sheet.width = Math.round(PAPER.width*scale);
  sheet.height = Math.round(PAPER.height*scale);
  const ctx = sheet.getContext('2d');
  ctx.scale(scale,scale);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = artwork && !frame.overlay ? '#591015' : '#ffffff';
  ctx.fillRect(0,0,PAPER.width,PAPER.height);
  if (artwork && !frame.overlay && paperTexture) {
    // The left part of this artwork is torn paper, without the tower illustration.
    const paperWidth = paperTexture.width * .64;
    const crop = cropRect(paperWidth,paperTexture.height,PAPER.width,PAPER.height);
    ctx.drawImage(paperTexture,crop.x,crop.y,crop.w,crop.h,0,0,PAPER.width,PAPER.height);
    ctx.fillStyle = '#2b070c2e';
    ctx.fillRect(0,0,PAPER.width,PAPER.height);
  }
  const plan = placements(frame,copies);
  const effect = photoEffect(filter,tone);
  for (const area of plan) {
    ctx.save();
    ctx.translate(area.x,area.y);
    ctx.scale(area.scale,area.scale);
    drawFrame(ctx,frame,artwork,photos,edits,effect,scale*area.scale);
    ctx.restore();
  }
  if (copies === 2) {
    ctx.strokeStyle = artwork ? '#f0d0af' : '#8c8282';
    ctx.setLineDash([7,7]);
    ctx.beginPath();
    ctx.moveTo(PAPER.width/2,Math.max(FRAME_INSET,plan[0].y-12));
    ctx.lineTo(PAPER.width/2,Math.min(PAPER.height-FRAME_INSET,plan[0].y+plan[0].height+12));
    ctx.stroke();
  }
  if (demo) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff0de';
    ctx.font = '10px Arial';
    ctx.fillText('DEMO · FOTO ILUSTRASI',PAPER.width/2,PAPER.height-5);
  }
  return sheet;
}

function photoEffect(filter,tone={}) {
  if (filter==='original' && !Object.values(tone).some(Boolean)) return null;
  const {r:red,g:green,b:blue} = FILTERS[filter] || FILTERS.original;
  const contrast = 1+(tone.contrast || 0)/100;
  const gain = 2**((tone.exposure || 0)/100);
  const brightness = (tone.brightness || 0)*1.5;
  const warm = (tone.temperature || 0)/100;
  const vintage = (tone.vintage || 0)/100;
  const shadows = (tone.shadows || 0)*2;
  const angle = (tone.hue || 0)*Math.PI/180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const hue = [
    [.213+.787*c-.213*s,.715-.715*c-.715*s,.072-.072*c+.928*s,0],
    [.213-.213*c+.143*s,.715+.285*c+.140*s,.072-.072*c-.283*s,0],
    [.213-.213*c-.787*s,.715-.715*c+.715*s,.072+.928*c+.072*s,0]
  ];
  const channel = ([a,b,c,d],r,g,bValue) => a*r+b*g+c*bValue+d;
  return data=>{
    for (let i=0; i<data.length; i+=4) {
      const r=data[i],g=data[i+1],b=data[i+2];
      const fr=channel(red,r,g,b), fg=channel(green,r,g,b), fb=channel(blue,r,g,b);
      const hr=channel(hue[0],fr,fg,fb), hg=channel(hue[1],fr,fg,fb), hb=channel(hue[2],fr,fg,fb);
      const luma=Math.min(1,Math.max(0,(.2126*hr+.7152*hg+.0722*hb)/255));
      const lift=shadows*(1-luma)**2;
      const rr=hr+(hr*.393+hg*.769+hb*.189-hr)*vintage;
      const gg=hg+(hr*.349+hg*.686+hb*.168-hg)*vintage;
      const bb=hb+(hr*.272+hg*.534+hb*.131-hb)*vintage;
      data[i]=(rr*(1+warm*.35)*gain-128)*contrast+128+brightness+lift;
      data[i+1]=(gg*gain-128)*contrast+128+brightness+lift;
      data[i+2]=(bb*(1-warm*.35)*gain-128)*contrast+128+brightness+lift;
    }
  };
}

function drawPhoto(ctx,photo,crop,x,y,width,height,effect,scale) {
  if (!effect) {
    ctx.drawImage(photo,crop.x,crop.y,crop.w,crop.h,x,y,width,height);
    return;
  }
  const buffer = document.createElement('canvas');
  buffer.width = Math.max(1,Math.round(width*scale));
  buffer.height = Math.max(1,Math.round(height*scale));
  const area = buffer.getContext('2d',{willReadFrequently:true});
  area.imageSmoothingQuality='high';
  area.drawImage(photo,crop.x,crop.y,crop.w,crop.h,0,0,buffer.width,buffer.height);
  const pixels = area.getImageData(0,0,buffer.width,buffer.height);
  effect(pixels.data);
  area.putImageData(pixels,0,0);
  ctx.drawImage(buffer,x,y,width,height);
}
