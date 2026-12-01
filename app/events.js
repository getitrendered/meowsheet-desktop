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
 clientId=cid;query='';filter='';selected.clear();lastSelected='';go('Worksheet');
}
function deleteRows(){
 const ids=new Set(selected);
 modal('Delete '+ids.size+' work rows?','<p>These rows will be removed from the local worksheet. Existing payment and invoice records are retained.</p>',async()=>{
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
const actionHandlers={
 retry:()=>load(true),close:()=>dialog.close(),row:()=>addRow(),cell:(_,b)=>editCell(b),
 multiple:()=>clientId?addMultiple():editClient(),smart:smartUpdate,group:()=>groupEditor(false),'add-group':()=>groupEditor(true),
 'row-actions':rowActions,'delete-rows':deleteRows,above:key=>addRow('above',key),below:key=>addRow('below',key),
 'move-up':key=>moveRow(key,-1),'move-down':key=>moveRow(key,1),export:exportRows,
 switch:switchClient,'client-worksheet':switchClient,'new-client':()=>editClient(),
 'current-client':()=>editClient(findRecord(state.clients,clientId)),'edit-client':key=>editClient(findRecord(state.clients,key)),
 fold:key=>{if(folded.has(key))folded.delete(key);else folded.add(key);paintWorksheet();},
 deal:key=>groupDeal(findRecord(state.groups,key)),invoice:key=>invoiceEditor(findRecord(state.groups,key)),
 'invoice-workspace':()=>{go('Worksheet');notify('Select work rows or use Create invoice on a project group.');},
 'invoice-selection':()=>invoiceEditor(),'view-invoice':key=>showInvoice(findRecord(state.invoices,key)),'pay-invoice':key=>payInvoice(findRecord(state.invoices,key)),
 'open-group':key=>{
  const g=findRecord(state.groups,key);switchClient(g.client);folded.delete(key);
  query=g.name;$('#worksheet-search').value=query;paintWorksheet();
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
 if(e.target.id==='worksheet-search'){
  query=e.target.value;selected.clear();lastSelected='';paintWorksheet();
 }
});
view.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='select-all'){
  const rows=filteredRows();
  rows.forEach(r=>el.checked?selected.add(r.id):selected.delete(r.id));paintWorksheet();
 }
 if(el.dataset.select){
  if(el.checked)selected.add(el.dataset.select);else selected.delete(el.dataset.select);
  lastSelected=el.dataset.select;paintWorksheet();
 }
 if(el.id==='status-filter'){filter=el.value;selected.clear();lastSelected='';paintWorksheet();}
 if(el.id==='bulk-status'&&el.value){applyStatus(el.value);el.value='';}
 if(el.id==='revenue-year'){year=el.value;openMonths.clear();render();}
 if(el.id==='revenue-client'){revenueClient=el.value;openMonths.clear();render();}
 if(el.id==='groups-client'){groupsClient=el.value;render();}
});
view.addEventListener('click',e=>{
 const el=e.target.closest('[data-select]');
 if(!el||!e.shiftKey||!lastSelected)return;
 e.preventDefault();
 const ids=$$('[data-row]',view).map(r=>r.dataset.row);
 const a=ids.indexOf(lastSelected), b=ids.indexOf(el.dataset.select);
 if(a<0||b<0)return;
 ids.slice(Math.min(a,b),Math.max(a,b)+1).forEach(key=>selected.add(key));
 lastSelected=el.dataset.select;setTimeout(paintWorksheet,0);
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
 if(num(data.taxRate)>100){notify('Enter a tax rate from 0 to 100.');return;}
 try{await change(d=>d.settings=data,'Business settings saved.');}
 catch(error){notify(error.message);}
});
dialog.addEventListener('close',()=>{if(pendingRemote)load(true);});
load(true);
setInterval(()=>load(),5500);
setInterval(()=>{if(page==='Notice Board'&&!dialog.open&&state)render(true);},60000);
