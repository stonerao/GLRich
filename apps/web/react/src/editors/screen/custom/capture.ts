export const customCaptureSource = String.raw`
async function capturePreview(){
 if(window.__glrichPendingImages?.())throw Error('图片资源正在加载，请稍后重试');
 const root=document.getElementById('root'),rect=root.getBoundingClientRect();
 await Promise.all([...root.querySelectorAll('img')].filter(image=>image.currentSrc||image.getAttribute('src')).map(async image=>{try{if(typeof image.decode==='function')await image.decode();else if(!image.complete||!image.naturalWidth)throw Error()}catch{throw Error('图片尚未加载完成或不可用')}}));
 function copy(node){
  if(node.nodeType!==Node.ELEMENT_NODE)return node.cloneNode();
  if(['SCRIPT','STYLE','LINK','IFRAME'].includes(node.tagName))return document.createTextNode('');
  const clone=node.tagName==='CANVAS'?document.createElement('img'):node.cloneNode(false),computed=getComputedStyle(node);
  for(const key of computed)clone.style?.setProperty(key,computed.getPropertyValue(key));
  if(node.tagName==='CANVAS')clone.setAttribute('src',node.toDataURL('image/png'));
  else for(const child of node.childNodes)clone.appendChild(copy(child));
  if(node instanceof HTMLInputElement)clone.setAttribute('value',node.value);
  if(node instanceof HTMLTextAreaElement)clone.textContent=node.value;
  if(node instanceof HTMLOptionElement&&node.selected)clone.setAttribute('selected','');
  return clone;
 }
 const clone=copy(root);clone.style.width=rect.width+'px';clone.style.height=rect.height+'px';clone.style.margin='0';clone.style.transform='none';clone.setAttribute('xmlns','http://www.w3.org/1999/xhtml');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+rect.width+'" height="'+rect.height+'"><foreignObject width="100%" height="100%">'+new XMLSerializer().serializeToString(clone)+'</foreignObject></svg>';
 const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await image.decode();
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(rect.width);canvas.height=Math.ceil(rect.height);canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/png');
}
window.addEventListener('message',async event=>{
 if(event.source!==parent||event.data?.channel!==channel||event.data?.type!=='glrich-custom-capture-preview')return;
 try{__glrichSend({type:'glrich-custom-preview-captured',requestId:event.data.requestId,image:await capturePreview()})}
 catch(error){__glrichSend({type:'glrich-custom-preview-captured',requestId:event.data.requestId,error:String(error?.message||error)})}
});
`;
export const previewLogSource = String.raw`
for(const level of ['log','warn','error']){const original=console[level];console[level]=(...args)=>{original.apply(console,args);__glrichSend({type:'glrich-custom-preview-log',message:'['+level+'] '+args.map(value=>{try{return typeof value==='string'?value:JSON.stringify(value)}catch{return String(value)}}).join(' ')})}}
`;
