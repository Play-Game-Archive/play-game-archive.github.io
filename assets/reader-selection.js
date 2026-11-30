(()=>{'use strict';
 const body=document.querySelector('#reading-body');if(!body)return;
 const ns='http://www.w3.org/2000/svg',paint=document.createElementNS(ns,'svg');paint.classList.add('reader-selection-paint');paint.setAttribute('aria-hidden','true');paint.setAttribute('focusable','false');document.body.append(paint);
 let frame=0,scrollFrame=0,boxes=[],paintTop=Infinity,paintBottom=-Infinity,areaLeft=0,areaRight=0;
 function clear(){boxes=[];document.documentElement.classList.remove('reader-selection-painted');paint.replaceChildren();}
 function visible(){
  const top=scrollY-innerHeight,bottom=scrollY+2*innerHeight;let lo=0,hi=boxes.length;while(lo<hi){const middle=(lo+hi)>>1;if(boxes[middle].bottom<top)lo=middle+1;else hi=middle;}
  const fragment=document.createDocumentFragment();for(let i=lo;i<boxes.length&&boxes[i].top<bottom;i++){const b=boxes[i],r=document.createElementNS(ns,'rect');r.setAttribute('x',Math.max(areaLeft,b.left));r.setAttribute('y',b.top);r.setAttribute('width',Math.max(0,Math.min(areaRight,b.right)-Math.max(areaLeft,b.left)));r.setAttribute('height',b.bottom-b.top);fragment.append(r);}
  paint.replaceChildren(fragment);paintTop=scrollY-innerHeight*.5;paintBottom=scrollY+innerHeight*.5;
 }
 function position(){scrollFrame=0;if(boxes.length){paint.setAttribute('viewBox',`0 ${scrollY} ${innerWidth} ${innerHeight}`);paint.setAttribute('width',innerWidth);paint.setAttribute('height',innerHeight);if(scrollY<paintTop||scrollY>paintBottom)visible();}}
 function draw(){
  frame=0;const selection=getSelection();if(!selection||selection.isCollapsed||selection.rangeCount!==1)return clear();
  const selected=selection.getRangeAt(0);if(!selected.intersectsNode(body))return clear();
  const range=selected.cloneRange();if(!body.contains(range.startContainer))range.setStart(body,0);if(!body.contains(range.endContainer))range.setEnd(body,body.childNodes.length);
  const area=body.getBoundingClientRect();areaLeft=area.left;areaRight=area.right;
  // Walk only the selected text nodes, starting at the actual range boundary.
  const root=range.commonAncestorContainer,walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),groups=new Map();let node=range.startContainer;
  if(node.nodeType!==Node.TEXT_NODE){const child=node.childNodes[range.startOffset];if(child){walker.currentNode=child;node=child.nodeType===Node.TEXT_NODE?child:walker.nextNode();}else{walker.currentNode=node;while(node&&node!==root&&!node.nextSibling)node=node.parentNode;if(!node||node===root)node=null;else{node=node.nextSibling;walker.currentNode=node;if(node.nodeType!==Node.TEXT_NODE)node=walker.nextNode();}}}else walker.currentNode=node;
  while(node){
   if(range.comparePoint(node,0)>0)break;
   const start=node===range.startContainer?range.startOffset:0,end=node===range.endContainer?range.endOffset:node.length;
   if(end>start&&node.nodeValue.slice(start,end).trim()){const owner=node.parentElement.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,pre,figcaption')||node.parentElement.closest('.reading-block,.original,.translation')||node.parentElement;const part=document.createRange();part.setStart(node,start);part.setEnd(node,end);const rects=groups.get(owner)||[];for(const r of part.getClientRects())if(r.width>.2&&r.height>2&&r.height<120&&r.right>areaLeft&&r.left<areaRight)rects.push(r);groups.set(owner,rects);}
   if(node===range.endContainer)break;node=walker.nextNode();
  }
  boxes=[];
  // Join line boxes inside each paragraph. Separate paragraphs and language layers
  // never share a group, even if their visual gap happens to be very small.
  for(const [owner,rects] of groups){
   const style=getComputedStyle(owner),lineHeight=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.2;
   rects.sort((a,b)=>a.top-b.top||a.left-b.left);const lines=[];
   for(const r of rects){const last=lines.at(-1),overlap=last?Math.min(last.bottom,r.bottom)-Math.max(last.top,r.top):0;
    if(last&&overlap>Math.min(last.height,r.height)*.5){last.left=Math.min(last.left,r.left);last.right=Math.max(last.right,r.right);last.top=Math.min(last.top,r.top);last.bottom=Math.max(last.bottom,r.bottom);last.height=last.bottom-last.top;}
    else lines.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height});
   }
   const joined=lines.map(r=>({...r}));for(let i=1;i<lines.length;i++){const previous=lines[i-1],current=lines[i],gap=current.top-previous.bottom,overlap=Math.min(previous.right,current.right)-Math.max(previous.left,current.left);if(gap>=0&&(current.top+current.bottom-previous.top-previous.bottom)/2<=(Number.isFinite(lineHeight)?lineHeight*1.45:Math.max(previous.height,current.height)*1.8)&&overlap>0){const middle=(previous.bottom+current.top)/2;joined[i-1].bottom=middle+.5;joined[i].top=middle-.5;}}
   for(const b of joined){b.top+=scrollY;b.bottom+=scrollY;boxes.push(b);}
  }
  if(!boxes.length)return clear();boxes.sort((a,b)=>a.top-b.top||a.left-b.left);visible();position();document.documentElement.classList.add('reader-selection-painted');
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
 document.addEventListener('selectionchange',schedule);document.addEventListener('pointerup',schedule);document.addEventListener('keyup',schedule);addEventListener('resize',schedule,{passive:true});addEventListener('scroll',()=>{if(!scrollFrame&&boxes.length)scrollFrame=requestAnimationFrame(position);},{passive:true});new ResizeObserver(schedule).observe(body);document.fonts?.ready.then(schedule);
})();
