// Requires Poppler's pdftoppm to rasterize the same PDFs the user downloads.
const { test }=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {loadImage,createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const root=path.resolve(__dirname,'..');
const source=['grid-spec','samples','grid'].map(name=>
  fs.readFileSync(path.join(root,name+'.js'),'utf8')).join('\n');
const {GridReader,GridSpec,Samples}=new Function('document',source+'\nreturn {GridReader,GridSpec,Samples}')(
  {createElement:()=>createCanvas(1,1)}
);
GlobalFonts.registerFromPath(path.join(root,'fonts/PatrickHand.woff'),'PatrickHand');

async function sheet(format, fill=''){
  const pdf=path.join(root,'plantilla-'+format+'.pdf');
  const image=await loadImage(execFileSync('pdftoppm',['-r','144','-singlefile','-png',pdf]));
  const c=createCanvas(image.width,image.height),ctx=c.getContext('2d');
  ctx.drawImage(image,0,0);
  ctx.font='61px PatrickHand';ctx.fillStyle='#0c3195';ctx.textAlign='center';
  GridSpec.rows.forEach((row,j)=>Array.from(row).forEach((char,i)=>{
    if(fill.includes(char))ctx.fillText(char,c.width/2-504+112*i+56,c.height/2-590+120*j+94);
  }));
  return c;
}

// Project a flat sheet onto a dark desk with mild keystone distortion.
// Scale varies with distance from the camera, and the page is photographed sideways.
function camera(sheet){
  const c=createCanvas(1380,1150),ctx=c.getContext('2d');
  ctx.fillStyle='#353238';ctx.fillRect(0,0,c.width,c.height);
  const factor=.18,scale=.71;
  const src=sheet.getContext('2d').getImageData(0,0,sheet.width,sheet.height).data;
  const dst=ctx.getImageData(0,0,c.width,c.height);
  for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++){
    const y=1260-i, x=j-48;
    const k=scale-factor*y/sheet.height;
    const sy=Math.floor(y/k);
    const sx=Math.floor((x-(1-k/scale)*sheet.width*.5-y*.06)/k);
    if(sy<0 || sy>=sheet.height || sx<0 || sx>=sheet.width)continue;
    const p=4*(sy*sheet.width+sx), q=4*(j*c.width+i);
    const lighting=.72+.25*j/c.height;
    for(let channel=0;channel<3;channel++)dst.data[q+channel]=src[p+channel]*lighting;
  }
  ctx.putImageData(dst,0,0);
  return c;
}

function read(c){
  const points=GridReader.locate(c,Samples.contrast(c));
  assert.ok(points,'debe reconocer las cuatro marcas');
  const rect=GridReader.rectify(c,points);
  const analysis=GridReader.cells(Samples.contrast(rect),47);
  return Samples.extract(analysis,analysis.labels);
}

const all=GridSpec.rows.join('');
for(const format of ['carta','a4']){
  test(format+' · las etiquetas y las guías impresas no se leen como tinta',async()=>{
    const image=await sheet(format);
    assert.equal(read(image).length,0);
    assert.equal(read(camera(image)).length,0);
  });
  test(format+' · las casillas omitidas no desplazan las muestras',async()=>{
    const image=await sheet(format,'añEZ?5');
    assert.equal(read(image).map(g=>g.char).join(''),'añEZ?5');
    assert.equal(read(camera(image)).map(g=>g.char).join(''),'añEZ?5');
  });
  test(format+' · lectura y orientación de la plantilla completa con perspectiva',async()=>{
    const image=await sheet(format,all);
    const photo=camera(image);
    if(process.env.TRAZO_TEST_OUTPUT)fs.writeFileSync(path.join(process.env.TRAZO_TEST_OUTPUT,format+'-photo.jpg'),photo.toBuffer('image/jpeg',89));
    const jpeg=await loadImage(photo.toBuffer('image/jpeg',89));
    photo.getContext('2d').drawImage(jpeg,0,0);
    const glyphs=read(photo);
    assert.equal(new Set(glyphs.map(g=>g.char)).size,90);
    assert.equal(glyphs.map(g=>g.char).join(''),all);
    assert.ok(glyphs.find(g=>g.char==='m').width>glyphs.find(g=>g.char==='i').width);
  });
}

test('Rechaza imágenes sin marcas y cuadriláteros cruzados',()=>{
  const c=createCanvas(400,400);
  assert.equal(GridReader.locate(c,Samples.contrast(c)),null);
  const p=[{x:0,y:0},{x:350,y:0},{x:350,y:380},{x:0,y:380}];
  assert.equal(GridReader.valid(p),true);
  assert.equal(GridReader.valid([p[0],p[2],p[1],p[3]]),false);
});
