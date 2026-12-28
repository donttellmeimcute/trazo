'use strict';
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const symbols = {
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9.3 9a2.7 2.7 0 1 1 4.6 1.9Q12 12 12 13.7M12 17h.01',
  paste:'M9 5H6a2 2 0 0 0-2 2v13q0 2 2 2h12q2 0 2-2V7a2 2 0 0 0-2-2h-3M10 2h4q1 0 1 1v3q0 1-1 1h-4q-1 0-1-1V3q0-1 1-1M9 12h6m-6 4h4',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14m-9 4v7m4-7v7',
  reset:'M3 11a9 9 0 1 1 2.3 7M3 4v7h7',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  collapse:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  upload:'M12 16V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  eye:'M1.5 12S5.3 4.5 12 4.5 22.5 12 22.5 12 18.7 19.5 12 19.5 1.5 12 1.5 12M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
  file:'M6 2h8l5 5v13q0 2-2 2H6q-1 0-1-1V3q0-1 1-1m7 0v6h6',
  left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',
  minus:'M5 12h14',plus:'M5 12h14m-7-7v14',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2m1 0V7a5 5 0 1 1 10 0v3m-5 5v2',
  tune:'M3 7h9m5 0h4M3 17h4m5 0h9M17 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M12 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q3 0 5-4m4-5q2-3 4-3h3m-3-3 3 3-3 3',
  close:'M5 5l14 14M19 5 5 19',
  image:'M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M2 17l6-6 4 4 5-6 5 6M9 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+symbols[name]+'"/></svg>';
}
all('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));

const sampleText = $('text').value;
const checks = ['margin','heading','highlight','numbered','doodle'];
const ranges = ['size','variation','spacing'];
const defaultOptions = {
  text:sampleText,font:'Caveat',paper:'lined',ink:'#214ab2',seed:73,
  format:'a4',size:24,variation:45,spacing:110,margin:true,heading:true,highlight:true,
  numbered:false,doodle:true,useCustom:false
};
let options = {...defaultOptions}, model, sample=null, current=0, zoom=100, initialized=false;
let timer, undo, saveTimer, redraw;
const demoMode=new URLSearchParams(location.search).has('prueba');
const storeName='trazo:documento:1';
if(!demoMode)try { Object.assign(options,JSON.parse(localStorage.getItem(storeName)||'{}')); }catch{}
function save() {
  if(demoMode)return;
  try {localStorage.setItem(storeName,JSON.stringify(options))}catch{}
}
window.addEventListener('pagehide',save);

function toast(message, action) {
  clearTimeout(timer);
  $('toast').querySelector('span').textContent=message;
  $('undo').hidden=!action;
  $('toast').hidden=false;
  undo=action;
  timer=setTimeout(()=>{$('toast').hidden=true;undo=null},action?6500:3500);
}
$('undo').onclick=()=>{ $('toast').hidden=true;undo?.();undo=null };

function slider(id, suffix) {
  const input=$(id);
  input.style.setProperty('--fill',100*(input.value-input.min)/(input.max-input.min)+'%');
  input.nextElementSibling.value=input.value+suffix;
}
function sync() {
  if($('text').value!==options.text)$('text').value=options.text;
  ranges.forEach((key,i)=>{$(key).value=options[key];slider(key,i?'%':' pt')});
  checks.forEach(key=>$(key).checked=options[key]);
  $('format').value=options.format;
  $('color').value=options.ink;
  $('highlight').disabled=$('doodle').disabled=!options.heading;
  for(const [key,value] of [['font',options.useCustom?'':options.font],['paper',options.paper],['color',options.ink]]){
    all('[data-'+key+']').forEach(b=>b.setAttribute('aria-pressed',b.dataset[key]===value));
  }
  const wheel=$('color').parentElement;
  wheel.classList.toggle('active',!document.querySelector('[data-color][aria-pressed=true]'));
  wheel.style.setProperty('--swatch',options.ink);
  $('custom').classList.toggle('active',options.useCustom);
  $('custom').querySelector('span').textContent=sample ? 'Mi letra · '+(options.useCustom?'Editar':'Usar o editar') : 'Usar mi propia letra';
}

function fit() {
  const width=$('scroller').clientWidth;
  const pad=window.matchMedia('(max-width:760px)').matches?24:60;
  const size=Math.min(width-pad,Math.max(564,Math.min(760,width*.68)));
  document.querySelector('.sheet').style.width=(size*zoom/100)+'px';
  $('zoom').textContent=zoom+'%';
  $('minus').disabled=zoom<=50;
  $('plus').disabled=zoom>=200;
}

function renderPage(){
  if(!model)return;
  current=Math.min(Math.max(0,current),model.pages.length-1);
  $('pages').innerHTML=(current+1)+' <span>/ '+model.pages.length+'</span>';
  $('prev').disabled=current===0;
  $('next').disabled=current===model.pages.length-1;
  $('paper').setAttribute('aria-label','Página '+(current+1)+' de '+model.pages.length);
  Paper.draw($('paper'),model,current);
}
function render() {
  if(!initialized)return;
  const n=options.text.match(/\S+/g)?.length||0;
  $('stats').textContent=n+(n===1?' palabra':' palabras')+'  ·  '+options.text.length+(options.text.length===1?' carácter':' caracteres');
  $('export').disabled=n===0;
  $('clear').disabled=options.text.length===0;
  model=Paper.layout({...options,custom:options.useCustom?sample:null});
  renderPage();
}
function change(patch, resetPage=false) {
  Object.assign(options,patch);
  if(resetPage){current=0;$('scroller').scrollTop=0}
  sync();
  clearTimeout(saveTimer);saveTimer=setTimeout(save,300);
  cancelAnimationFrame(redraw);
  redraw=requestAnimationFrame(render);
}
function setText(text,reset=false) {
  const patch={text};
  if(options.text===sampleText && text!==sampleText)patch.doodle=false;
  if(text===sampleText)patch.doodle=true;
  change(patch,reset);
}
$('text').oninput=()=>setText($('text').value);
$('text').onpaste=e=>{
  const input=$('text'),incoming=e.clipboardData?.getData('text/plain');
  if(!incoming)return;
  const replacing=options.text===sampleText && input.selectionStart===input.selectionEnd;
  if(incoming.length+(replacing?0:input.value.length-input.selectionEnd+input.selectionStart)>input.maxLength) {
    e.preventDefault();toast('El texto supera los 120 000 caracteres. Pégalo en partes.');return;
  }
  if(replacing){e.preventDefault();replaceText(incoming)}
};
function replaceText(text) {
  const previous={text:options.text,doodle:options.doodle};
  setText(text.replace(/\r\n?/g,'\n'),true);
  $('text').scrollTop=0;
  if(previous.text)toast(text?'Texto pegado':'Texto borrado',()=>change(previous,true));
}
$('clear').onclick=()=>{replaceText('');$('text').focus()};
$('paste').onclick=async()=>{
  try{
    const text=await navigator.clipboard.readText();
    if(!text)return toast('El portapapeles está vacío.');
    if(text.length>$('text').maxLength)return toast('El texto supera los 120 000 caracteres.');
    replaceText(text);
  }catch{
    $('text').focus();$('text').select();toast('Usa el menú Pegar de tu dispositivo o Ctrl + V.');
  }
};
$('reset').onclick=()=>{
  const old={...options};
  change({...defaultOptions,text:options.text,doodle:options.text===sampleText},true);
  toast('Ajustes restablecidos',()=>change(old));
};
ranges.forEach(key=>$(key).oninput=()=>change({[key]:+$(key).value}));
checks.forEach(key=>$(key).onchange=()=>change({[key]:$(key).checked}));
$('format').onchange=()=>change({format:$('format').value});
all('[data-font]').forEach(b=>b.onclick=()=>change({font:b.dataset.font,useCustom:false}));
all('[data-paper]').forEach(b=>b.onclick=()=>change({paper:b.dataset.paper,margin:b.dataset.paper==='lined'}));
all('[data-color]').forEach(b=>{
  b.style.setProperty('--swatch',b.dataset.color);b.style.background='var(--swatch)';
  b.onclick=()=>change({ink:b.dataset.color});
});
$('color').oninput=()=>change({ink:$('color').value});
$('shuffle').onclick=()=>{
  if(!options.variation)return toast('Aumenta la variación para cambiar los trazos.');
  change({seed:options.seed+1});
};

function go(step){current+=step;renderPage();$('scroller').scrollTop=0}
$('prev').onclick=()=>go(-1);
$('next').onclick=()=>go(1);
function setZoom(value) {
  const scroller=$('scroller'),prev=zoom;
  zoom=Math.min(200,Math.max(50,value));fit();
  scroller.scrollLeft=(scroller.scrollWidth-scroller.clientWidth)/2;
  scroller.scrollTop=scroller.scrollTop*zoom/prev;
}
$('minus').onclick=()=>setZoom(zoom-10);
$('plus').onclick=()=>setZoom(zoom+10);
$('zoom').onclick=()=>setZoom(100);
new ResizeObserver(fit).observe($('scroller'));
function mode(name,button,label) {
  const on=document.body.classList.toggle(name);
  $(button).innerHTML=icon(on?'collapse':'expand');
  $(button).title=(on?'Reducir ':'Ampliar ')+label;
  $(button).setAttribute('aria-label',$(button).title);
  if(name==='text-mode'){
    all('aside > section:not(:first-child), aside .heading, header, .workspace').forEach(el=>el.inert=on);
    $('text').focus();
  }
  fit();
}
$('fullscreen').onclick=()=>mode('focus','fullscreen','vista previa');
$('expandText').onclick=()=>mode('text-mode','expandText','editor');
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){
    if(document.body.classList.contains('text-mode'))$('expandText').click();
    else if(document.body.classList.contains('focus'))$('fullscreen').click();
  }
  if(e.target===$('scroller')){
    if(e.key==='ArrowLeft'&&current>0)go(-1);
    if(e.key==='ArrowRight'&&current<model.pages.length-1)go(1);
  }
});
$('help').onclick=()=>$('instructions').showModal();
all('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('export').onclick=async()=>{
  render();
  if(!model||!options.text.trim())return;
  const dlg=$('working'),bar=dlg.querySelector('progress');
  let stopped=false;
  dlg.oncancel=()=>{stopped=true};
  $('cancelExport').onclick=()=>{stopped=true;dlg.close()};
  dlg.showModal();
  try{
    const blob=await Paper.pdf(model,(page,total)=>{
      $('progressText').textContent='Preparando página '+(page+1)+' de '+total;
      bar.max=total;bar.value=page+1;
      return !stopped;
    });
    if(!blob||stopped)return;
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    const title=options.text.trim().split('\n')[0].slice(0,55).replace(/[^\p{L}\p{N} _-]/gu,'').trim();
    link.href=url;link.download=(title||'Trazo')+'.pdf';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('PDF generado · '+model.pages.length+(model.pages.length===1?' página':' páginas'));
  }catch(error){console.error(error);toast('No se pudo crear el PDF. Prueba con menos páginas.')}
  finally{dlg.close()}
};

async function start(){
  sync();fit();$('export').disabled=true;
  const faces=['Caveat','Kalam','PatrickHand'];
  const results=await Promise.allSettled(faces.map(face=>document.fonts.load('45px '+face)));
  if(results.some(r=>r.status==='rejected'))toast('No se pudieron cargar todas las fuentes. Recarga la página.');
  sample=await Samples.setup({$,slider,toast,demoMode,activeFont:()=>options.font,apply(result){
    sample=result;
    change({useCustom:!!sample,...(sample?{font:sample.font}:{})});
  }});
  if(!sample)options.useCustom=false;
  initialized=true;sync();render();
  const params=new URLSearchParams(location.search);
  if(params.has('plantilla') || params.has('dibujar'))$('custom').click();
  if(params.has('dibujar'))$('padMode').click();
}
start();
