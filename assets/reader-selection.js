(()=>{'use strict';
 const body=document.querySelector('#reading-body');if(!body)return;
 const ns='http://www.w3.org/2000/svg',paint=document.createElementNS(ns,'svg');paint.classList.add('reader-selection-paint');paint.setAttribute('aria-hidden','true');paint.setAttribute('focusable','false');document.body.append(paint);
 let frame=0,scrollFrame=0,boxes=[],paintTop=Infinity,paintBottom=-Infinity,areaLeft=0,areaRight=0;
 function clear(){boxes=[];document.documentElement.classList.remove('reader-selection-painted');paint.replaceChildren();}
 function visible(){
  const top=scrollY-innerHeight,bottom=scrollY+2*innerHeight;let lo=0,hi=boxes.length;while(lo<hi){const middle=(lo+hi)>>1;if(boxes[middle].bottom<top)lo=middle+1;else hi=middle;}
  const fragment=document.createDocumentFragment();for(let i=lo;i<boxes.length&&boxes[i].top<bottom;i++){const b=boxes[i],r=document.createElementNS(ns,'rect');r.setAttribute('x',Math.max(areaLeft,b.left));r.setAttribute('y',Math.max(top,b.top));r.setAttribute('width',Math.max(0,Math.min(areaRight,b.right)-Math.max(areaLeft,b.left)));r.setAttribute('height',Math.min(bottom,b.bottom)-Math.max(top,b.top));fragment.append(r);}
  paint.replaceChildren(fragment);paintTop=scrollY-innerHeight*.5;paintBottom=scrollY+innerHeight*.5;
 }
 function position(){scrollFrame=0;if(boxes.length){paint.setAttribute('viewBox',`0 ${scrollY} ${innerWidth} ${innerHeight}`);paint.setAttribute('width',innerWidth);paint.setAttribute('height',innerHeight);if(scrollY<paintTop||scrollY>paintBottom)visible();}}
 function draw(){
  frame=0;const selection=getSelection();if(matchMedia("(forced-colors: active)").matches||!selection||selection.isCollapsed||selection.rangeCount!==1)return clear();
  const selected=selection.getRangeAt(0);if(!selected.intersectsNode(body))return clear();
  const range=selected.cloneRange();if(!body.contains(range.startContainer))range.setStart(body,0);if(!body.contains(range.endContainer))range.setEnd(body,body.childNodes.length);
  const area=body.getBoundingClientRect();areaLeft=area.left;areaRight=area.right;
  // Walk only the selected text nodes, starting at the actual range boundary.
  const root=range.commonAncestorContainer,walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),groups=new Map();let node=range.startContainer;
  if(node.nodeType!==Node.TEXT_NODE){const child=node.childNodes[range.startOffset];if(child){walker.currentNode=child;node=child.nodeType===Node.TEXT_NODE?child:walker.nextNode();}else{walker.currentNode=node;while(node&&node!==root&&!node.nextSibling)node=node.parentNode;if(!node||node===root)node=null;else{node=node.nextSibling;walker.currentNode=node;if(node.nodeType!==Node.TEXT_NODE)node=walker.nextNode();}}}else walker.currentNode=node;
  while(node){
   if(range.comparePoint(node,0)>0)break;
   const start=node===range.startContainer?range.startOffset:0,end=node===range.endContainer?range.endOffset:node.length;
   if(end>start&&(node.nodeValue.slice(start,end).trim()||node.parentElement.closest("p,li"))){const owner=node.parentElement.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,pre,figcaption')||node.parentElement.closest('.reading-block,.original,.translation')||node.parentElement;const part=document.createRange();part.setStart(node,start);part.setEnd(node,end);const rects=groups.get(owner)||[];for(const r of part.getClientRects())if(r.width>.2&&r.height>2&&r.height<120&&r.right>areaLeft&&r.left<areaRight)rects.push(r);groups.set(owner,rects);}
   if(node===range.endContainer)break;node=walker.nextNode();
  }
  boxes=[];
  // Group all inline runs of a visual line, even when link or note metrics differ.
  const rows=[];
  for(const [owner,rects] of groups){
   if(!rects.length)continue;
   const style=getComputedStyle(owner),leading=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.2;
   const isolated=owner.closest('pre,table,figure,figcaption,code,math,.source-math');
   rects.sort((a,b)=>a.top-b.top||a.left-b.left);const lines=[];
   for(const r of rects){
    const last=lines.at(-1),overlap=last?Math.min(last.bottom,r.bottom)-Math.max(last.top,r.top):0;
    if(last && overlap>=Math.min(last.bottom-last.top,r.height)*.4 && r.left<=last.right+leading && r.right>=last.left-leading){
     last.left=Math.min(last.left,r.left);last.right=Math.max(last.right,r.right);
     last.top=Math.min(last.top,r.top);last.bottom=Math.max(last.bottom,r.bottom);
    }else lines.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom,leading,owner,isolated});
   }
   for(const line of lines)rows.push(line);
  }
  rows.sort((a,b)=>a.top-b.top||a.left-b.left);
  // Adjacent text lines meet at a shared edge. Bridge only the blank space
  // between prose blocks, never figures, tables, separate columns or widgets.
  const obstacles=[];
  if(groups.size>1)for(const el of body.querySelectorAll('img:not(.source-inline-symbol),video,canvas,iframe,hr,table,pre,figure,.reading-access-gate,.source-math')){
    if(!range.intersectsNode(el))continue;
    const r=el.getBoundingClientRect();if(r.width&&r.height)obstacles.push(r);
  }
  obstacles.sort((a,b)=>a.top-b.top);let cursor=0;const directions=new Map();
  // Match continuous text selection: interior rows span the reading column.
  // The first and last line keep the native range's actual character edges.
  const margins=getComputedStyle(body);
  const leftEdge=areaLeft+parseFloat(margins.paddingLeft)+body.clientLeft;
  const rightEdge=leftEdge+body.clientWidth-parseFloat(margins.paddingRight)-parseFloat(margins.paddingLeft);
  function add(left,right,top,bottom){
   if(right>left && bottom>top)boxes.push({left,right,top:top+scrollY,bottom:bottom+scrollY});
  }
  for(let i=0;i<rows.length;i++){
   const b=rows[i],a=rows[i-1];
   if(!directions.has(b.owner))directions.set(b.owner,getComputedStyle(b.owner).direction==='rtl');
   const rtl=directions.get(b.owner);
   const left=b.isolated||(!rtl?i===0:i===rows.length-1)?b.left:leftEdge;
   const right=b.isolated||(!rtl?i===rows.length-1:i===0)?b.right:rightEdge;
   if(a && !a.isolated && !b.isolated && b.top>a.bottom){
    while(cursor<obstacles.length&&obstacles[cursor].bottom<=a.bottom)cursor++;
    if(!(obstacles[cursor]?.top<b.top)){
     // Fill the entire leading and paragraph margin. A short final line
     // trims only its own row, never the preceding paragraph's whitespace.
     const before=(i===1)?Math.min((b.top-a.bottom)/2,Math.max(0,(a.leading-a.bottom+a.top)/2)):0;
     const after=(i===rows.length-1)?Math.min((b.top-a.bottom)/2,Math.max(0,(b.leading-b.bottom+b.top)/2)):0;
     const start=a.bottom+before,end=b.top-after;
     if(before)add(rtl?leftEdge:a.left,rtl?a.right:rightEdge,a.bottom-.25,start+.25);
     add(leftEdge,rightEdge,start-.25,end+.25);
     if(after)add(left,right,end-.25,b.top+.25);
    }
   }
   add(left,right,b.top,b.bottom);
  }
  if(!boxes.length)return clear();
  boxes.sort((a,b)=>a.top-b.top||a.left-b.left);
  // One rectangle can cover thousands of fully selected lines. Clip at
  // display time so tall selections remain stable during autoscroll.
  const runs=[];
  for(const b of boxes){
   const last=runs.at(-1);
   if(last && last.left===b.left && last.right===b.right && b.top<=last.bottom+.01)last.bottom=Math.max(last.bottom,b.bottom);
   else runs.push(b);
  }
  boxes=runs;visible();position();document.documentElement.classList.add('reader-selection-painted');
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
 document.addEventListener('selectionchange',schedule);document.addEventListener('pointerup',schedule);document.addEventListener('keyup',schedule);addEventListener('resize',schedule,{passive:true});addEventListener('scroll',()=>{if(!scrollFrame&&boxes.length)scrollFrame=requestAnimationFrame(position);},{passive:true});new ResizeObserver(schedule).observe(body);document.addEventListener("visibilitychange",schedule);window.visualViewport?.addEventListener("resize",schedule,{passive:true});document.fonts?.ready.then(schedule);
})();
