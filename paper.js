'use strict';

// Page positions use a 1000-unit wide coordinate system shared by the preview and export.
const Paper = (() => {
  const sizes = { a4: [595.276, 841.89], letter: [612, 792] };
  const measure = document.createElement('canvas').getContext('2d');
  const factors = {Caveat: 1.1, PatrickHand: .91, Kalam: .88};
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('es', {granularity: 'grapheme'});

  function noise(seed) {
    let n = seed | 0;
    return () => {
      n = Math.imul(1664525, n) + 1013904223 | 0;
      return (n >>> 0) / 4294967296 - .5;
    };
  }

  function layout(settings) {
    const {text, size, seed, variation, format, margin, spacing, custom, font, heading, doodle} = settings;
    const [widthPT, heightPT] = sizes[format];
    const height = 1000 * heightPT / widthPT;
    const random = noise(seed);
    const amp = variation / 100;
    const em = size * 1000 / widthPT;
    const step = Math.max(32, em * 1.18 * spacing / 100);
    const start = margin ? 137 : 77;
    const lineWidth = 938 - start;
    const top = 149;
    let y = top;
    const pages = [[]];
    const lines = text.normalize('NFC').replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n');
    const isTitle = heading && lines[0].trim().length > 0 && lines[0].trim().length <= 64;
    const widths = new Map();
    function lineParts(value, title) {
      const base = em * (title ? 1.66 : 1);
      const px = base * factors[font];
      measure.font = px + 'px ' + font;
      const items = [];
      const seq = segmenter && /[\u0300-\u036f\u200d\ud800-\udfff]/.test(value) ?
        Array.from(segmenter.segment(value), part => part.segment) : Array.from(value);
      for (const char of seq) {
        const options = custom?.glyphs?.[char];
        const glyph = options?.length ? options[Math.floor((.5 + random()) * options.length)] : null;
        const key = (title ? 'h' : 'p') + char;
        if (!widths.has(key)) widths.set(key, measure.measureText(char).width);
        const scale = 1 + random() * .16 * amp;
        const stretch = (glyph ? 1 : custom?.width || 1) * (1 + random() * .12 * amp);
        const space = /\s/.test(char);
        const advance = space ? .305 * base :
          glyph ? (glyph.width + .075) * base : widths.get(key) + .006 * base;
        items.push({char, glyph, px, base, scale, stretch, space,
          advance:advance * scale * stretch * (1 + random() * amp * (space ? .34 : .13)),
          tilt:random() * .18 * amp, offset:random() * .127 * base * amp,
          alpha: 1 - (.5 + random()) * .21 * amp});
      }
      return items;
    }
    function put(items, title) {
      if (y > height - Math.max(67, em * .8)) {
        pages.push([]);
        y = top;
      }
      let x = start + random() * amp * 11;
      const first = x;
      const drift = random() * .025 * amp;
      for (const item of items) {
        item.x = x;
        item.y = y + item.offset + Math.sin(x / 85 + y) * amp * 2 + drift * (x - start);
        x += item.advance;
      }
      pages.at(-1).push({items, title, y, first, width:x - first});
      y += step;
    }
    for (const [index, value] of lines.entries()) {
      const title = index === 0 && isTitle;
      const items = lineParts(value, title);
      if (!items.length) { put([],false); continue; }
      const available = lineWidth - (title && doodle ? 197 : 0);
      if (title && items.reduce((w, it) => w+it.advance,0) > available) {
        // Preserve long first lines at body size without forcing them into the drawing.
        if (doodle) y += step * Math.ceil(78/step);
        items.splice(0, items.length, ...lineParts(value,false));
      }
      const styled = title && items[0].base > em;
      let cursor = 0;
      while (cursor < items.length) {
        let end = cursor, split = cursor, w = 0;
        while (end < items.length && (end === cursor || w + items[end].advance <= (styled ? available : lineWidth))) {
          w += items[end].advance;
          if (items[end].space) split = end + 1;
          end++;
        }
        if (end < items.length && split > cursor && !items[end].space) end = split;
        put(items.slice(cursor, end), styled);
        cursor = end;
        while (cursor < items.length && items[cursor].space) cursor++;
      }
      if (styled && lines[1]?.trim()) y += step;
    }
    return {settings, pages, step, top, height, widthPT, heightPT, em, showDoodle:doodle && isTitle};
  }

  function path(ctx, d, width, color, fill = false) {
    const p = new Path2D(d);
    ctx.lineWidth = width;
    ctx.strokeStyle = ctx.fillStyle = color;
    if (fill) ctx.fill(p);
    else ctx.stroke(p);
  }
  function planet(ctx, color) {
    ctx.save();
    ctx.translate(819,112);
    ctx.rotate(-.35);
    const draw = (d,w=3.4) => path(ctx,d,w,color);
    draw('M-53 -12 C-72 -11 -97 -5 -98 2 C-99 18 -17 20 33 15 C67 13 97 7 96 0 Q95 -8 55 -12');
    draw('M-53 -5 Q-105 6 -53 8 C-22 11 35 10 63 5 Q97 -2 55 -6',2.4);
    draw('M-53 8 C-60 -25 -34 -56 0 -55 C31 -56 57 -31 54 5 M-50 17 C-36 68 33 67 51 15',4.3);
    draw('M-44 -29 Q-32 -48 -8 -49 M-50 -7 Q-50 -15 -47 -21 M-36 26 Q-29 39 -11 42 M-44 2 C-24 -3 25 -4 48 1',2.2);
    draw('M-35 -38 Q-20 -28 40 -34 M-25 -29 Q9 -22 44 -29 M-18 31 Q11 35 39 25 M10 41 Q27 38 31 34',2.5);
    for(const [x,y,r] of [[-94,-61,15],[99,-26,10],[77,50,14],[-83,29,7]]) {
      ctx.save();ctx.translate(x,y);ctx.rotate(.22);ctx.scale(r/12,r/12);
      draw('M0 -13 Q1 -2 10 0 Q1 1 0 13 Q-1 1 -11 0 Q-2 -1 0 -13Z',2.5);
      ctx.restore();
    }
    draw('M-76 -32 l1 1 M-115 -20 l1 1 M56 38 l1 1 M74 -38 l1 1 M50 65 l1 0',4.4);
    ctx.restore();
  }
  function rules(ctx, model) {
    const {height, settings:{paper,margin},top,step} = model;
    ctx.fillStyle='#fffefb';
    ctx.fillRect(0,0,1000,height);
    const unit = paper==='lined' ? step : step/2;
    const offset = top + 5;
    if (paper === 'dots') {
      ctx.fillStyle='#c3cbdc';
      for (let y = offset % unit; y < height; y+=unit) {
        for(let x=106 % unit; x<1000; x+=unit) {
          ctx.beginPath();ctx.arc(x,y,1.45,0,Math.PI*2);ctx.fill();
        }
      }
    } else if (paper!=='blank') {
      ctx.strokeStyle = paper==='lined' ? '#bed2ef' : '#d4e1f5';
      ctx.lineWidth=1.32;ctx.beginPath();
      for(let y=paper==='lined' ? offset-step : offset%unit;y<height;y+=unit){
        ctx.moveTo(0,y);ctx.lineTo(1000,y);
      }
      if(paper==='grid')for(let x=106 % unit;x<1000;x+=unit){ctx.moveTo(x,0);ctx.lineTo(x,height)}
      ctx.stroke();
    }
    if (margin) path(ctx,'M106 0 V'+height,1.65,'#f1a7ac');
  }

  function draw(canvas, model, page, width=1650) {
    const {pages,settings:{font,ink,custom,highlight,numbered},height,showDoodle} = model;
    canvas.width=width;canvas.height=Math.round(width*height/1000);
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.scale(width/1000, width/1000);
    ctx.lineCap=ctx.lineJoin='round';
    rules(ctx,model);
    if (page===0 && showDoodle) planet(ctx,ink);
    const tinted = new Map();
    for(const {items,title,y,first,width:len} of pages[page]){
      if (!items.length) continue;
      if(title && highlight){
        ctx.save();ctx.translate(first-6,y);ctx.scale((len+12)/400,items[0].base/67);
        path(ctx,'M-2 -16 L79 -14 L187 -17 L327 -18 L399 -21 L395 -11 L402 1 L306 2 L172 3 L-4 5 L1 -4Z',0,'#ffe688cd',true);
        ctx.restore();
      }
      ctx.font=items[0].px+'px '+font;
      ctx.fillStyle=ctx.strokeStyle=ink;
      ctx.lineWidth=items[0].px*((title?.019:.006)+(custom?.weight||0));
      for(const item of items){
        if(item.space)continue;
        const {x,y,stretch,scale,tilt,alpha,glyph,base,char}=item;
        ctx.save();
        ctx.translate(x,y);ctx.rotate(tilt);ctx.scale(stretch*scale,scale);ctx.globalAlpha=alpha;
        if(glyph){
          if(!tinted.has(glyph)){
            const mask=document.createElement('canvas');
            mask.width=glyph.canvas.width;mask.height=glyph.canvas.height;
            const pen=mask.getContext('2d');
            pen.drawImage(glyph.canvas,0,0);pen.globalCompositeOperation='source-in';
            pen.fillStyle=ink;pen.fillRect(0,0,mask.width,mask.height);
            tinted.set(glyph,mask);
          }
          ctx.drawImage(tinted.get(glyph),0,-base*glyph.above,base*glyph.width,base*glyph.height);
        }else{
          if(custom)ctx.transform(1,0,-custom.slant,1,0,0);
          ctx.fillText(char,0,0);
          if(ctx.lineWidth>0)ctx.strokeText(char,0,0);
        }
        ctx.restore();
      }
    }
    if(numbered){
      ctx.fillStyle=ink;ctx.font='32px '+font;ctx.textAlign='center';
      ctx.fillText(page+1,500,height-28);
    }
    return canvas;
  }

  // JPEG streams are written one page at a time. The PDF contains no photo metadata.
  async function pdf(model, progress) {
    const {widthPT:w,heightPT:h,pages}=model;
    const parts=[], offsets=[0];
    let bytes=0;
    function write(chunk){parts.push(chunk);bytes+=typeof chunk==='string'?chunk.length:chunk.size}
    function object(id,content){
      offsets[id]=bytes;write(id+' 0 obj\n'+content+'\nendobj\n');
    }
    write('%PDF-1.4\n');
    object(1,'<< /Type /Catalog /Pages 2 0 R >>');
    object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
    const canvas=document.createElement('canvas');
    try{
      for(let i=0;i<pages.length;i++){
        if(!progress(i,pages.length))return null;
        const id=3+i*3;
        draw(canvas,model,i,1800);
        const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
        if(!jpeg)throw Error('No se pudo generar la página');
        object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>');
        const ops='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Im Do\nQ\n';
        object(id+1,'<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream');
        offsets[id+2]=bytes;
        write((id+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n');
        write(jpeg);write('\nendstream\nendobj\n');
      }
      const xref=bytes;
      write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
      for(const offset of offsets.slice(1))write(String(offset).padStart(10,'0')+' 00000 n \n');
      write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
      return new Blob(parts,{type:'application/pdf'});
    } finally {canvas.width=canvas.height=0}
  }
  return {layout,draw,pdf};
})();
