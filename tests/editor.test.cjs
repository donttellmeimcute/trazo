// Run with Node 20+ after installing @napi-rs/canvas and pdf-lib as test dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, Path2D, GlobalFonts } = require('@napi-rs/canvas');
const { PDFDocument } = require('pdf-lib');
const root = path.resolve(__dirname, '..');

for (const name of ['Caveat','Kalam','PatrickHand']) {
  assert.ok(GlobalFonts.registerFromPath(path.join(root,'fonts',name+'.woff'),name));
}
const document = { createElement(tag) {
  assert.equal(tag, 'canvas');
  return createCanvas(1, 1);
}};
const load = name => new Function('document','Path2D',
  fs.readFileSync(path.join(root,name.toLowerCase()+'.js'),'utf8')+'\nreturn '+name
)(document,Path2D);
const Paper = load('Paper');
const Samples = load('Samples');
const text = fs.readFileSync(path.join(root,'index.html'),'utf8').split('</textarea>')[0].split('maxlength="120000">')[1];
const options = { text, font:'Caveat', paper:'lined', ink:'#214ab2', seed:73,
  format:'a4', size:24, variation:45, spacing:110, margin:true, heading:true, highlight:true,
  numbered:false, doodle:true };

test('Dibujo estable entre la vista previa y la descarga', () => {
  const previews = [73,73,74].map(seed => {
    const model=Paper.layout({...options,seed});
    assert.equal(model.pages.length,1);
    return Paper.draw(createCanvas(1,1),model,0,600).toBuffer('image/png');
  });
  assert.deepEqual(previews[0],previews[1]);
  assert.notDeepEqual(previews[0],previews[2]);
  if(process.env.TRAZO_TEST_OUTPUT)fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,'paper.png'),previews[0]);
});

test('A4, Carta, saltos, palabras largas y caracteres del español', () => {
  const input='¿Árbol o piña?\n\n'+'áéíóúñ'.repeat(95)+'\n¡Último renglón!';
  for (const format of ['letter','a4'])for (const size of [14,24,34]){
    const model=Paper.layout({...options,text:input,format,size});
    const rows=model.pages.flat();
    const result=rows.flatMap(row=>row.items.map(item=>item.char)).join('');
    assert.equal(result,input.replace(/\n/g,''));
    for(const row of rows) {
      assert.ok(row.y<model.height-40);
      assert.ok(row.first+row.width<960);
    }
  }
});

test('Detección de renglones y extracción de muestras en dos líneas',()=>{
  const canvas=createCanvas(1500,255);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fcf9ee';ctx.fillRect(0,0,1500,255);
  ctx.fillStyle='#183bb5';ctx.font='68px PatrickHand';
  const labels=['abcdefghijklmnñopqrstuvwxyz','Hola'];
  labels.forEach((row,j)=>Array.from(row).forEach((c,i)=>ctx.fillText(c,20+i*54,94+108*j)));
  const analysis=Samples.analyze(Samples.contrast(canvas),canvas.width,canvas.height,47);
  assert.equal(analysis.lines.length,2);
  const glyphs=Samples.extract(analysis,labels);
  assert.equal(glyphs.map(g=>g.char).join(''),labels.join(''));
  const custom={...analysis.profile,glyphs:{}};
  for (const g of glyphs)(custom.glyphs[g.char]??=[]).push(g);
  assert.equal(custom.glyphs.a.length,2);
  const model=Paper.layout({...options,text:'Hola niña\n\nHola niña, ¡qué día!',custom,doodle:false});
  assert.ok(model.pages[0][0].items.find(g=>g.char==='ñ').glyph);
  const result=Paper.draw(createCanvas(1,1),model,0,600);
  if(process.env.TRAZO_TEST_OUTPUT){
    fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,'muestra.png'),canvas.toBuffer('image/png'));
    fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,'letras.png'),result.toBuffer('image/png'));
  }
});

test('Endereza y separa los cuatro renglones del modelo inclinado',()=>{
  const canvas=createCanvas(1800,760);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f8f8f5';ctx.fillRect(0,0,1800,760);
  ctx.translate(900,380);ctx.rotate(-.08);
  ctx.fillStyle='#143890';ctx.font='72px PatrickHand';
  const template=fs.readFileSync(path.join(root,'index.html'),'utf8')
    .split('<pre id="modelText">')[1].split('</pre>')[0].replace(/ /g,'').split('\n');
  template.forEach((line,j)=>Array.from(line).forEach((c,i)=>ctx.fillText(c,-800+60*i,-204+148*j)));
  const aligned=Samples.deskew(canvas,Samples.contrast(canvas));
  assert.ok(Math.abs(aligned.angle-.08)<.01);
  const analysis=Samples.analyze(aligned.scores,aligned.canvas.width,aligned.canvas.height,47);
  assert.equal(analysis.lines.length,4);
  const glyphs=Samples.extract(analysis,template);
  assert.equal(glyphs.map(g=>g.char).join(''),template.join(''));
  if(process.env.TRAZO_TEST_OUTPUT)fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,'modelo.png'),canvas.toBuffer('image/png'));
});

test('Los espacios entre palabras no se confunden con letras estrechas',()=>{
  const lines=['Los apuntes de hoy','Me gusta mirar las estrellas.','México, tierra de volcanes','El sistema solar'];
  for(const font of ['Caveat','Kalam','PatrickHand']){
    const canvas=createCanvas(1250,470),ctx=canvas.getContext('2d');
    ctx.fillStyle='#f9f8f4';ctx.fillRect(0,0,1250,470);
    ctx.strokeStyle='#c4cfef';ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<6;i++){ctx.moveTo(0,70+96*i);ctx.lineTo(1250,70+96*i)}
    ctx.stroke();ctx.fillStyle='#2954ae';ctx.font='56px '+font;
    lines.forEach((line,i)=>ctx.fillText(line,80,68+i*96));
    const out=Samples.deskew(canvas,Samples.contrast(canvas));
    const scanned=Samples.analyze(out.scores,out.canvas.width,out.canvas.height,47);
    assert.equal(scanned.lines.length,lines.length);
    const extracted=Samples.extract(scanned,lines);
    assert.equal(extracted.map(g=>g.char).join(''),lines.join('').replace(/ /g,''));
  }
});

test('PDF con doce páginas y referencias válidas',async()=>{
  const model=Paper.layout({...options,text:'Apuntes\n'+'Un renglón de prueba.\n'.repeat(270),numbered:true});
  assert.equal(model.pages.length,12);
  const pdf=await Paper.pdf(model,()=>true);
  const bytes=Buffer.from(await pdf.arrayBuffer());
  const parsed=await PDFDocument.load(bytes);
  assert.equal(parsed.getPageCount(),12);
  assert.equal(parsed.getPage(0).getHeight(),841.89);
  if(process.env.TRAZO_TEST_OUTPUT)fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,'test.pdf'),bytes);
});
