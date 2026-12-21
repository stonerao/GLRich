export const driverSource = String.raw`
(()=>{
 const root=document.getElementById('root'),send=window.__glrichSend;
 const style=document.createElement('style');style.textContent=input.style;document.head.appendChild(style);
 let destroyed=false,version=0,errorEpoch=0,ready=false,renderer,observer;const listeners=new Set();
 const report=error=>{errorEpoch++;send({type:'glrich-custom-error',message:String(error?.message||error)})};
 const state={...input.initial,size:{width:root.clientWidth,height:root.clientHeight},width:root.clientWidth,height:root.clientHeight};
 const publish=()=>{version++;listeners.forEach(fn=>fn())};
 const imageRequests=new Map(),imageSources=new Map();let imageSequence=0;
 const resolveImage=value=>{if(destroyed)return Promise.reject(Error('组件已关闭'));const url=typeof value==='string'?value.trim():'';if(!url)return Promise.reject(Error('图片地址不能为空'));if(/^data:image\//i.test(url))return Promise.resolve(url);if(imageSources.has(url))return imageSources.get(url);const requestId=String(++imageSequence),task=new Promise((resolve,reject)=>imageRequests.set(requestId,{resolve,reject}));imageSources.set(url,task);task.then(()=>imageSources.delete(url),()=>imageSources.delete(url));send({type:'glrich-custom-image-request',requestId,url});return task};
 window.__glrichResolveImage=resolveImage;window.__glrichPendingImages=()=>imageRequests.size>0;
 const ctx={el:root,emit:(eventKey,payload)=>send({type:'glrich-custom-event',eventKey,payload}),setValue:value=>{state.value=state.data=state.dataset=value;publish();send({type:'glrich-custom-set-value',value})},getValue:()=>state.value,refreshData:()=>send({type:'glrich-custom-refresh-data'}),getVariable:name=>state.variables?.[name],setVariable:(name,value)=>{state.variables={...state.variables,[name]:value};publish();send({type:'glrich-custom-set-variable',name,value})},resolveImage};
 for(const key of ['data','dataset','option','manifest','value','size','width','height','variables'])Object.defineProperty(ctx,key,{get:()=>state[key]});
 function rendered(){send({type:ready?'glrich-custom-rendered':'glrich-custom-ready'});ready=true}
 if(framework==='react'){
  const {React,createRoot}=window.__GLRICH_CUSTOM_REACT__,h=React.createElement;
  class Boundary extends React.Component{state={failed:false};static getDerivedStateFromError(){return{failed:true}}componentDidCatch(e){report(e)}componentDidUpdate(previous){if(previous.version!==this.props.version&&this.state.failed)this.setState({failed:false})}render(){return this.state.failed?null:this.props.children}}
  let Component;try{Component=window.__glrichFactory(React,ctx,window.echarts,window.__GLRICH_CUSTOM_UI__)}catch(error){report(error);return}
  function Success({version}){React.useEffect(rendered,[version]);return null}
  function App(){const current=React.useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>version),content=h(Boundary,{version:current},h(React.Fragment,null,Component!=null?h(Component,{ctx,data:ctx.data,dataset:ctx.dataset,option:ctx.option,manifest:ctx.manifest,value:ctx.value,width:ctx.width,height:ctx.height,size:ctx.size,version:current}):h('div',{dangerouslySetInnerHTML:{__html:input.template}}),h(Success,{version:current})));return input.useUi?h(window.__GLRICH_CUSTOM_UI__.UIProvider,{portalContainer:root},content):content}
  const app=createRoot(root);app.render(h(App));renderer={update:message=>{Object.assign(state,message);publish()},destroy:()=>app.unmount()};
 }else{
  const before=errorEpoch;renderer=window.__GLRICH_CREATE_CUSTOM_COMPONENT_RUNTIME__({root,input,initial:input.initial,reportError:report});
  window.Vue.nextTick(()=>{if(errorEpoch===before)rendered()});
 }
 function update(message){if(destroyed)return;const before=errorEpoch;renderer.update(message);if(framework==='vue')window.Vue.nextTick(()=>{if(errorEpoch===before)rendered()})}
 const onMessage=event=>{const message=event.data;if(event.source!==parent||!message||message.channel!==channel)return;if(message.type==='glrich-custom-image-result'){const request=imageRequests.get(message.requestId);if(!request)return;imageRequests.delete(message.requestId);if(typeof message.dataUrl==='string'&&/^data:image\//i.test(message.dataUrl))request.resolve(message.dataUrl);else request.reject(Error(String(message.error||'图片加载失败')))}else if(message.type==='glrich-custom-update')update(message);else if(message.type==='glrich-custom-theme'&&input.useUi){root.dataset.moglTheme=message.theme==='light'?'light':'dark';for(const key of ['--mogl-accent','--mogl-accent-ink','--mogl-accent-subtle']){const value=message.accent?.[key];if(typeof value==='string'&&value)root.style.setProperty(key,value);else root.style.removeProperty(key)}}else if(message.type==='glrich-custom-dispose')destroy()};
 const resize=()=>{const width=root.clientWidth,height=root.clientHeight;if(state.width===width&&state.height===height)return;state.width=width;state.height=height;state.size={width,height};if(framework==='react')publish()};
 observer=new ResizeObserver(resize);observer.observe(root);window.addEventListener('message',onMessage);
 const click=e=>ctx.emit(e.type,{clientX:e.clientX,clientY:e.clientY});window.addEventListener('click',click);window.addEventListener('dblclick',click);root.addEventListener('mouseenter',()=>ctx.emit('mouseenter',{}));root.addEventListener('mouseleave',()=>ctx.emit('mouseleave',{}));
 function destroy(){if(destroyed)return;destroyed=true;for(const request of imageRequests.values())request.reject(Error('组件已关闭'));imageRequests.clear();imageSources.clear();observer.disconnect();window.removeEventListener('message',onMessage);window.removeEventListener('click',click);window.removeEventListener('dblclick',click);listeners.clear();renderer.destroy();style.remove()}
 window.addEventListener('pagehide',destroy);window.addEventListener('beforeunload',destroy);
})()
`;
