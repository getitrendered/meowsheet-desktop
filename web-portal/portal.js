'use strict';
const config=window.portalConfig;
const token=location.hash.slice(1);
const $=id=>document.getElementById(id);
const message=$('message'), rows=$('rows'), drafts=new Map(), photos=new Map();
const imageUploads=new Set();
const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
let project, socket, heartbeat, timer, requestedVersion=0, loading=false, observer, reconnectDelay=1000, receivedSignal=0;

function element(tag,text){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  return node;
}
function control(text,action){
  const node=element('button',text);
  node.type='button';
  node.addEventListener('click',action);
  return node;
}
async function call(action,data={}){
  const response=await fetch(new URL('/rest/v1/rpc/meowsheet_portal_client',config.url),{
    method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},cache:'no-store',
    body:JSON.stringify({p_token:token,p_action:action,p_data:data}),signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new Error('Could not reach the project. Try Refresh.');
  const result=await response.json();
  if(result.error==='unavailable')throw new Error('This project link is no longer available.');
  if(result.error)throw new Error('Could not save this change.');
  return result;
}
function imageData(value){
  return typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
async function getPhoto(row,version,full=false){
  const key=row+':'+version+':'+full;
  if(!photos.has(key)){
    const pending=call('photo',{row,full}).then(result=>imageData(result.photo)?result.photo:null)
      .catch(error=>{photos.delete(key);throw error;});
    photos.set(key,pending);
  }
  return photos.get(key);
}
async function openPhoto(row,version){
  try{
    const photo=await getPhoto(row.id,version,true);
    if(!photo)throw new Error('This reference image is no longer available.');
    const image=$('full-photo');image.alt='Reference image for '+row.service;image.src=photo;
    if(!$('photo-dialog').open)$('photo-dialog').showModal();
  }catch(error){message.textContent=error.message;}
}
function jpeg(bitmap,maxSide,quality){
  const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d',{alpha:false});
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',quality);
}
async function copiedImage(){
  if(!navigator.clipboard?.read)throw new Error('Use Upload if your browser cannot read copied images.');
  let entries;
  try{entries=await navigator.clipboard.read();}
  catch{throw new Error('Allow clipboard access, or choose Upload.');}
  const item=entries.find(entry=>entry.types.some(type=>type.startsWith('image/')));
  if(!item)throw new Error('Copy an image to the clipboard first.');
  return item.getType(item.types.find(type=>type.startsWith('image/')));
}
async function uploadPhoto(row,getImage,controls,feedback){
  if(imageUploads.has(row.id))return;
  imageUploads.add(row.id);
  controls.disabled=true;
  feedback.textContent='Uploading image…';
  try{
    const blob=await getImage();
    if(blob.size>25*1024*1024)throw new Error('Choose an image smaller than 25 MB.');
    let bitmap;
    try{bitmap=await createImageBitmap(blob);}
    catch{throw new Error('Choose a supported image, such as PNG, JPG or WebP.');}
    let photo,thumbnail;
    try{
      photo=jpeg(bitmap,1600,.86);
      if(photo.length>1000000)photo=jpeg(bitmap,1200,.72);
      thumbnail=jpeg(bitmap,300,.72);
      if(thumbnail.length>60000)thumbnail=jpeg(bitmap,220,.64);
    }finally{bitmap.close();}
    if(photo.length>1000000||thumbnail.length>60000)throw new Error('This image is too large. Try a smaller screenshot.');
    await call('paste_photo',{row:row.id,photo,thumbnail});
    await refresh();feedback.textContent='';message.textContent='Reference image saved.';
  }catch(error){feedback.textContent=error.message;}
  finally{
    imageUploads.delete(row.id);
    controls.disabled=false;
    const current=[...rows.querySelectorAll('.image-tools')].find(field=>field.dataset.row===row.id);
    if(current)current.disabled=false;
  }
}
function remarkCell(row,extra){
  const cell=element('td');
  if(row.remarks){
    const studio=element('p',row.remarks);studio.className='studio-note';cell.append(studio);
  }
  const form=element('form');form.className='remark-form';
  const input=element('textarea');input.setAttribute('aria-label','Client remark for '+row.service);
  input.dataset.row=row.id;input.placeholder='Add a remark';input.maxLength=2000;input.rows=1;
  input.value=drafts.get(row.id)??extra.remark??'';
  const saved=element('button','Save remark');saved.type='submit';form.append(input,saved);
  saved.hidden=input.value===(extra.remark??'');
  input.addEventListener('input',()=>{
    if(input.value===(extra.remark??''))drafts.delete(row.id);
    else drafts.set(row.id,input.value);
    saved.hidden=!drafts.has(row.id);
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();saved.disabled=true;
    try{
      await call('remark',{row:row.id,remark:input.value});
      drafts.delete(row.id);await refresh();message.textContent='Remark saved.';
    }catch(error){message.textContent=error.message;}
    finally{saved.disabled=false;}
  });
  cell.append(form);return cell;
}
function mediaCell(row,extra,editor){
  const cell=element('td');cell.className='media';
  if(extra.photo){
    const thumbnail=control('',()=>openPhoto(row,extra.photoVersion));thumbnail.className='thumbnail';
    thumbnail.setAttribute('aria-label','Open reference image for '+row.service);
    thumbnail.dataset.row=row.id;thumbnail.dataset.version=String(extra.photoVersion);
    thumbnail.append(element('img'));thumbnail.firstChild.alt='';
    cell.append(thumbnail);observer.observe(thumbnail);
  }
  if(editor){
    const tools=element('fieldset');tools.className='image-tools';tools.dataset.row=row.id;
    tools.setAttribute('aria-label','Reference image for '+row.service);
    tools.disabled=imageUploads.has(row.id);
    const file=element('input');file.type='file';file.accept='image/*';file.hidden=true;
    const feedback=element('p');feedback.className='image-feedback';feedback.setAttribute('role','status');
    file.addEventListener('change',()=>{
      const image=file.files[0];
      file.value='';
      if(image)uploadPhoto(row,()=>image,tools,feedback);
    });
    const paste=control('+',()=>uploadPhoto(row,copiedImage,tools,feedback));
    paste.className='paste-image';
    paste.title='Paste copied image';
    paste.setAttribute('aria-label','Paste copied image for '+row.service);
    const upload=control('Upload',()=>file.click());
    upload.title='Choose an image from your device';
    upload.setAttribute('aria-label','Upload image for '+row.service);
    tools.append(paste,upload,file);
    cell.append(tools,feedback);
  }else if(!extra.photo){
    const unavailable=element('span','Uploads unavailable');
    unavailable.className='image-unavailable';
    cell.append(unavailable);
  }
  return cell;
}
function render(){
  if(observer)observer.disconnect();
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const thumb=entry.target;observer.unobserve(thumb);
      getPhoto(thumb.dataset.row,thumb.dataset.version).then(photo=>{if(photo&&thumb.isConnected)thumb.firstChild.src=photo;}).catch(()=>{});
    }
  },{rootMargin:'80px'});
  const focused=document.activeElement, focusId=focused?.matches('textarea[data-row]')?focused.dataset.row:null;
  const cursor=focusId?[focused.selectionStart,focused.selectionEnd]:null;
  $('company').textContent=project.company;
  $('client').textContent=project.client;
  $('project').textContent=project.project;
  $('heading').textContent=project.heading||'Designs';
  const active=project.rows.filter(row=>row.status!=='Discarded');
  const quantity=list=>Math.round((list.reduce((total,row)=>total+(Number(row.qty)||0),0)+Number.EPSILON)*100)/100;
  $('progress').textContent=quantity(active.filter(row=>row.status==='Sent'||row.status==='Paid'))+' of '+quantity(active)+' designs done';
  document.title=project.project+' · '+project.company;
  rows.replaceChildren(...project.rows.map((row,index)=>{
    const line=element('tr'), date=new Date(row.date+'T00:00:00Z');
    const extra=project.extras[row.id]||{};
    const status=element('span',row.status);
    status.className='status';status.dataset.status=row.status;
    const statusCell=element('td');statusCell.append(status);
    line.append(element('td',index+1),element('td',Number.isNaN(date.valueOf())?'—':dateFormat.format(date)),
      element('td',row.service),element('td',row.qty),statusCell,remarkCell(row,extra),mediaCell(row,extra,project.editor));
    return line;
  }));
  if(focusId){
    const replacement=[...rows.querySelectorAll('textarea')].find(input=>input.dataset.row===focusId);
    if(replacement){replacement.focus({preventScroll:true});replacement.setSelectionRange(...cursor);}
  }
  $('project-title').hidden=false;$('refresh').hidden=false;
  $('table-frame').hidden=!project.rows.length;
  message.textContent=project.rows.length?'':'No designs have been shared for this project yet.';
  if($('photo-dialog').open)$('photo-dialog').close();
  const current=new Set(project.rows.flatMap(row=>{
    const extra=project.extras[row.id];
    return extra?.photo?[row.id+':'+extra.photoVersion+':false',row.id+':'+extra.photoVersion+':true']:[];
  }));
  for(const key of photos.keys())if(!current.has(key))photos.delete(key);
}
async function refresh(){
  if(loading){requestedVersion=Math.max(requestedVersion,project?.version+1||1);return;}
  loading=true;
  const requested=receivedSignal;
  try{
    const result=await call('read',{version:project?.version});
    if(!result.unchanged){project=result;render();}
  }catch(error){
    message.textContent=error.message;
    if(error.message==='This project link is no longer available.'){
      $('table-frame').hidden=true;$('project-title').hidden=true;$('refresh').hidden=true;
      if($('photo-dialog').open)$('photo-dialog').close();
      rows.replaceChildren();photos.clear();project=null;terminal=true;socket?.close();
    }
  }finally{
    loading=false;
    const extraSignal=receivedSignal>requested||requestedVersion>(project?.version??0);
    requestedVersion=0;
    if(extraSignal&&!terminal)scheduleRefresh();
  }
}
let terminal=false;
function scheduleRefresh(){
  if(timer)return;
  timer=setTimeout(()=>{timer=0;refresh();},450);
}
function subscribe(topic){
  if(terminal)return;
  const endpoint=new URL('/realtime/v1/websocket',config.url);
  endpoint.protocol='wss:';endpoint.searchParams.set('apikey',config.key);endpoint.searchParams.set('vsn','1.0.0');
  const connection=new WebSocket(endpoint);socket=connection;
  const channel='realtime:'+topic;
  const send=(topic,event,payload,ref)=>connection.send(JSON.stringify({topic,event,payload,ref,join_ref:'join'}));
  connection.addEventListener('open',()=>{
    const payload={config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false}};
    if(config.key.startsWith('ey'))payload.access_token=config.key;
    send(channel,'phx_join',payload,'join');
  });
  connection.addEventListener('message',event=>{
    try{
      const frame=JSON.parse(event.data);
      if(frame.event==='phx_reply'&&frame.ref==='join'){
        if(frame.payload.status!=='ok'){connection.close();return;}
        reconnectDelay=1000;
        scheduleRefresh();
        heartbeat=setInterval(()=>send('phoenix','heartbeat',{},String(Date.now())),25000);
      }else if(frame.event==='broadcast'&&frame.payload?.event==='changed'){
        const revision=Number(frame.payload.payload?.version);
        if(Number.isSafeInteger(revision)&&revision>Math.max(receivedSignal,project?.version??0)){
          receivedSignal=revision;scheduleRefresh();
        }
      }else if(frame.topic===channel&&(frame.event==='phx_error'||frame.event==='phx_close'))connection.close();
    }catch{}
  });
  connection.addEventListener('error',()=>connection.close());
  connection.addEventListener('close',()=>{
    clearInterval(heartbeat);
    if(!terminal){
      setTimeout(()=>subscribe(topic),reconnectDelay);reconnectDelay=Math.min(30000,reconnectDelay*2);
    }
  });
}
$('photo-dialog').addEventListener('close',()=>$('full-photo').removeAttribute('src'));
$('refresh').addEventListener('click',refresh);
window.addEventListener('pagehide',()=>{terminal=true;socket?.close();});
window.addEventListener('pageshow',event=>{if(event.persisted&&project){terminal=false;subscribe(project.topic);}});
if(config&&/^[A-Za-z0-9_-]{22}$/.test(token)){
  $('refresh').hidden=false;
  refresh().then(()=>{if(project)subscribe(project.topic);});
}else message.textContent='Open the project link shared by your studio.';
