'use strict';

// Separate ink from the local paper tone, then find rows by horizontal projection.
// All pixel processing is local. A transcript, when present, labels the cutouts.
const Samples = (() => {
  const storageKey = 'trazo:letra:1';
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const median = values => values.sort((a,b)=>a-b)[Math.floor(values.length/2)] || 0;
  function surface(width,height) {
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    return canvas;
  }
  function prepare(image, angle) {
    const rotate = angle % 180 !== 0 && Number.isInteger(angle/90);
    const ratio=Math.min(1,1900/Math.max(image.width,image.height));
    const w=Math.round(image.width*ratio), h=Math.round(image.height*ratio);
    const c=surface(rotate?h:w,rotate?w:h);
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);
    ctx.drawImage(image,-w/2,-h/2,w,h);
    return c;
  }
  function contrast(canvas) {
    const w=canvas.width,h=canvas.height;
    const {data}=canvas.getContext('2d').getImageData(0,0,w,h);
    const gray=new Uint8Array(w*h),integral=new Uint32Array((w+1)*(h+1));
    for(let y=0;y<h;y++){
      let sum=0;
      for(let x=0;x<w;x++){
        const k=y*w+x,p=k*4;
        gray[k]=(data[p]*3+data[p+1]*5+data[p+2]*2)/10;
        sum+=gray[k];
        integral[(y+1)*(w+1)+x+1]=sum+integral[y*(w+1)+x+1];
      }
    }
    const scores=new Uint8Array(w*h);
    const r=clamp(Math.round(w*.025),12,50);
    for(let y=0;y<h;y++){
      const y1=Math.max(0,y-r),y2=Math.min(h,y+r+1);
      for(let x=0;x<w;x++){
        const x1=Math.max(0,x-r),x2=Math.min(w,x+r+1);
        const total=integral[y2*(w+1)+x2]-integral[y2*(w+1)+x1]-integral[y1*(w+1)+x2]+integral[y1*(w+1)+x1];
        const mean=total/((x2-x1)*(y2-y1));
        scores[y*w+x]=Math.max(0, (mean-gray[y*w+x])*255/Math.max(100,mean));
      }
    }
    return scores;
  }
  // Find a small rotation that concentrates ink into horizontal rows. Use a
  // sparse projection so that large phone photos stay inexpensive to align.
  function deskew(canvas,scores) {
    const w=canvas.width,h=canvas.height,xs=[],ys=[];
    const stride=Math.max(1,Math.ceil(Math.sqrt(w*h/240000)));
    for(let y=1;y<h;y+=stride)for(let x=1;x<w;x+=stride){
      if(scores[y*w+x]>57){xs.push(x-w/2);ys.push(y)}
    }
    if(xs.length<140 || xs.length>105000 || w<120)return {canvas,scores,angle:0};
    const profile=new Uint32Array(h+w+3);
    function score(slope){
      profile.fill(0);
      let total=0;
      for(let i=0;i<xs.length;i++){
        const at=Math.round((ys[i]+w/2-slope*xs[i])/(2*stride));
        total+=2*profile[at]++ + 1;
      }
      return total;
    }
    const initial=score(0);
    let best=initial,slope=0;
    for(let i=-56;i<=56;i++){
      const candidate=i*.0025;
      const value=score(candidate);
      if(value>best){slope=candidate;best=value}
    }
    if(best<initial*1.08 || Math.abs(slope)<.006)return {canvas,scores,angle:0};
    const angle=-Math.atan(slope);
    const c=surface(Math.ceil(w+h*Math.abs(slope)),Math.ceil(h+w*Math.abs(slope)));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.translate(c.width/2,c.height/2);ctx.rotate(angle);ctx.drawImage(canvas,-w/2,-h/2);
    return {canvas:c,scores:contrast(c),angle};
  }
  function spans(values, min, gap) {
    const result=[];
    for(let i=0;i<values.length;i++){
      if(values[i]<min)continue;
      const prev=result.at(-1);
      if(prev && i-prev[1]<=gap)prev[1]=i+1;
      else result.push([i,i+1]);
    }
    return result;
  }
  function analyze(scores,w,h,threshold) {
    const mask=new Uint8ClampedArray(w*h),rows=new Uint16Array(h);
    for(let i=0;i<scores.length;i++) mask[i]=clamp((scores[i]-threshold)*8+90,0,255);
    // Suppress long straight rules without erasing intersections with handwriting.
    function unrule(index,len,stride,across,edge) {
      let start=0;
      for(let k=0;k<=len;k++){
        if(k!==len && mask[index+stride*k]>90)continue;
        if(k-start>len*.48){
          for(let j=start;j<k;j++){
            const p=index+j*stride;
            if(edge || !(mask[p-across] && mask[p+across]))mask[p]=0;
          }
        }
        start=k+1;
      }
    }
    for(let y=0;y<h;y++)unrule(y*w,w,1,w*4,y<4 || y>=h-4);
    for(let x=0;x<w;x++)unrule(x,h,w,4,x<4 || x>=w-4);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(!mask[i])continue;
      if(!mask[i-1]&&!mask[i+1]&&!mask[i-w]&&!mask[i+w])mask[i]=0;
      if(mask[i]>90)rows[y]++;
    }
    const bands=spans(rows,Math.max(2,Math.floor(w/330)),Math.max(2,Math.round(w/250)));
    const maxH=Math.max(0,...bands.map(b=>b[1]-b[0]));
    const lines=[];
    let pixels=0,segments=0,edgeSum=0,edgeN=0;
    const widths=[];
    for(const [y1,y2] of bands){
      const height=y2-y1;
      if(height<Math.max(5,maxH*.21))continue;
      const cols=new Uint16Array(w);
      for(let y=y1;y<y2;y++)for(let x=0;x<w;x++){
        const i=y*w+x;
        if(mask[i]<90)continue;
        pixels++;cols[x]++;
        if(x>0 && x<w-1 && y<h-1 && y>0){
          const dx=mask[i+1]-mask[i-1],dy=mask[i+w]-mask[i-w];
          edgeSum+=dx*dy;edgeN+=dx*dx;
        }
      }
      const runs=spans(cols,1,0).filter(([a,b])=>b-a>1 || cols[a]>height*.13);
      if(!runs.length)continue;
      for(const [l,r] of runs){
        if(r-l>height*.15 && r-l<height*1.3)widths.push((r-l)/height);
        segments++;
      }
      const left=runs[0][0], right=runs.at(-1)[1];
      if(right-left<3)continue;
      lines.push({y1,y2,left,right,height,cols,runs});
    }
    const slant=clamp(edgeSum/Math.max(1,edgeN)*1.9,-.3,.48);
    const aspect=median(widths)||.49;
    const typical=median(lines.map(l=>l.height))||1;
    const density=pixels/Math.max(1,segments*typical*typical);
    const font=slant>.16?'Caveat':(aspect<.49?'PatrickHand':'Kalam');
    const profile={font, slant:slant-({Caveat:.28,PatrickHand:0,Kalam:.17}[font]),
      width:clamp(aspect/.5,.76,1.21), weight:clamp((density-.105)*.14,0,.025)};
    return {mask,lines,profile,w,h,pixels};
  }

  // Constrain possible boundaries to an interval around the expected character
  // width. A dynamic program favors whitespace and avoids cutting through ink.
  function splitLine(line,label) {
    const {cols,left,right,height,runs}=line;
    const chars=Array.from(label.normalize('NFC')).filter(c=>!(/\s/.test(c)));
    if(!chars.length || chars.length>right-left)return [];
    if(chars.length===runs.length) return chars.map((char,i)=>({char,l:runs[i][0],r:runs[i][1]}));
    // Anchor words to the broadest gaps before resolving touching characters.
    // Otherwise a wide gap can be mistaken for a narrow letter.
    const words=label.trim().split(/\s+/);
    if(words.length>1 && runs.length>=words.length){
      const spaces=runs.slice(1).map(([start],i)=>({index:i+1,width:start-runs[i][1]}));
      const breaks=spaces.sort((a,b)=>b.width-a.width).slice(0,words.length-1);
      const boundaries=[0,...breaks.map(g=>g.index).sort((a,b)=>a-b),runs.length];
      const groups=words.map((word,i)=>{
        const parts=runs.slice(boundaries[i],boundaries[i+1]);
        return {...line,runs:parts,left:parts[0][0],right:parts.at(-1)[1]};
      });
      const typical=(right-left)/chars.length;
      if(breaks.at(-1).width>height*.08 && groups.every((g,i)=>{
        const avg=(g.right-g.left)/Array.from(words[i]).length;
        return avg>typical*.22 && avg<typical*2.3;
      }))return groups.flatMap((g,i)=>splitLine(g,words[i]));
    }
    const gaps=Array.from(label.trim().normalize('NFC').replace(/\s+/g,' ')).reduce((list,c)=>{
      if(c===' ')list[list.length-1]=true;
      else list.push(false);
      return list;
    },[]);
    const ratios=chars.map((c,i)=>(/[ilíI!¡.,:;'|]/u.test(c)?.46:/[mMwW]/.test(c)?1.42:1)+(gaps[i]?.65:0)+(gaps[i-1]?.65:0));
    const unit=(right-left)/ratios.reduce((a,b)=>a+b,0);
    const ink=new Uint32Array(cols.length+1);
    for(let i=left;i<right;i++)ink[i+1]=ink[i]+cols[i];
    let last=[{at:left,cost:0}],expected=left;
    for(let i=0;i<chars.length;i++){
      const aim=unit*ratios[i];
      expected+=aim;
      const span=Math.min(110,Math.ceil(unit*2.8));
      const final=i===chars.length-1;
      const low=final?right:Math.max(left+i+1,Math.floor(expected-span));
      const high=final?right:Math.min(right-(chars.length-i-1),Math.ceil(expected+span));
      const next=[];
      for(let at=low;at<=high;at++){
        const cut=final?0:Math.min(cols[at-1],cols[at])*9/height + (cols[at-1]+cols[at])*.5/height;
        let best=Infinity,prev;
        for(const node of last){
          if(node.at>=at || ink[at]===ink[node.at])continue;
          const widthCost=(at-node.at-aim)/unit;
          const cost=node.cost+4*widthCost*widthCost;
          if(cost<best){best=cost;prev=node}
        }
        if(prev)next.push({at,prev,cost:best+cut});
      }
      last=next;
    }
    let node=last[0];
    const parts=[];
    for(let i=chars.length-1;i>=0 && node;i--){
      parts.unshift({char:chars[i],l:node.prev.at,r:node.at});node=node.prev;
    }
    return parts;
  }

  function extract(analysis,labels) {
    const {mask,w,lines}=analysis;
    const glyphs=[];
    for(const [i,line] of lines.entries()){
      for(const {l,r,char} of splitLine(line,labels[i])){
        let x1=r,x2=l,top=line.y2,bottom=line.y1;
        for(let y=line.y1;y<line.y2;y++)for(let x=l;x<r;x++){
          if(mask[y*w+x]<90)continue;
          x1=Math.min(x1,x);x2=Math.max(x2,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
        }
        const width=x2-x1,height=bottom-top;
        if(width<1 || height<1) continue;
        const original=surface(width,height),ctx=original.getContext('2d');
        const pixels=ctx.createImageData(width,height);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          pixels.data[4*(y*width+x)+3]=mask[(y+top)*w+x+x1];
        }
        ctx.putImageData(pixels,0,0);
        const scale=Math.min(1,112/Math.max(width,height));
        const canvas=surface(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
        canvas.getContext('2d').drawImage(original,0,0,canvas.width,canvas.height);
        original.width=0;
        let above=/[a-z]/.test(char) && !/[bdfhijklt]/.test(char) ? .435 : .69;
        let below=/[gjpqy]/.test(char) ? .22 : 0;
        if(/[ÁÉÍÓÚÜÑ]/.test(char))above=.82;
        if(/[.,]/.test(char))above=.12;
        if(/[:;]/.test(char))above=.44;
        if(/[,;]/.test(char))below=.1;
        if(/[¿¡]/.test(char)){above=.46;below=.21}
        if(/[+]/.test(char))above=.49;
        if(/[-–—]/.test(char))above=.29;
        const extent=/[-–—]/.test(char) ? .065 : char==='+' ? .4 : above+below;
        const maxWidth=/[mwMW]/.test(char) ? .98 : .79;
        glyphs.push({char,above,height:extent,width:clamp(extent*width/height,.08,maxWidth),canvas,x1,x2,top,bottom});
        if(glyphs.length>=500)return glyphs;
      }
    }
    return glyphs;
  }

  function persist(profile) {
    const glyphs={};
    for(const [char,values] of Object.entries(profile.glyphs)){
      glyphs[char]=values.map(({width,height,above,canvas})=>({width,height,above,url:canvas.toDataURL()}));
    }
    localStorage.setItem(storageKey,JSON.stringify({...profile,glyphs}));
  }

  async function restore() {
    try{
      const profile=JSON.parse(localStorage.getItem(storageKey));
      if(!profile)return null;
      for(const values of Object.values(profile.glyphs))for(const glyph of values){
        if(!glyph.url.startsWith('data:image/png;base64,'))return null;
        const image=new Image(); image.src=glyph.url;
        await image.decode();
        glyph.canvas=surface(image.width,image.height);
        glyph.canvas.getContext('2d').drawImage(image,0,0);
        delete glyph.url;
      }
      return profile;
    }catch{return null}
  }

  async function setup({$,slider,toast,apply,demoMode,activeFont}) {
    const dlg=$('samples'),canvas=$('scan'),drop=$('drop'),source=$('photo'),transcript=$('transcript');
    let saved=demoMode?null:await restore(),image=null,angle=0,analysis,scores,selected=[],timer=0,session=0,confirmDelete=false;
    let mode='grid',raw=null,rectified=null,manual=false,marks=[];
    const baseProfile=()=>({font:activeFont(),slant:0,width:1,weight:0});
    const pad=WritingPad.create($,count=>{
      if(mode!=='pad')return;
      $('apply').textContent=count ? 'Aplicar letras' : 'Usar mi letra';
      $('apply').disabled=!count && !saved;
    });
    const template=$('modelText').textContent.replace(/ /g,'').trim();
    const guide=template.split('\n').map(line=>{
      const row=document.createElement('span');
      for(const char of line){
        const cell=document.createElement('span');
        cell.textContent=char;
        row.append(cell);
      }
      return row;
    });
    $('modelText').replaceChildren(...guide);
    const report=msg=>$('photoError').textContent=msg;
    function status(){
      $('saved').hidden=!saved;
      const count=Object.keys(saved?.glyphs||{}).length;
      $('saved').querySelector('span').textContent=count===1?'1 carácter guardado':count?count+' caracteres guardados':'Estilo guardado';
      $('apply').disabled=!saved;
      $('apply').textContent='Usar mi letra';
      confirmDelete=false;
      $('forget').textContent='Borrar muestras';
    }
    function clean(){
      clearTimeout(timer);session++;
      image=null;analysis=null;scores=null;selected=[];raw=null;rectified=null;
      marks=[];manual=false;pad.reset();
      canvas.width=canvas.height=0;
      transcript.value='';source.value='';$('glyphs').replaceChildren();$('modelGuide').open=false;
      $('photoEditor').hidden=true;drop.hidden=false;
      $('threshold').value=47;report('');status();
    }
    function switchMode(next){
      clearTimeout(timer);
      mode=next;session++;report('');status();
      for(const key of ['grid','pad','notes'])$(key+'Mode').setAttribute('aria-pressed',String(mode===key));
      $('gridIntro').hidden=mode!=='grid' || !!image;
      $('freeIntro').hidden=mode!=='notes';
      $('padEditor').hidden=mode!=='pad';
      $('photoEditor').hidden=!image || mode==='pad';
      $('noteFields').hidden=mode!=='notes';
      $('uploadTitle').textContent=mode==='grid'?'Sube tu plantilla':'Sube una foto de tu letra';
      $('sampleTip').textContent=mode==='notes'?
        'Usa letra de molde y recorta la imagen al área escrita. Las letras que falten usarán el estilo base.':
        'Las casillas vacías conservan tus muestras anteriores o usan la letra base.';
      drop.hidden=!!image || mode==='pad';
      if(mode==='pad')pad.update();
      else if(image)processImage();
      dlg.scrollTop=0;
    }
    for(const key of ['grid','pad','notes'])$(key+'Mode').onclick=()=>switchMode(key);
    $('custom').onclick=()=>{clean();switchMode('grid');dlg.showModal()};
    dlg.onclose=clean;
    $('choose').onclick=$('replace').onclick=()=>source.click();
    source.onchange=()=>load(source.files[0]);
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('hover')};
    drop.ondragleave=()=>drop.classList.remove('hover');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('hover');load(e.dataTransfer.files[0])};
    dlg.onpaste=e=>{
      const file=e.clipboardData.files[0];
      if(mode!=='pad' && file?.type.startsWith('image/')){e.preventDefault();load(file)}
    };
    async function load(file){
      if(!file)return;
      const id=++session;
      if(!/^image\/(jpeg|png|webp|avif|heic|heif|bmp)$/i.test(file.type)){
        report('Elige una foto en JPG, PNG o WebP.');return;
      }
      const url=URL.createObjectURL(file);
      try{
        const photo=new Image();photo.src=url;await photo.decode();
        if(id!==session)return;
        if(photo.width<16 || photo.height<16)throw Error();
        image=photo;angle=0;transcript.value='';
        switchMode(mode);
      }catch(e){
        if(id===session || image?.src===url){clean();switchMode(mode);report('No se pudo leer la imagen. Prueba con un JPG o PNG más grande.')}
      }finally{URL.revokeObjectURL(url);source.value=''}
    }
    function showAlignment(on){
      manual=on;
      $('manualGuide').hidden=!on;
      $('samplePreview').classList.toggle('manual',on);
      $('contrastControl').hidden=on;
      $('adjust').hidden=mode!=='grid' || on;
      $('samplePreview').scrollTop=0;
    }
    function processImage(){
      clearTimeout(timer);
      showAlignment(false);
      raw=prepare(image,angle);
      rectified=null;
      const contrasts=contrast(raw);
      if(mode==='grid'){
        const corners=GridReader.locate(raw,contrasts);
        if(corners)readGrid(corners);
        else manualAlignment(true);
        return;
      }
      const aligned=deskew(raw,contrasts);
      canvas.width=aligned.canvas.width;canvas.height=aligned.canvas.height;
      scores=aligned.scores;
      raw=null;rescan();
    }
    function readGrid(points){
      showAlignment(false);
      rectified=GridReader.rectify(raw,points);
      scores=contrast(rectified);
      canvas.width=rectified.width;canvas.height=rectified.height;
      rescan();
    }
    function manualAlignment(failed){
      clearTimeout(timer);
      showAlignment(true);
      analysis=null;marks=[];selected=[];report('');
      $('review').hidden=true;$('apply').disabled=true;
      $('detected').textContent=failed?
        'No encontré las cuatro marcas. Señala sus centros o cambia a «Foto libre» si son apuntes.':
        'Marca el centro de cada cuadrado en sentido horario, empezando por el hueco.';
      canvas.width=raw.width;canvas.height=raw.height;
      paintMarks();
    }
    function paintMarks(){
      const ctx=canvas.getContext('2d');
      ctx.drawImage(raw,0,0);
      const radius=Math.max(6,canvas.width*.018);
      for(const [i,p] of marks.entries()){
        ctx.fillStyle='#2245d1';ctx.strokeStyle='white';ctx.lineWidth=radius*.15;
        ctx.beginPath();ctx.arc(p.x,p.y,radius,0,2*Math.PI);ctx.fill();ctx.stroke();
        ctx.fillStyle='white';ctx.textAlign='center';ctx.font='bold '+radius*1.3+'px sans-serif';
        ctx.fillText(i+1,p.x,p.y+radius*.47);
      }
      $('cornerHint').textContent=['1 · Toca el centro de la marca hueca.','2 · Marca superior derecha.',
        '3 · Marca inferior derecha.','4 · Marca inferior izquierda.'][marks.length];
      $('cornerUndo').disabled=!marks.length;
    }
    canvas.onclick=event=>{
      if(!manual)return;
      const box=canvas.getBoundingClientRect();
      marks.push({x:(event.clientX-box.left)*canvas.width/box.width,
                  y:(event.clientY-box.top)*canvas.height/box.height});
      if(marks.length===4){
        if(GridReader.valid(marks)){readGrid(marks);return}
        marks=[];report('Repite las cuatro marcas en sentido horario. Empieza por el cuadrado hueco.');
      }
      paintMarks();
    };
    $('cornerUndo').onclick=()=>{marks.pop();paintMarks()};
    $('adjust').onclick=()=>manualAlignment(false);
    function rescan(){
      $('threshold').min=mode==='grid'?35:12;
      slider('threshold','');
      if(mode==='grid'){
        const tile=GridReader.cells(scores,+$('threshold').value);
        analysis={...tile,profile:baseProfile()};
      }else{
        analysis=analyze(scores,canvas.width,canvas.height,+$('threshold').value);
      }
      review();
    }
    $('threshold').oninput=()=>{slider('threshold','');delay(rescan)};
    $('rotate').onclick=()=>{angle=(angle+90)%360;processImage()};
    $('alphabet').onclick=()=>{transcript.value=template.split('\n')[0];review()};
    $('useModel').onclick=()=>{transcript.value=template;review()};
    function delay(callback){
      $('apply').disabled=true;
      clearTimeout(timer);timer=setTimeout(callback,190);
    }
    transcript.oninput=()=>delay(review);
    function paint(){
      const {mask,w,h,lines}=analysis;
      const ctx=canvas.getContext('2d');
      if(mode==='grid'){
        ctx.drawImage(rectified,0,0);
        ctx.lineWidth=2;
        for(const g of selected){
          ctx.strokeStyle=g.skip?'#b8384d':'#198168';
          ctx.strokeRect(g.x1-3,g.top-3,g.x2-g.x1+6,g.bottom-g.top+6);
        }
        return;
      }
      const view=ctx.createImageData(w,h);
      for(let i=0;i<mask.length;i++){
        const p=i*4;
        view.data[p]=255-mask[i]*.89;view.data[p+1]=255-mask[i]*.78;
        view.data[p+2]=255-mask[i]*.57;view.data[p+3]=255;
      }
      ctx.putImageData(view,0,0);
      ctx.lineWidth=Math.max(1,w/600);ctx.strokeStyle='#398a6ca9';ctx.fillStyle='#398a6c0d';
      if(selected.length){
        for(const g of selected)if(!g.skip)ctx.strokeRect(g.x1-1,g.top-1,g.x2-g.x1+2,g.bottom-g.top+2);
      }else for(const line of lines){
        ctx.fillRect(0,line.y1,w,line.height);ctx.strokeRect(0,line.y1,w,line.height);
      }
    }
    function refreshCount(){
      const n=selected.filter(s=>!s.skip).length;
      $('reviewText').textContent=(n===1?'1 muestra seleccionada. ':n+' muestras seleccionadas. ')+
        'Toca las que quieras descartar.';
      $('apply').disabled=n===0;
      $('apply').textContent=saved?'Añadir muestras':'Aplicar letras';
    }
    function review(){
      clearTimeout(timer);report('');selected=[];$('glyphs').replaceChildren();
      const {lines,pixels}=analysis;
      $('detected').textContent=lines.length===1?'1 renglón detectado':lines.length+' renglones detectados';
      $('review').hidden=true;$('apply').disabled=true;
      const labels=transcript.value.split('\n').map(t=>t.trim()).filter(Boolean);
      if(mode==='grid'){
        $('detected').textContent=lines.length+' de '+GridReader.total+' casillas con tinta';
        if(!lines.length)report('La plantilla está vacía o la tinta es muy clara. Prueba con una foto más nítida o baja el contraste.');
        else showSamples(analysis.labels);
      }
      else if(!lines.length||pixels<40)report('No se distinguen trazos. Baja el contraste o recorta la foto para dejar solo el texto.');
      else if(!labels.length){
        $('apply').textContent='Usar estilo aproximado';$('apply').disabled=false;
      }else if(labels.length!==lines.length) report('Hay '+labels.length+' líneas de texto y '+lines.length+' en la foto. Ajusta los saltos de línea, el contraste o el recorte.');
      else if(labels.join('').replace(/\s/g,'').length>500)report('Usa una muestra de hasta 500 caracteres por foto.');
      else showSamples(labels);
      paint();
    }
    function showSamples(labels){
        selected=extract(analysis,labels);
        $('review').hidden=false;
        if(!selected.length)report('No se encontraron letras separadas. Prueba una foto más nítida.');
        for(const g of selected){
          const button=document.createElement('button'),thumb=surface(68,76);
          const k=Math.min(58/g.canvas.width,64/g.canvas.height);
          const w=g.canvas.width*k,h=g.canvas.height*k;
          thumb.getContext('2d').drawImage(g.canvas,(68-w)/2,(76-h)/2,w,h);
          button.append(thumb,document.createTextNode(g.char));
          button.setAttribute('aria-pressed','true');button.title='Incluir '+g.char;
          button.onclick=()=>{g.skip=!g.skip;button.setAttribute('aria-pressed',String(!g.skip));refreshCount();paint()};
          $('glyphs').append(button);
        }
        refreshCount();
    }
    $('forget').onclick=()=>{
      if(!confirmDelete){confirmDelete=true;$('forget').textContent='Confirmar borrado';return}
      try{if(!demoMode)localStorage.removeItem(storageKey)}catch{report('No se pudo borrar el almacenamiento local.');return}
      saved=null;apply(null);status();
      if(mode==='pad')pad.update();
      else if(analysis)review();
    };
    $('apply').onclick=()=>{
      if(mode==='pad')selected=pad.collect(extract);
      if((mode==='pad' && !selected.length) || (mode!=='pad' && !image)){
        if(saved)apply(saved);
        dlg.close();return;
      }
      const glyphs={...(saved?.glyphs||{})};
      for(const g of selected){
        if(g.skip)continue;
        glyphs[g.char]=[...(glyphs[g.char]||[]),g].slice(-6);
      }
      const profile=mode==='pad' ? baseProfile() : analysis.profile;
      saved={...profile,glyphs};
      const count=Object.keys(glyphs).length;
      let message=selected.length?'Mi letra · '+(count===1?'1 carácter disponible':count+' caracteres disponibles'):'Estilo aproximado aplicado';
      try{if(!demoMode)persist(saved)}catch{message='Letra aplicada solo durante esta sesión. Almacenamiento lleno o bloqueado.'}
      apply(saved);dlg.close();toast(message);
    };
    return saved;
  }
  return {setup,contrast,deskew,analyze,extract};
})();
