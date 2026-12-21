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
 if(page!=='Worksheet'||clientId!==cid||isolation)rememberView();
 clientId=cid;isolation=null;query='';filter='';drafts=24;selected.clear();lastSelected='';go('Worksheet',false);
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
let nativeTabModeAvailable=false;
window.desktopTabModeAvailable=()=>{nativeTabModeAvailable=true;};
window.desktopTabModeChanged=enabled=>{
 tabMode=enabled;
 if(enabled)page='Worksheet';
 $('#tab-mode-button').textContent=enabled?'Exit tab mode':'Tab mode';
 $('#tab-mode-button').setAttribute('aria-pressed',String(enabled));
 render();
};
function requestTabMode(enabled){
 if(!nativeTabModeAvailable){launcherUpdateDialog();return;}
 window.chrome.webview.postMessage('tab-mode\n'+(enabled?'on':'off')+'\n');
}
function launcherUpdateDialog(){
 if(nativeTabModeAvailable){
  modal('Windows launcher up to date','<p>Tab mode is available in this copy of MeowSheet.</p>');
  return;
 }
 modal('Update Windows launcher',
  '<p>MeowSheet will check your workspace, install the Windows launcher, and reopen automatically.</p>'+
  '<p id="launcher-progress" role="status"></p>',
  async()=>{
   const progress=$('#launcher-progress',dialog);
   const close=$$('[data-action="close"]',dialog);
   close.forEach(button=>button.disabled=true);
   updateBusy=true;
   try{
    progress.textContent='Checking your workspace…';
    await confirmWorkspaceForRestart();
    progress.textContent='Installing the launcher…';
    await api('/api/launcher/install','POST');
    progress.textContent='Restarting MeowSheet…';
    updateBusy=false;
    await api('/api/launcher/restart','POST');
    setTimeout(()=>notify('The launcher is ready. If MeowSheet hasn’t reopened, use Update Windows launcher to retry.'),15500);
   }catch(error){progress.textContent='';throw error;}
   finally{updateBusy=false;close.forEach(button=>button.disabled=false);}
  },'Install and restart');
}
window.desktopStartupChanged=enabled=>{
 if(enabled)window.chrome?.webview?.postMessage('startup\noff\n');
};
let reactionLibrary, reactionTimer, reactionBusy=false, chosenReaction='', reactionFamily='';
async function teamDialog(){
 const team=await api('/api/team');
 if(!team.configured){modal('Pair MeowSheet PCs','<p>This running copy has no Supabase configuration. Right-click MeowSheet in the Windows system tray and choose <strong>Quit MeowSheet</strong>, then open <strong>MeowSheet.exe</strong> from the extracted partner folder.</p>');return;}
 const share=team.code?button('Copy code','copy-pair','primary'):button('Generate code','generate-pair','primary');
 const join=team.shared?'':fields(input('Workspace code','pairing','',{...full,hint:'Paste the code your teammate shared'}))+
  '<div class="actions">'+button('Join workspace','use-pair','tinted')+'</div>';
 modal('Pair MeowSheet PCs','<p class="dialog-note">'+(team.shared?'Shared worksheet connected. Share your code privately with your teammate.':
  'Copy your code to share this PC’s worksheet, or paste the code your teammate sent to join theirs.')+'</p>'+
  '<div class="actions">'+share+'</div>'+join+
  '<details class="content-gap"><summary>Workspace setup</summary><div class="actions">'+(team.shared?
   button('Switch to local worksheet','disconnect-shared'):button('Copy Supabase setup line','copy-provision','','','',!team.code))+'</div></details>');
}
async function pairAction(action){
 try{
  if(action==='join'&&(saving||businessDirty||inlineEdits.size))throw new Error('Finish saving your changes before joining.');
  const code=action==='join'?$('[name=pairing]',dialog).value.trim().toLowerCase():undefined;
  await api('/api/team','POST',{action,code});
  if(action==='join'){await load(true);notify('Shared worksheet connected.');}
  await teamDialog();
 }catch(error){$('.error-text',dialog).textContent=error.message;}
}
async function copyWorkspaceCode(){
 const team=await api('/api/team');
 if(!team.code)return;
 if(!team.shared){
  if(saving||businessDirty||inlineEdits.size)throw new Error('Finish saving your changes before sharing.');
  await api('/api/team','POST',{action:'initialize'});
  await load(true);
 }
 await navigator.clipboard.writeText(team.code);
 await teamDialog();
 notify('Workspace code copied.');
}
function changeShared(action){
 if(saving||inlineEdits.size){notify('Finish saving your worksheet edits before switching workspaces.');return;}
 const heading=action==='initialize'?'Share this PC’s worksheet?':action==='connect'?'Open shared worksheet?':'Switch to the local worksheet?';
 const explanation=action==='initialize'?'Upload this PC’s current worksheet as the starting copy for both PCs.':
  action==='connect'?'Open the owner’s shared worksheet. This PC’s local worksheet stays available.':'Return to the original worksheet stored on this PC.';
 modal(heading,'<p>'+explanation+'</p>',async()=>{
  await api('/api/team','POST',{action});
  await load(true);
  notify(action==='disconnect'?'Local worksheet opened.':'Shared worksheet connected.');
 },action==='initialize'?'Share worksheet':action==='connect'?'Connect':'Use local worksheet');
}
async function syncWorkspace(){
 if(saving||syncing)return;
 if(businessDirty){notify('Save business settings before syncing.');return;}
 if(inlineEdits.size){
  if(inlineConflict){
   modal('Review pending edits','<p>A row you edited was removed. Discard the pending edits to load the latest worksheet.</p>'+
    '<div class="actions content-gap">'+button('Discard pending edits','discard-inline-edits','danger')+'</div>');
   return;
  }
  syncing=true;syncBadge();
  try{if(await flushInlineEdits())notify('Worksheet edits saved.');}
  finally{syncing=false;syncBadge();}
  return;
 }
 if(!mode.startsWith('shared'))return teamDialog();
 syncing=true;
 syncBadge();
 try{
  const result=await load(true);
  if(result==='shared')notify('Synced with Supabase.');
  else if(result==='shared-offline'||!reachable)notify('Supabase is unreachable. Showing the last synced copy.');
  else if(result==='local')await teamDialog();
 }finally{syncing=false;syncBadge();}
}
async function showReactionPicker(){
 const [library,team]=await Promise.all([api('/api/reactions'),api('/api/team')]);
 reactionLibrary=library;
 if(!reactionLibrary.stickers.length){
  modal('Cat Reaction Ping','<p>Open the current Windows package to load the animated sticker library and desktop ping preview.</p>');
  return;
 }
 chosenReaction='';reactionFamily='';
 modal('Animated Cat Reaction & Team Ping','<div id="reaction-families" class="reaction-families"></div>'+
  '<p class="reaction-explanation">'+(team.peerOnline?'Teammate online. Choose a sticker to send.':team.code?'Pairing code saved. Keep MeowSheet running on both PCs.':'Pair both PCs to send a sticker.')+'</p>'+
  '<div id="reaction-grid" class="reaction-grid"></div>',null,'',true);
 $('.form-actions',dialog).innerHTML=button('Close','close')+
  button(team.code?'Pairing settings':'Pair a PC','team','tinted')+button('Send ping','send-cat','primary','','',true);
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
async function sendCat(){
 if(!chosenReaction)return;
 const send=$('[data-action="send-cat"]',dialog);
 send.disabled=true;
 try{
  await api('/api/reactions/send','POST',{sticker:chosenReaction});
  dialog.close();notify('Ping sent.');
 }catch(error){$('.error-text',dialog).textContent=error.message;}
 finally{send.disabled=false;}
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
  if(window.chrome?.webview&&(windowInBackground||document.visibilityState!=='visible'||!document.hasFocus())){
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
window.checkDesktopBackground=windowInBackground=>{
 checkReminderAlerts();checkReactionPings(windowInBackground);
};
window.canCloseMeowSheet=()=>!saving&&!inlineEdits.size&&!businessDirty&&!updateBusy&&!document.activeElement?.matches('.inline-cell,[data-draft-field]');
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
 'tab-mode':()=>requestTabMode(!tabMode),
 'launcher-update':launcherUpdateDialog,
 'group-portal':key=>groupPortal(key),
 'group-clear-media':key=>groupPortal(key,true),
 'unpublish-portal':unpublishPortal,
 'copy-portal-link':async link=>{await navigator.clipboard.writeText(link);notify('Client link copied.');},
 retry:()=>load(true),close:()=>dialog.close(),back:goBack,row:()=>addRow(),cell:(_,b)=>editCell(b),
 multiple:()=>clientId?addMultiple():editClient(),smart:smartUpdate,group:()=>groupEditor(false),'add-group':()=>groupEditor(true),
 'create-empty-group':()=>groupEditor(false,true),'isolate-group':isolateGroup,'exit-isolation':exitIsolation,
 'row-actions':rowActions,'delete-rows':deleteRows,above:key=>addRow('above',key),below:key=>addRow('below',key),
 'move-up':key=>moveRow(key,-1),'move-down':key=>moveRow(key,1),export:exportRows,
 switch:switchClient,'client-worksheet':switchClient,'new-client':()=>editClient(),
 'current-client':()=>editClient(findRecord(state.clients,clientId)),'edit-client':key=>editClient(findRecord(state.clients,key)),
 fold:key=>{
  const group=findRecord(state.groups,key);
  if(!group)return;
  folded.set(key,{paid:worksheetGroupPaid(group),closed:!worksheetGroupClosed(group)});
  paintWorksheet();
 },
 deal:key=>groupDeal(findRecord(state.groups,key)),invoice:key=>invoiceEditor(findRecord(state.groups,key)),
 'rename-group':key=>renameGroup(findRecord(state.groups,key)),'ungroup':key=>ungroup(findRecord(state.groups,key)),
 'pin-group':async(key,control)=>{
  const pinned=control.getAttribute('aria-pressed')!=='true';
  await change(d=>{
   const group=findRecord(d.groups,key);
   if(!group)throw new Error('This project group is no longer available.');
   group.pinned=pinned;
  },pinned?'Project pinned.':'Project unpinned.');
  $$('[data-action="pin-group"]',view).find(button=>button.dataset.id===key)?.focus({preventScroll:!pinned});
 },
 'group-sent':key=>markGroupSent(findRecord(state.groups,key)),'group-paid':key=>markGroupPaid(findRecord(state.groups,key)),
 'group-paid-date':key=>editGroupPaidDate(findRecord(state.groups,key)),
 'group-add-rows':key=>{
  const g=findRecord(state.groups,key);
  modal('Add rows · '+g.name,'<div class="actions">'+button('Add one row','group-add-one','primary','plus',key)+
   button('Add multiples','group-add-many','tinted','plus',key)+'</div>');
 },
 'group-add-one':key=>{
  const group=findRecord(state.groups,key);
  if(group)addRow('','',group);else notify('This project group is no longer available.');
 },
 'group-add-many':key=>{
  const group=findRecord(state.groups,key);
  if(group)addMultiple(group);else notify('This project group is no longer available.');
 },
 'select-group':key=>{
  const ids=filteredRows().filter(r=>r.group===key).map(r=>r.id);
  const all=ids.every(id=>selected.has(id));
  ids.forEach(id=>all?selected.delete(id):selected.add(id));
  paintWorksheet();
 },
 'invoice-workspace':()=>{go('Worksheet');notify('Select work rows or use Create invoice on a project group.');},
 'invoice-selection':()=>invoiceEditor(),'view-invoice':key=>showInvoice(findRecord(state.invoices,key)),'pay-invoice':key=>payInvoice(findRecord(state.invoices,key)),
 'edit-invoice':key=>editInvoice(findRecord(state.invoices,key)),
 'delete-invoice':key=>deleteInvoice(findRecord(state.invoices,key)),
 'open-group':key=>{
  const g=findRecord(state.groups,key);
  folded.set(key,{paid:worksheetGroupPaid(g),closed:false});switchClient(g.client);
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
 'booking-notify':notifyBooking,
 'revenue-paid-date':key=>revenuePaymentAction(key,'date'),
 'revenue-payment-amount':key=>revenuePaymentAction(key,'amount'),
 'revenue-delete-payment':key=>revenuePaymentAction(key,'delete'),
 'invoice-breakdown':(key,control)=>downloadInvoice(key,'Breakdown',control),
 'invoice-lump-sum':(key,control)=>downloadInvoice(key,'Lump sum',control),
 connection:connectionDialog,'read-source':fetchSample,
 'check-updates':checkForDesktopUpdate,'install-update':installDesktopUpdate,
 'restart-update':restartDesktopUpdate,
 'sync-now':syncWorkspace,
 'discard-inline-edits':async()=>{
  if(saving)return;
  inlineEdits.clear();inlineSaveFailed=false;inlineConflict=false;dialog.close();
  render(true);await load(true);
 },
 'full-window':()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen(),
 'cat-ping':showReactionPicker,
 team:teamDialog,'generate-pair':()=>pairAction('generate'),'use-pair':()=>pairAction('join'),
 'copy-pair':async()=>{try{await copyWorkspaceCode();}catch(error){$('.error-text',dialog).textContent=error.message;}},
 'copy-provision':async()=>{
  const {provisioningHash}=await api('/api/team');
  if(!/^[a-f0-9]{64}$/.test(provisioningHash||''))return;
  await navigator.clipboard.writeText("insert into meowsheet_desktop_private.workspace (access_hash) values (decode('"+
   provisioningHash+"','hex')) on conflict do nothing;");
  notify('Supabase setup line copied.');
 },
 'start-shared':()=>changeShared('initialize'),'join-shared':()=>changeShared('connect'),'disconnect-shared':()=>changeShared('disconnect'),
 'reaction-family':key=>{reactionFamily=key;paintReactions();},
 'choose-reaction':(key,control)=>{
  chosenReaction=key;
  $$('.sticker-card',dialog).forEach(card=>card.setAttribute('aria-pressed',String(card===control)));
  $('[data-action="send-cat"]',dialog).disabled=false;
 },
 'send-cat':sendCat,
 'dismiss-reaction':()=>$('#reaction-banner').classList.remove('visible'),
 backup:()=>exportFile('MeowSheet-'+today()+'.json',JSON.stringify(state,null,2),'application/json'),
 'view-backups':showBackups,'restore-backup':restoreBackup,
 'add-bank':()=>editBankAccount(), 'edit-bank':editBankAccount, 'activate-bank':setActiveBank
};
document.addEventListener('click',async e=>{
 const nav=e.target.closest('[data-page]');
 if(nav){go(nav.dataset.page);return;}
 const b=e.target.closest('[data-action]');
 if(!b)return;
 b.closest('.group-actions-panel:popover-open')?.hidePopover();
 try{await actionHandlers[b.dataset.action]?.(b.dataset.id,b);}
 catch(error){notify(error.message);}
});
view.addEventListener('beforetoggle',e=>{
 const panel=e.target;
 if(e.newState!=='open'||!panel.classList.contains('group-actions-panel'))return;
 const anchor=panel.previousElementSibling.getBoundingClientRect();
 const {clientWidth:width,clientHeight:height}=document.documentElement;
 const margin=12,gap=6, panelWidth=Math.min(344,width-margin*2);
 const below=height-anchor.bottom-gap-margin, above=anchor.top-gap-margin;
 const openBelow=below>=245||below>=above;
 panel.style.left=Math.max(margin,Math.min(anchor.right-panelWidth,width-panelWidth-margin))+'px';
 panel.style.top=openBelow?anchor.bottom+gap+'px':'auto';
 panel.style.bottom=openBelow?'auto':height-anchor.top+gap+'px';
 panel.style.maxHeight=Math.max(0,openBelow?below:above)+'px';
},true);
window.addEventListener('resize',()=>$('.group-actions-panel:popover-open',view)?.hidePopover());
document.addEventListener('scroll',e=>{
 const panel=$('.group-actions-panel:popover-open',view);
 if(panel&&!panel.contains(e.target))panel.hidePopover();
},true);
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
const modifiedCheckboxes=new WeakSet();
view.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='tab-client'){clientId=el.value;isolation=null;query='';filter='';selected.clear();lastSelected='';render();return;}
 if(el.id==='tab-status-filter'){tabStatusFilter=el.value;render();return;}
 if(el.dataset.tabColumn){
  if(el.checked)tabColumns.add(el.dataset.tabColumn);else tabColumns.delete(el.dataset.tabColumn);
  localStorage.setItem('meowsheet-tab-columns',JSON.stringify([...tabColumns]));
  render();$('#tab-columns').open=true;
  $$('[data-tab-column]',view).find(control=>control.dataset.tabColumn===el.dataset.tabColumn)?.focus();
  return;
 }
 if(el.dataset.tabStatus){saveTabStatus(el);return;}
 if(el.id==='select-all'){
  const rows=$$('[data-row]',view);
  rows.forEach(r=>el.checked?selected.add(r.dataset.row):selected.delete(r.dataset.row));paintSelection();
 }
 if(el.dataset.select&&!modifiedCheckboxes.delete(el))selectWorksheetRow(el.dataset.select,{checked:el.checked,focus:'[data-select]'});
 if(el.id==='status-filter'){filter=el.value;selected.clear();lastSelected='';paintWorksheet();}
 if(el.id==='bulk-status'&&el.value){applyStatus(el.value);el.value='';}
 if(el.id==='revenue-year'){year=el.value;openMonths.clear();render();}
 if(el.id==='revenue-client'){revenueClient=el.value;openMonths.clear();render();}
 if(el.id==='groups-client'){groupsClient=el.value;render();}
 if(el.dataset.groupStatus&&el.value){
  const status=el.value;el.value='';
  el.closest('.group-actions-panel:popover-open')?.hidePopover();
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
 paintSelection();
 if(focus)$$('[data-row]',view).find(row=>row.dataset.row===id)?.querySelector(focus)?.focus({preventScroll:true});
}
let suppressDragClick=false;
document.addEventListener('pointerdown',e=>{
 suppressDragClick=false;
 if(e.button!==0||e.pointerType!=='mouse'||e.shiftKey||dialog.open)return;
 const row=e.target.closest('.worksheet [data-row]');
 if(!row||e.target.closest('.inline-cell'))return;
 rowDrag={row,grid:row.closest('.grid-scroll'),id:e.pointerId,startY:e.clientY,y:e.clientY,
  add:e.ctrlKey||e.metaKey,frame:0};
},true);
function paintDraggedRows(drag){
 if(!drag.row.isConnected)return;
 const bounds=drag.grid.getBoundingClientRect();
 const top=drag.grid.querySelector('thead').getBoundingClientRect().bottom;
 const bottom=bounds.bottom;
 const edge=Math.min(36,(bottom-top)/3);
 const speed=drag.y<top+edge?drag.y-top-edge:Math.max(0,drag.y-bottom+edge);
 const scrollTop=drag.grid.scrollTop;
 drag.grid.scrollTop+=Math.sign(speed)*Math.min(24,Math.ceil(Math.abs(speed)/2));
 const y=Math.max(top,Math.min(drag.y,bottom-1));
 let first=0, last=drag.rows.length-1;
 while(first<last){
  const middle=Math.floor((first+last)/2);
  if(drag.rows[middle].getBoundingClientRect().bottom<=y)first=middle+1;
  else last=middle;
 }
 if(drag.end!==first){
  drag.end=first;
  selected=new Set(drag.base);
  const start=Math.min(drag.anchor,first), end=Math.max(drag.anchor,first);
  for(let i=start;i<=end;i++)selected.add(drag.rows[i].dataset.row);
  paintSelection();
 }
 if(drag.grid.scrollTop!==scrollTop)drag.frame=requestAnimationFrame(()=>paintDraggedRows(drag));
 else drag.frame=0;
}
document.addEventListener('pointermove',e=>{
 const drag=rowDrag;
 if(!drag||e.pointerId!==drag.id||!drag.row.isConnected)return;
 drag.y=e.clientY;
 if(!drag.rows){
  if(Math.abs(drag.y-drag.startY)<5)return;
  drag.rows=$$('[data-row]',drag.grid);
  drag.anchor=drag.rows.indexOf(drag.row);
  drag.base=drag.add?new Set(selected):[];
  lastSelected=drag.row.dataset.row;
  drag.grid.setPointerCapture(e.pointerId);
 }
 if(!drag.frame)drag.frame=requestAnimationFrame(()=>paintDraggedRows(drag));
});
function finishRowDrag(e){
 if(!rowDrag||(e.pointerId!==undefined&&e.pointerId!==rowDrag.id))return;
 const drag=rowDrag;
 rowDrag=null;
 if(!drag.rows)return;
 cancelAnimationFrame(drag.frame);
 if(e.type==='pointerup'){
  drag.y=e.clientY;
  paintDraggedRows(drag);
  cancelAnimationFrame(drag.frame);
  suppressDragClick=true;
 }
}
document.addEventListener('pointerup',finishRowDrag);
document.addEventListener('pointercancel',finishRowDrag);
window.addEventListener('blur',finishRowDrag);
document.addEventListener('click',e=>{
 if(!suppressDragClick||e.detail===0)return;
 suppressDragClick=false;
 e.preventDefault();e.stopImmediatePropagation();
},true);
view.addEventListener('click',e=>{
 const row=e.target.closest('[data-row]');
 const add=e.ctrlKey||e.metaKey;
 const number=e.target.closest('.row-number'), checkbox=e.target.closest('[data-select]');
 if(!row||(!number&&!e.shiftKey&&!add)||e.target.closest('.inline-cell'))return;
 if(checkbox)modifiedCheckboxes.add(checkbox);else e.preventDefault();
 e.stopPropagation();
 const options={range:e.shiftKey,add,focus:number?'.row-number':checkbox?'[data-select]':null};
 // A modified checkbox has already toggled natively for the click event.
 if(checkbox&&add&&!e.shiftKey)options.checked=checkbox.checked;
 selectWorksheetRow(row.dataset.row,options);
 if(checkbox)setTimeout(()=>modifiedCheckboxes.delete(checkbox),0);
});
document.addEventListener('click',e=>{
 if(page!=='Worksheet'||dialog.open||e.shiftKey||e.ctrlKey||e.metaKey||e.target.closest(
  '.row-number,[data-select],#select-all,#bulk-status,[data-action="group"],[data-action="add-group"],[data-action="row-actions"]'))return;
 const row=e.target.closest('[data-row]');
 lastSelected=row?.dataset.row||'';
 if(!selected.size||!$('#select-all',view))return;
 selected.clear();paintSelection();
},true);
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
 try{
  const {invoiceLogoFile,removeInvoiceLogo,...settings}=data;
  const uploaded=invoiceLogoFile?.size?await prepareInvoiceLogo(invoiceLogoFile):null;
  await change(d=>{
   const current=d.settings.invoiceLogo;
   d.settings={...d.settings,...settings,invoiceLogo:uploaded||(removeInvoiceLogo?'':current||'')};
  },'Business settings saved.');
  businessDirty=false;
 }
 catch(error){notify(error.message);}
});
dialog.addEventListener('close',scheduleWorkspaceRefresh);
dialog.addEventListener('cancel',e=>{if(updateBusy)e.preventDefault();});
load(true);
setTimeout(()=>checkForDesktopUpdate(),2600);
setInterval(()=>checkForDesktopUpdate(),30*60000);
setTimeout(checkReminderAlerts,1000);
setInterval(checkReminderAlerts,30000);
const workspaceEvents=new EventSource('/api/workspace/events');
workspaceEvents.addEventListener('revision',event=>{
 receivedRevision=Math.max(receivedRevision,Number(event.data)||0);
 scheduleWorkspaceRefresh();
});
workspaceEvents.addEventListener('reconnect',()=>{reconnectRefresh=true;scheduleWorkspaceRefresh();});
setInterval(()=>{if(page==='Notice Board'&&!dialog.open&&state)render(true);},60000);
