function exportFile(filename,content,type){
 const url=URL.createObjectURL(new Blob([content],{type}));
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportRows(){
 const quote=x=>'"'+String(x??'').replace(/^[=+@\t\r-]/,"'$&").replaceAll('"','""')+'"';
 const rows=[['Serial','Date','Service','Quantity','Rate','Total','Status','Advance','Remarks','Group'],
  ...filteredRows().map(r=>[r.serial,r.date,r.service,r.qty,r.rate,valueOf(r),r.status,r.advance,r.remarks,state.groups.find(g=>g.id===r.group)?.name])];
 exportFile(nameFor(clientId).replace(/[<>:"/\\|?*]+/g,'-')+'.csv','\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function switchClient(cid){
 if(!state.clients.some(c=>c.id===cid))return;
 if(page!=='Worksheet'||clientId!==cid)rememberView();
 clientId=cid;query='';filter='';drafts=24;selected.clear();lastSelected='';go('Worksheet',false);
}
function deleteRows(){
 const ids=new Set(selected);
 modal('Delete '+ids.size+' work '+(ids.size===1?'row':'rows')+'?','<p>The selected work will be removed from the local worksheet. Existing payment and invoice records are retained.</p>',async()=>{
  await change(d=>{
   for(const r of d.items.filter(r=>ids.has(r.id))){
    const g=d.groups.find(x=>x.id===r.group);
    if(g?.deal!=null)g.modified=true;
   }
   d.items=d.items.filter(r=>!ids.has(r.id));
  },'Rows deleted.');
  selected.clear();paintWorksheet();
 },'Delete rows');
}
function findRecord(s,key){return s.find(r=>r.id===key);}
let desktopStartupEnabled=false;
window.desktopStartupChanged=enabled=>{
 desktopStartupEnabled=enabled===true;
 const control=$('#startup-enabled');
 if(control){control.checked=desktopStartupEnabled;control.disabled=false;}
};
let reactionLibrary, reactionTimer, reactionBusy=false, chosenReaction='', reactionFamily='';
async function showReactionPicker(){
 reactionLibrary=await api('/api/reactions');
 if(!reactionLibrary.stickers.length){
  modal('Cat Reaction Ping','<p>Open the current Windows package to load the animated sticker library and desktop ping preview.</p>');
  return;
 }
 chosenReaction='';reactionFamily='';
 modal('Animated Cat Reaction & Team Ping','<div id="reaction-families" class="reaction-families"></div>'+
  '<p class="reaction-explanation">Choose a sticker to preview a ping on this PC. Teammate delivery needs shared workspace sign-in.</p>'+
  '<div id="reaction-grid" class="reaction-grid"></div>',null,'',true);
 $('.form-actions',dialog).innerHTML=button('Close','close')+
  button('Preview in MeowSheet','preview-cat','tinted','','',true)+button('Test desktop ping','preview-cat-desktop','primary','','',true);
 paintReactions();
}
function paintReactions(){
 const families=Object.entries(reactionLibrary.families);
 $('#reaction-families',dialog).innerHTML=[...families,['','All']].map(([id,label])=>{
  const count=reactionLibrary.stickers.filter(sticker=>!id||sticker.family===id).length;
  return '<button type="button" data-action="reaction-family" data-id="'+esc(id)+'" aria-pressed="'+(reactionFamily===id)+
   '">'+esc(label)+' ('+count+')</button>';
 }).join('');
 const cards=reactionLibrary.stickers.filter(sticker=>!reactionFamily||sticker.family===reactionFamily);
 $('#reaction-grid',dialog).innerHTML=cards.map(sticker=>'<button type="button" class="sticker-card" data-action="choose-reaction" data-id="'+esc(sticker.id)+
  '" aria-pressed="'+(chosenReaction===sticker.id)+'"><img src="/stickers/'+esc(sticker.id)+'.webp" alt="" loading="lazy">'+
  '<strong>'+esc(sticker.title)+'</strong><span>'+esc(sticker.action)+'</span></button>').join('');
}
async function previewCat(desktop){
 if(!chosenReaction)return;
 if(desktop&&!window.chrome?.webview){notify('Desktop pings require the native Windows launcher.');return;}
 await api('/api/reactions/test','POST',{sticker:chosenReaction,desktop});
 dialog.close();await checkReactionPings();
}
async function checkReactionPings(windowInBackground=false){
 if(reactionBusy)return;
 reactionBusy=true;
 try{
  const {ping}=await api('/api/reactions/inbox','POST');
  if(!ping)return;
  const library=reactionLibrary||await api('/api/reactions');
  const sticker=library.stickers.find(item=>item.id===ping.sticker);
  if(!sticker)return;
  if(window.chrome?.webview&&(ping.desktop||windowInBackground||document.visibilityState!=='visible'||!document.hasFocus())){
   window.chrome.webview.postMessage(['reaction',sticker.id,''].join('\n'));
   return;
  }
  const banner=$('#reaction-banner');
  banner.innerHTML='<img src="/stickers/'+esc(sticker.id)+'.webp" alt=""><div><strong>Cat Reaction Ping</strong><p>'+
   esc(sticker.title)+'</p></div>'+button('Dismiss','dismiss-reaction','icon','close');
  banner.classList.add('visible');
  clearTimeout(reactionTimer);
  reactionTimer=setTimeout(()=>banner.classList.remove('visible'),6500);
 }catch{}finally{reactionBusy=false;}
}
window.checkDesktopBackground=windowInBackground=>{checkReminderAlerts();checkReactionPings(windowInBackground);};
function nativeNotification(kind,title,body){
 window.chrome?.webview?.postMessage([kind,title,body].join('\n'));
}
async function checkReminderAlerts(){
 if(!window.chrome?.webview)return;
 try{
  const {alerts}=await api('/api/notifications/reminders','POST');
  if(!alerts.length)return;
  const overdue=alerts.filter(alert=>alert.stage==='overdue');
  const upcoming=alerts.filter(alert=>alert.stage==='soon');
  const title=overdue.length?(overdue.length===1?'Overdue reminder':overdue.length+' overdue reminders'):
   upcoming.length===1?'Reminder due soon':upcoming.length+' reminders due soon';
  const body=[...overdue,...upcoming].slice(0,3).map(alert=>
   (alert.stage==='overdue'?'Overdue: ':'Due in '+alert.minutes+' min: ')+alert.title).join('\n');
  nativeNotification('notice',title,body+(alerts.length>3?'\n+'+(alerts.length-3)+' more':''));
 }catch{}
}
async function notifyDesktopUpdate(version){
 if(!window.chrome?.webview)return;
 try{
  const {notify}=await api('/api/notifications/update','POST',{version});
  if(notify)nativeNotification('update','MeowSheet update available','Version '+version+' is ready to download in Settings.');
 }catch{}
}
window.openDesktopNotification=kind=>go(kind==='notice'?'Notice Board':'Settings');
const actionHandlers={
 retry:()=>load(true),close:()=>dialog.close(),back:goBack,row:()=>addRow(),cell:(_,b)=>editCell(b),
 multiple:()=>clientId?addMultiple():editClient(),smart:smartUpdate,group:()=>groupEditor(false),'add-group':()=>groupEditor(true),
 'row-actions':rowActions,'delete-rows':deleteRows,above:key=>addRow('above',key),below:key=>addRow('below',key),
 'move-up':key=>moveRow(key,-1),'move-down':key=>moveRow(key,1),export:exportRows,
 switch:switchClient,'client-worksheet':switchClient,'new-client':()=>editClient(),
 'current-client':()=>editClient(findRecord(state.clients,clientId)),'edit-client':key=>editClient(findRecord(state.clients,key)),
 fold:key=>{if(folded.has(key))folded.delete(key);else folded.add(key);paintWorksheet();},
 deal:key=>groupDeal(findRecord(state.groups,key)),invoice:key=>invoiceEditor(findRecord(state.groups,key)),
 'rename-group':key=>renameGroup(findRecord(state.groups,key)),'ungroup':key=>ungroup(findRecord(state.groups,key)),
 'group-sent':key=>markGroupSent(findRecord(state.groups,key)),'group-paid':key=>markGroupPaid(findRecord(state.groups,key)),
 'group-paid-date':key=>editGroupPaidDate(findRecord(state.groups,key)),
 'group-add-rows':key=>{
  const g=findRecord(state.groups,key);
  modal('Add rows · '+g.name,'<div class="actions">'+button('Add one row','group-add-one','primary','plus',key)+
   button('Add multiples','group-add-many','tinted','plus',key)+'</div>');
 },
 'group-add-one':key=>addRow('','',findRecord(state.groups,key)),
 'group-add-many':key=>addMultiple(findRecord(state.groups,key)),
 'select-group':key=>{
  const ids=filteredRows().filter(r=>r.group===key).map(r=>r.id);
  const all=ids.every(id=>selected.has(id));
  ids.forEach(id=>all?selected.delete(id):selected.add(id));
  paintWorksheet();
 },
 'invoice-workspace':()=>{go('Worksheet');notify('Select work rows or use Create invoice on a project group.');},
 'invoice-selection':()=>invoiceEditor(),'view-invoice':key=>showInvoice(findRecord(state.invoices,key)),'pay-invoice':key=>payInvoice(findRecord(state.invoices,key)),
 'open-group':key=>{
  const g=findRecord(state.groups,key);
  folded.delete(key);switchClient(g.client);
  const header=$$('[data-sheet-group]',view).find(row=>row.dataset.sheetGroup===key);
  if(!header){notify('This group has no worksheet rows.');return;}
  const grid=$('.grid-scroll',view), head=$('thead',grid);
  grid.scrollTop+=header.getBoundingClientRect().top-grid.getBoundingClientRect().top-head.getBoundingClientRect().height;
  header.focus({preventScroll:true});
 },
 'notice-new':()=>editNotice(),'notice-edit':key=>editNotice(findRecord(state.notices,key)),
 'notice-toggle':key=>change(d=>{
  const n=findRecord(d.notices,key), complete=n.status==='Completed';
  n.status=complete?'Scheduled':'Completed';n.completedDate=complete?null:today();
 },'Reminder updated.'),
 'notice-snooze':key=>change(d=>{
  const n=findRecord(d.notices,key);
  const old=new Date(n.date+'T'+(n.time||'00:00').slice(0,5)+':00+05:30').getTime();
  const local=new Date(Math.max(old||0,Date.now())+345*60000).toISOString();
  n.date=local.slice(0,10);n.time=local.slice(11,16);
 },'Reminder snoozed for 15 minutes.'),
 'notice-delete':key=>modal('Delete reminder?','<p>This will remove the reminder from this local workspace.</p>',()=>change(d=>d.notices=d.notices.filter(n=>n.id!==key),'Reminder deleted.'),'Delete reminder'),
 'equipment-new':()=>editEquipment(),'equipment-edit':key=>editEquipment(findRecord(state.equipment,key)),
 'booking-new':()=>editBooking(),'booking-edit':key=>editBooking(findRecord(state.bookings,key)),
 print:()=>window.print(),connection:connectionDialog,'read-source':fetchSample,
 'check-updates':checkForDesktopUpdate,'install-update':installDesktopUpdate,
 'restart-update':restartDesktopUpdate,
 'sync-now':async()=>{
  if(saving)return;
  await load();
  if(reachable)notify('Local workspace refreshed.');
 },
 'full-window':()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen(),
 'cat-ping':showReactionPicker,
 'reaction-family':key=>{reactionFamily=key;paintReactions();},
 'choose-reaction':(key,control)=>{
  chosenReaction=key;
  $$('.sticker-card',dialog).forEach(card=>card.setAttribute('aria-pressed',String(card===control)));
  $$('[data-action^="preview-cat"]',dialog).forEach(action=>action.disabled=false);
 },
 'preview-cat':()=>previewCat(false),'preview-cat-desktop':()=>previewCat(true),
 'dismiss-reaction':()=>$('#reaction-banner').classList.remove('visible'),
 backup:()=>exportFile('MeowSheet-'+today()+'.json',JSON.stringify(state,null,2),'application/json')
};
document.addEventListener('click',async e=>{
 const nav=e.target.closest('[data-page]');
 if(nav){go(nav.dataset.page);return;}
 const b=e.target.closest('[data-action]');
 if(!b)return;
 try{await actionHandlers[b.dataset.action]?.(b.dataset.id,b);}
 catch(error){notify(error.message);}
});
view.addEventListener('contextmenu',e=>{
 const row=e.target.closest('[data-row]');
 if(!row)return;
 e.preventDefault();
 if(!selected.has(row.dataset.row)){selected=new Set([row.dataset.row]);paintWorksheet();}
 rowActions();
});
view.addEventListener('input',e=>{
 if(e.target.closest('#business-form'))businessDirty=true;
 if(e.target.hasAttribute('data-draft-field'))paintDraftTotal(e.target.closest('[data-draft]'));
 if(e.target.id==='worksheet-search'){
  query=e.target.value;selected.clear();lastSelected='';paintWorksheet();
 }
});
view.addEventListener('keydown',e=>{
 if(!e.target.hasAttribute('data-draft-field'))return;
 const draft=e.target.closest('[data-draft]');
 if(e.key==='Enter'){e.preventDefault();createDraftRow(draft,true);}
 if(e.key==='Escape'){
  $$('[data-draft-field]',draft).forEach(field=>field.value='');
  paintDraftTotal(draft);
  e.target.blur();
 }
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Delete'||e.defaultPrevented||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||
    page!=='Worksheet'||dialog.open||!selected.size)return;
 if(e.target instanceof Element&&e.target.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]:not([contenteditable="false"])'))return;
 e.preventDefault();
 deleteRows();
});
view.addEventListener('focusout',e=>{
 if(!e.target.hasAttribute('data-draft-field'))return;
 const draft=e.target.closest('[data-draft]');
 if(!draft.contains(e.relatedTarget))createDraftRow(draft,false);
});
view.addEventListener('scroll',e=>{
 const grid=e.target;
 if(!grid.classList?.contains('grid-scroll')||!draftsVisible())return;
 if(grid.scrollHeight-grid.scrollTop-grid.clientHeight>180)return;
 $('#worksheet-rows',view)?.insertAdjacentHTML('beforeend',draftRows(drafts,drafts+24));
 drafts+=24;
},true);
view.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='startup-enabled'){
  el.disabled=true;
  window.chrome?.webview?.postMessage('startup\n'+(el.checked?'on':'off')+'\n');
 }
 if(el.id==='select-all'){
  const rows=filteredRows();
  rows.forEach(r=>el.checked?selected.add(r.id):selected.delete(r.id));paintWorksheet();
 }
 if(el.dataset.select)selectWorksheetRow(el.dataset.select,{checked:el.checked,focus:'[data-select]'});
 if(el.id==='status-filter'){filter=el.value;selected.clear();lastSelected='';paintWorksheet();}
 if(el.id==='bulk-status'&&el.value){applyStatus(el.value);el.value='';}
 if(el.id==='revenue-year'){year=el.value;openMonths.clear();render();}
 if(el.id==='revenue-client'){revenueClient=el.value;openMonths.clear();render();}
 if(el.id==='groups-client'){groupsClient=el.value;render();}
 if(el.dataset.groupStatus&&el.value){
  const status=el.value;el.value='';
  Promise.resolve(setGroupStatus(findRecord(state.groups,el.dataset.groupStatus),status)).catch(error=>notify(error.message));
 }
});
function selectWorksheetRow(id,{range=false,add=false,checked,focus}={}){
 const shown=$$('[data-row]',view).map(row=>row.dataset.row);
 const anchor=shown.indexOf(lastSelected), target=shown.indexOf(id);
 if(target<0)return;
 if(range&&anchor>=0){
  if(!add)selected.clear();
  shown.slice(Math.min(anchor,target),Math.max(anchor,target)+1).forEach(key=>selected.add(key));
 }else{
  if(checked!==undefined)checked?selected.add(id):selected.delete(id);
  else if(add)selected.has(id)?selected.delete(id):selected.add(id);
  else{selected.clear();selected.add(id);}
  lastSelected=id;
 }
 paintWorksheet();
 if(focus)$$('[data-row]',view).find(row=>row.dataset.row===id)?.querySelector(focus)?.focus({preventScroll:true});
}
view.addEventListener('click',e=>{
 const row=e.target.closest('[data-row]');
 const add=e.ctrlKey||e.metaKey;
 const number=e.target.closest('.row-number'), checkbox=e.target.closest('[data-select]');
 if(!row||(!number&&!e.shiftKey&&!add)||e.target.closest('.inline-cell'))return;
 e.preventDefault();e.stopPropagation();
 const options={range:e.shiftKey,add,focus:number?'.row-number':checkbox?'[data-select]':null};
 // A modified checkbox has already toggled natively for the click event.
 if(checkbox&&add&&!e.shiftKey)options.checked=checkbox.checked;
 selectWorksheetRow(row.dataset.row,options);
});
view.addEventListener('toggle',e=>{
 if(!e.target.dataset.month||!e.target.isConnected)return;
 if(e.target.open)openMonths.add(e.target.dataset.month);else openMonths.delete(e.target.dataset.month);
},true);
view.addEventListener('wheel',e=>{
 const node=e.target.closest('.tabs');
 if(!node||!e.deltaY||node.scrollWidth<=node.clientWidth)return;
 e.preventDefault();node.scrollLeft+=e.deltaY;
},{passive:false});
view.addEventListener('submit',async e=>{
 if(e.target.id!=='business-form')return;
 e.preventDefault();
 const data=Object.fromEntries(new FormData(e.target));
 data.desktopAlerts=data.desktopAlerts==='on';
 if(num(data.taxRate)>100){notify('Enter a tax rate from 0 to 100.');return;}
 try{await change(d=>d.settings=data,'Business settings saved.');businessDirty=false;}
 catch(error){notify(error.message);}
});
dialog.addEventListener('close',()=>{if(pendingRemote)load(true);});
dialog.addEventListener('cancel',e=>{if(updateBusy)e.preventDefault();});
load(true);
setTimeout(()=>checkForDesktopUpdate(),2600);
setInterval(()=>checkForDesktopUpdate(),30*60000);
setTimeout(checkReminderAlerts,1000);
setInterval(checkReminderAlerts,30000);
setInterval(()=>load(),5500);
setInterval(()=>{if(page==='Notice Board'&&!dialog.open&&state)render(true);},60000);
