'use strict';

const WritingPad = (() => {
  function create($, onCount) {
    const list=Array.from(GridSpec.rows.join(''));
    const pad=$('penPad'), pen=pad.getContext('2d',{willReadFrequently:true});
    const select=$('padSelect'), board=$('padCells');
    const letters=new Map();
    let index=0, pointer=null;
    const current=()=>letters.get(list[index]) || [];

    function line(points){
      const first=points[0];
      pen.lineCap=pen.lineJoin='round';
      pen.strokeStyle='#214ab2';pen.lineWidth=13;
      pen.beginPath();pen.moveTo(first.x,first.y);
      if(points.length===1)pen.lineTo(first.x+.1,first.y);
      else for(const point of points.slice(1))pen.lineTo(point.x,point.y);
      pen.stroke();
    }
    function draw(strokes) {
      pen.clearRect(0,0,pad.width,pad.height);
      for(const stroke of strokes)line(stroke);
    }
    function update(){
      draw(current());
      $('padCount').textContent=letters.size+' de '+list.length;
      $('padUndo').disabled=$('padClear').disabled=!current().length;
      $('padBack').disabled=index===0;
      $('padNext').disabled=index===list.length-1;
      select.selectedIndex=index;
      for(let i=0;i<list.length;i++){
        const el=board.children[i],done=letters.has(list[i]);
        el.setAttribute('aria-pressed',String(i===index));
        el.classList.toggle('done',done);
        el.setAttribute('aria-label',list[i]+(done?' completada':' pendiente'));
      }
      onCount(letters.size);
    }
    function go(i){
      pointer=null;
      index=Math.max(0,Math.min(i,list.length-1));
      update();
      const cell=board.children[index];
      const rect=cell.getBoundingClientRect(), bounds=board.getBoundingClientRect();
      if(rect.bottom>bounds.bottom)board.scrollTop+=rect.bottom-bounds.bottom+4;
      if(rect.top<bounds.top)board.scrollTop-=bounds.top-rect.top+4;
    }
    for(const [i,char] of list.entries()){
      const button=document.createElement('button');
      button.textContent=char;
      button.onclick=()=>go(i);
      board.append(button);
      select.add(new Option(char,char));
    }
    function position(event){
      const rect=pad.getBoundingClientRect();
      return {x:(event.clientX-rect.left)*pad.width/rect.width,
              y:(event.clientY-rect.top)*pad.height/rect.height};
    }
    pad.onpointerdown=e=>{
      if(pointer!==null || e.button!==0)return;
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);pointer=e.pointerId;
      const strokes=current(), stroke=[position(e)];
      strokes.push(stroke);letters.set(list[index],strokes);line(stroke);
    };
    pad.onpointermove=e=>{
      if(pointer!==e.pointerId)return;
      const point=position(e), stroke=current().at(-1);
      line([stroke.at(-1),point]);stroke.push(point);
    };
    pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=e=>{
      if(pointer!==e.pointerId)return;
      pointer=null;update();
    };
    function erase(all){
      if(all || current().length<=1)letters.delete(list[index]);
      else current().pop();
      pointer=null;update();
    }
    $('padClear').onclick=()=>erase(true);
    $('padUndo').onclick=()=>erase(false);
    $('padBack').onclick=()=>go(index-1);
    $('padNext').onclick=()=>go(index+1);
    select.onchange=()=>go(select.selectedIndex);

    function collect(extract){
      const w=pad.width,h=pad.height;
      const bbox={left:0,right:w,y1:0,y2:h,height:h,runs:[[0,w]]};
      const glyphs=[];
      for(const [char,strokes] of letters){
        draw(strokes);
        const pixels=pen.getImageData(0,0,w,h).data;
        const mask=new Uint8ClampedArray(w*h);
        for(let k=0;k<mask.length;k++)mask[k]=pixels[4*k+3];
        glyphs.push(...extract({mask,w,h,lines:[bbox]},[char]));
      }
      draw(current());
      return glyphs;
    }
    return {collect, update, reset(){letters.clear();go(0)}};
  }
  return {create};
})();
