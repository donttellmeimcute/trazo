'use strict';

// Template geometry is generated from the same source as both printable PDFs.
// Points are always ordered clockwise, starting with the hollow square.
const GridReader = (() => {
  const {frameW, frameH, cellW, cellH, padX, padY, rows, labelH, marker} = GridSpec;
  const total = rows.join('').length;
  const distance = (a,b) => Math.hypot(b.x-a.x, b.y-a.y);
  const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);

  function valid(points) {
    if(points.length!==4)return false;
    return points.every((a,i)=>{
      const b=points[(i+1)%4], c=points[(i+2)%4];
      const width=distance(a,b),height=distance(b,c);
      return width>95 && width<height*2.3 && cross(a,b,c)>width*height*.55;
    });
  }

  function locate(canvas,scores) {
    const w=canvas.width, h=canvas.height;
    const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
    const ink=new Uint8Array(w*h);
    // Local contrast lets a square on a shadowed sheet survive. The brightness
    // test also retains solid marker interiors when the frame fills the photo.
    for(let p=0;p<ink.length;p++){
      const k=p*4;
      const light=(pixels[k]+2*pixels[k+1]+pixels[k+2])/4;
      ink[p]=light<155 && (scores[p]>65 || light<75) ? 1 : 0;
    }
    const maxSize=Math.max(w,h)*.078, minSize=Math.max(5,Math.max(w,h)*.006);
    const stack=new Int32Array(ink.length);
    const candidates=[];
    const dirs=[-1,1,-w,w];
    for(let start=0;start<ink.length;start++){
      if(!ink[start])continue;
      let n=0,area=0,x0=w,x1=0,y0=h,y1=0,sx=0,sy=0;
      stack[n++]=start;ink[start]=0;
      while(n){
        const i=stack[--n],y=Math.floor(i/w),x=i-y*w;
        area++;sx+=x;sy+=y;
        x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
        for(const offset of dirs){
          const j=i+offset;
          if(!ink[j] || (offset===1 && x===w-1) || (offset===-1 && x===0))continue;
          stack[n++]=j;ink[j]=0;
        }
      }
      const dx=x1-x0+1,dy=y1-y0+1;
      const fill=area/(dx*dy);
      if(dx<minSize || dy<minSize || dx>maxSize || dy>maxSize ||
          dx/dy<.55 || dx/dy>1.82 || fill<.335)continue;
      const x=sx/area,y=sy/area;
      // Compare a central patch to the dark ring surrounding the white center.
      let inside=0,border=0;
      const radius=Math.sqrt(area);
      const gray=(u,v)=>{
        const k=4*(Math.round(y+v)*w+Math.round(x+u));
        return (pixels[k]+pixels[k+1]*2+pixels[k+2])/4;
      };
      for(let j=0;j<16;j++){
        const u=radius*Math.cos(j*Math.PI/8),v=radius*Math.sin(j*Math.PI/8);
        inside+=gray(u*.09,v*.09);
        border+=gray(u*.435,v*.435);
      }
      if(inside>16*155 && inside-border>16*53)
        candidates.push({x,y,size:Math.sqrt(area/.75),hollow:true,fill});
      else if(inside<16*135 && fill>.44)
        candidates.push({x,y,size:radius,hollow:false,fill});
    }
    const largest=(a,b)=>b.size*b.fill-a.size*a.fill;
    const origins=candidates.filter(p=>p.hollow).sort(largest).slice(0,8);
    const filled=candidates.filter(p=>!p.hollow).sort(largest).slice(0,24);
    let best=null,cost=Infinity;
    for(const a of origins){
      const possible=filled.filter(b=>b.size>a.size*.5 && b.size<a.size*1.95);
      for(const b of possible)for(const d of possible){
        if(cross(a,b,d)<=0)continue;
        for(const c of possible){
          const points=[a,b,c,d];
          if(!valid(points))continue;
          const lengths=[distance(a,b),distance(b,c),distance(c,d),distance(d,a)];
          const expected=[frameW,frameH,frameW,frameH];
          let error=0;
          for(let i=0;i<4;i++){
            const localScale=(points[i].size+points[(i+1)%4].size)/(2*marker);
            error+=Math.abs(Math.log(lengths[i]/(expected[i]*localScale)));
          }
          const centerError=Math.hypot(a.x+c.x-b.x-d.x,a.y+c.y-b.y-d.y)/distance(a,c);
          error+=centerError;
          if(error<1.12 && error<cost){best=points;cost=error}
        }
      }
    }
    return best;
  }

  // Project coordinates in the unit square into the image quadrilateral.
  function projection([a,b,c,d]){
    const x1=b.x-c.x,x2=d.x-c.x,x3=a.x-b.x+c.x-d.x;
    const y1=b.y-c.y,y2=d.y-c.y,y3=a.y-b.y+c.y-d.y;
    const det=x1*y2-x2*y1;
    const g=(x3*y2-x2*y3)/det, h=(x1*y3-x3*y1)/det;
    return [b.x-a.x+g*b.x,d.x-a.x+h*d.x,a.x,
            b.y-a.y+g*b.y,d.y-a.y+h*d.y,a.y,g,h];
  }
  function rectify(canvas,points){
    if(!valid(points))throw Error('Revisa el orden de las cuatro marcas.');
    const [a,b,c,d,e,f,g,h]=projection(points);
    const w=canvas.width, height=canvas.height;
    const src=canvas.getContext('2d').getImageData(0,0,w,height).data;
    const rect=document.createElement('canvas');
    rect.width=2*cellW*rows[0].length;rect.height=2*cellH*rows.length;
    const ctx=rect.getContext('2d',{willReadFrequently:true});
    const out=ctx.createImageData(rect.width,rect.height);
    for(let y=0;y<rect.height;y++){
      const v=(padY+(y+.5)/2)/frameH;
      for(let x=0;x<rect.width;x++){
        const u=(padX+(x+.5)/2)/frameW;
        const z=1/(g*u+h*v+1);
        const X=Math.max(0,Math.min(w-1.001,(a*u+b*v+c)*z));
        const Y=Math.max(0,Math.min(height-1.001,(d*u+e*v+f)*z));
        const ix=Math.floor(X),iy=Math.floor(Y),dx=X-ix,dy=Y-iy;
        const p=4*(iy*w+ix),q=4*(y*rect.width+x);
        for(let k=0;k<3;k++){
          const t=src[p+k]*(1-dx)+src[p+k+4]*dx;
          const s=src[p+k+4*w]*(1-dx)+src[p+k+4*w+4]*dx;
          out.data[q+k]=t*(1-dy)+s*dy;
        }
        out.data[q+3]=255;
      }
    }
    ctx.putImageData(out,0,0);
    return rect;
  }

  // Clip out the printed headers and frame before sampling ink. Each accepted
  // cell carries its own label. Empty cells never shift any other character.
  function cells(scores,threshold){
    const w=2*cellW*rows[0].length,h=2*cellH*rows.length;
    const mask=new Uint8ClampedArray(w*h),lines=[],labels=[];
    const cutoff=Math.max(35,threshold);
    for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){
      const char=rows[j][i];
      const left=i*cellW*2+7,right=(i+1)*cellW*2-7;
      const y1=(j*cellH+labelH)*2+6,y2=(j+1)*cellH*2-7;
      let count=0;
      for(let y=y1;y<y2;y++)for(let x=left;x<right;x++){
        const p=y*w+x;
        if(scores[p]<cutoff-8)continue;
        let near=0;
        for(const delta of [-1,1,-w,w,-w-1,-w+1,w-1,w+1]){
          if(scores[p+delta]>=cutoff)near++;
        }
        if(near<2)continue;
        mask[p]=(scores[p]-cutoff)*8+90;
        if(mask[p]>=90)count++;
      }
      if(count<(/[.,;:]/.test(char)?7:18))continue;
      labels.push(char);
      lines.push({left,right,y1,y2,runs:[[left,right]],height:y2-y1});
    }
    return {mask,w,h,lines,labels};
  }
  return {total,locate,valid,rectify,cells};
})();
