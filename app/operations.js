function groupPage(){
 const all=state.groups.filter(g=>!groupsClient||g.client===groupsClient)
  .map(group=>{
   const rows=activeGroupRows(group).map(inlineRow);
   return {group,rows,paid:rows.length>0&&rows.every(row=>row.status==='Paid')};
  })
  .sort((a,b)=>Number(a.paid)-Number(b.paid)||
   Number(!!b.group.pinned)-Number(!!a.group.pinned)||Number(a.group.deal!=null)-Number(b.group.deal!=null));
 const filter='<select id="groups-client" aria-label="Filter groups by client">'+
  options([['','All clients'],...state.clients.map(c=>[c.id,c.name])],groupsClient)+'</select>';
 return '<div class="groups-page">'+heading('Groups',all.length+' groups',filter)+
  (all.length?'<div class="group-cards">'+all.map(groupCard).join('')+'</div>':empty('No groups match this client.'))+'</div>';
}
function groupCard({group:g,rows,paid},index){
 const remaining=rows.filter(r=>!accepted(r));
 const total=sum(rows,r=>r.qty), left=sum(remaining,r=>r.qty);
 const hasDeal=g.deal!=null;
 const status=paid?'Paid in full':!rows.length?'No active work':!remaining.length?'Sent':
  rows.some(r=>r.status==='Pending')?'Pending':rows.some(r=>r.status==='Working')?'Working':'Changes';
 const statusClass=paid?'paid-in-full':rows.length?status.toLowerCase():'neutral';
 const progress=total>0?Math.round((total-left)*100/total):0;
 const action=(label,key,kind='',disabled=false,glyph='')=>button(label,key,kind,glyph,g.id,disabled);
 const value=hasDeal?action(money(groupValue(g)),'deal','group-value-link',!rows.length):'<strong>'+money(groupValue(g))+'</strong>';
 const actionsId='group-actions-'+index;
 return '<article class="group-card'+(paid?' paid-card':'')+'"><header class="group-card-top">'+
  '<div class="group-card-identity"><span class="group-type">'+(hasDeal?'Deal group':'Project group')+'</span>'+
  '<h2>'+action(g.name,'open-group','group-title',false,'chevron')+'</h2>'+
  '<div class="group-client">'+esc(nameFor(g.client))+'</div></div>'+
  '<span class="group-status '+statusClass+'">'+(paid?icon('check'):'')+status+'</span></header>'+
  '<div class="group-card-metrics"><div class="group-value"><span>'+(hasDeal?'Agreed amount':'Project total')+'</span>'+value+'</div>'+
  (rows.length?'<div class="group-progress"><div><span>'+left+' left of '+total+'</span><strong>'+progress+'%</strong></div>'+
  '<progress aria-label="Task progress" value="'+progress+'" max="100">'+progress+'%</progress></div>':'')+'</div>'+
  '<footer class="group-card-actions">'+action('Add rows','group-add-rows','primary',false,'plus')+
  '<div class="group-card-controls"><button type="button" class="button group-pin" data-action="pin-group" data-id="'+esc(g.id)+
   '" aria-label="Pin as important" aria-pressed="'+Boolean(g.pinned)+'" title="'+(g.pinned?'Unpin important project':'Pin important project')+'">'+
   icon('pin')+(g.pinned?'Pinned':'Pin')+'</button>'+
  '<button type="button" class="button" popovertarget="'+actionsId+'">Actions'+icon('down')+'</button>'+
  '<div class="group-actions-panel" id="'+actionsId+'" popover="auto" role="group" aria-label="Actions for '+esc(g.name)+'">'+
  action('View in sheet','open-group','',false,'grid')+
  action('Create invoice','invoice','',!rows.length,'file')+action('Launch online','group-portal','',false,'globe')+
  action(hasDeal?'Edit deal':'Group deal','deal','',!rows.length,'cash')+
  (paid?'':action('Mark sent','group-sent','',!remaining.length,'send')+action('Mark paid','group-paid','',!rows.length,'check')+
   '<label class="group-status-action">'+icon('sliders')+groupStatusControl(g,rows.length>0)+'</label>')+
  action('Paid date','group-paid-date','',!rows.some(r=>r.status==='Paid'),'calendar')+
  action('Rename','rename-group','',false,'pencil')+action('Ungroup','ungroup','',false,'unlink')+
  action('Clear portal media','group-clear-media','danger',false,'trash')+
  '</div></div></footer></article>';
}
function portalSlug(value){
 return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36).replace(/-$/,'')||'project';
}
async function groupPortal(group,clear=false){
 if(!state.groups.some(g=>g.id===group))return;
 const request=(action,fields={})=>api('/api/client-portal','POST',{action,group,...fields});
 const current=await request('status');
 if(clear){
  if(!current.active){notify('This group has no live portal.');return;}
  modal('Clear portal media?','<p>Remove all reference images for '+esc(current.project.project)+'. Design details and remarks stay on the portal.</p>',async()=>{
   await request('clear_media');notify('Portal media cleared.');
  },'Clear media');
  return;
 }
 const pathname='/p/'+[current.project.company,current.project.client,current.project.project].map(portalSlug).join('/');
 const link=current.active?current.origin+pathname+'#'+current.token:'';
 modal('Client portal · '+current.project.project,
  '<p class="dialog-note">Clients can view the group and add remarks or reference images. Design statuses update from MeowSheet.</p>'+
  fields(input('Portal address','origin',current.origin||'',{...full,...req,hint:'https://your-project.vercel.app'}),
   input('Design column heading','heading',current.heading||'Designs',{...full,...req}))+
  (current.active?'<div class="content-gap"></div><div class="actions">'+button('Copy client link','copy-portal-link','primary','',link)+
   button('Unpublish','unpublish-portal','danger','',group)+'</div>':''),
  async data=>{
   let origin;
   try{origin=new URL(data.origin.trim()).origin;}catch{throw new Error('Enter the HTTPS address of your site.');}
   await request('publish',{origin,heading:data.heading});
   setTimeout(()=>groupPortal(group).catch(error=>notify(error.message)),0);
 },current.active?'Save and refresh portal':'Publish online');
}
function unpublishPortal(group){
 modal('Unpublish this group?','<p>The client link will stop working.</p>',async()=>{
  await api('/api/client-portal','POST',{action:'unpublish',group});notify('Client portal unpublished.');
 },'Unpublish');
}
function groupStatusControl(g,enabled){
 return '<select class="group-set-status" data-group-status="'+esc(g.id)+'" aria-label="Set status for '+esc(g.name)+'"'+
  (enabled?'':' disabled')+'><option value="">Set status…</option>'+options(statuses)+'</select>';
}

function renameGroup(g){
 modal('Rename group',fields(input('Group name','name',g.name,{...full,...req})),async data=>{
  const name=data.name.trim();
  if(!name)throw new Error('Enter a group name.');
  await change(d=>{
   const current=d.groups.find(x=>x.id===g.id);
   const {historical}=groupPaymentLinks(d,current);
   if(historical)historical.groupRef=g.id;
   current.name=name;
  },'Group renamed.');
 });
}
function ungroup(g){
 modal('Ungroup '+g.name+'?','<p>Remove the group and keep its work rows, invoices and recorded payments.</p>',async()=>{
  await change(d=>{
   const current=d.groups.find(x=>x.id===g.id);
   const members=d.items.filter(r=>r.group===g.id);
   const amounts=members.map(r=>current.deal==null?r.effective:round(effective(r,d)));
   members.forEach((r,index)=>Object.assign(r,{group:null,legacyDeal:null,effective:amounts[index]}));
   d.groups=d.groups.filter(x=>x.id!==g.id);
  },'Group removed. Work rows kept.');
 },'Ungroup');
}
function markGroupSent(g){return setGroupStatus(g,'Sent');}
function setGroupStatus(g,status){
 if(status==='Paid')return markGroupPaid(g);
 const canChange=r=>r.status!=='Paid'&&r.status!==status;
 if(!statuses.includes(status)||!activeGroupRows(g).some(canChange))return;
 return change(d=>activeGroupRows(g,d).filter(canChange).forEach(r=>setStatus(d,r,status)),'Group marked '+status.toLowerCase()+'.');
}
function groupInvoices(d,g,rows){
 const ids=new Set(rows.map(r=>r.id));
 return d.invoices.filter(i=>i.client===g.client&&i.rowIds?.length&&i.rowIds.every(key=>ids.has(key)));
}
function groupPaymentLinks(d,g){
 const rows=activeGroupRows(g,d), ids=new Set(rows.map(r=>r.id));
 const invoices=groupInvoices(d,g,rows);
 const invoiceIds=new Set(invoices.map(i=>i.id));
 const paid=rows.filter(r=>r.historicalPaid&&r.status==='Paid');
 const dates=new Set(paid.map(r=>r.paidDate).filter(Boolean));
 const candidates=d.receipts.filter(r=>r.client===g.client&&dates.has(r.date)&&r.amount>0&&!r.groupRef&&!r.ref&&
  Math.abs(r.amount-sum(paid.filter(row=>row.paidDate===r.date),row=>effective(row,d)-num(row.advance)))<=.05);
 const named=candidates.filter(r=>['deal','project'].includes(r.kind)&&r.label?.trim().toLowerCase()===g.name.trim().toLowerCase());
 const legacyInvoice=named.length?null:candidates.filter(r=>r.kind==='invoice').map(r=>({
  receipt:r, invoices:d.invoices.filter(i=>i.historical&&i.client===g.client&&i.paidDate===r.date&&
   i.rowCount===paid.filter(row=>row.paidDate===r.date).length&&r.label==='Invoice '+i.number&&Math.abs(i.total-r.amount)<=.05)
 })).filter(x=>x.invoices.length===1);
 const historical=named.length===1?named[0]:legacyInvoice?.length===1?legacyInvoice[0].receipt:null;
 if(historical?.kind==='invoice')invoices.push(legacyInvoice[0].invoices[0]);
 const receipts=d.receipts.filter(r=>r.groupRef===g.id||r===historical||
  (r.kind==='group'&&r.ref===g.id)||(r.kind==='item'&&ids.has(r.ref))||(r.kind==='invoice'&&invoiceIds.has(r.ref)));
 for(const receipt of receipts){
  const linked=receiptInvoice(receipt,d.invoices);
  if(linked&&!invoices.includes(linked))invoices.push(linked);
 }
 return {receipts,invoices,historical};
}
function markGroupPaid(g){
 const waiting=activeGroupRows(g).filter(r=>r.status!=='Paid');
 if(!waiting.length){editGroupPaidDate(g);return;}
 modal('Mark group paid · '+g.name,'<div class="dialog-note">Group value '+money(groupValue(g))+
  ' · '+waiting.length+' unpaid rows. Revenue records the remaining payment after advances and earlier payments.</div>'+
  fields(input('Payment date','date',today(),{...dateField,...req})),async data=>{
  await change(d=>{
   const current=d.groups.find(x=>x.id===g.id);
   const rows=activeGroupRows(current,d), ids=new Set(rows.map(r=>r.id));
   const {receipts,invoices,historical}=groupPaymentLinks(d,current);
   const open=invoices.filter(i=>!i.deletedAt&&i.status!=='Paid');
   const openIds=new Set(open.map(i=>i.id));
   const mixed=d.invoices.find(i=>!i.deletedAt&&i.status!=='Paid'&&!openIds.has(i.id)&&i.rowIds?.some(key=>ids.has(key)));
   if(mixed)throw new Error('Invoice '+mixed.number+' includes other work. Record its payment from Invoices first.');
   if(historical)historical.groupRef=g.id;
   const activeInvoices=open.filter(i=>i.rowIds.some(key=>rows.some(r=>r.id===key&&r.status!=='Paid')));
   const covered=new Set(activeInvoices.flatMap(i=>i.rowIds));
   const remaining=rows.filter(r=>r.status!=='Paid'&&!covered.has(r.id));
   const outstanding=groupValue(current,d)-sum(rows,r=>r.advance);
   const unlinkedPaid=rows.filter(r=>r.status==='Paid'&&!receipts.some(p=>
    p.ref===r.id||p.rowIds?.includes(r.id)||(p===historical||p.groupRef===g.id&&!p.ref)&&r.historicalPaid&&r.paidDate===p.date||
    invoices.some(i=>i.status==='Paid'&&i.rowIds?.includes(r.id)&&p.ref===i.id)));
   const paidCredit=sum(receipts,r=>r.amount)-sum(invoices.filter(i=>i.status==='Paid'&&receipts.some(r=>r.ref===i.id)),i=>i.tax)+
    sum(unlinkedPaid,r=>Math.max(0,effective(r,d)-num(r.advance)));
   const invoiceCredit=sum(rows.filter(r=>r.status!=='Paid'&&covered.has(r.id)),r=>effective(r,d)-num(r.advance));
   const balance=remaining.length?round(Math.max(0,outstanding-paidCredit-invoiceCredit)):0;
   for(const i of activeInvoices)settleInvoice(d,i,data.date);
   if(balance>0)recordPayment(d,{date:data.date,client:g.client,label:current.name,amount:balance,ref:id(),kind:'group',
    groupRef:g.id,rowIds:remaining.map(r=>r.id)});
   for(const row of remaining)setStatus(d,row,'Paid',data.date,false);
   current.paidDate=data.date;
  },'Group marked paid.');
 },'Mark paid');
}
function editGroupPaidDate(g){
 const {receipts}=groupPaymentLinks(state,g);
 if(!receipts.length){
  notify('There is no uniquely linked payment for this group in Revenue.');
  return;
 }
 const ordered=[...receipts].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 modal('Paid date · '+g.name,'<div class="dialog-note">The selected payment will move to the new date in Revenue. Its amount stays the same.</div>'+
  fields(...(ordered.length>1?[input('Recorded payment','receipt',ordered[0].id,{list:ordered.map(r=>[r.id,fmtDate(r.date)+' · '+money(r.amount)+' · '+r.label]),full:true})]:[]),
   input('Paid date','date',ordered[0].date,{...dateField,...req})),async data=>{
  await change(d=>{
   const current=d.groups.find(x=>x.id===g.id);
   const links=groupPaymentLinks(d,current);
   const receipt=links.receipts.find(r=>r.id===(data.receipt||ordered[0].id));
   if(!receipt)throw new Error('This payment is no longer available.');
   updateReceiptPaidDate(d,receipt,data.date,current,links.invoices);
   if(receipt===links.historical)receipt.groupRef=g.id;
  },'Paid date updated in Revenue.');
 },'Save paid date');
 $('[name=receipt]',dialog)?.addEventListener('change',e=>{
  $('[name=date]',dialog).value=ordered.find(r=>r.id===e.target.value).date;
 });
}
function receiptInvoice(receipt,invoices){
 const candidates=receipt.kind==='invoice'?invoices.filter(i=>receipt.ref?i.id===receipt.ref:
  i.historical&&i.client===receipt.client&&(i.client||i.sourceClient===receipt.sourceClient)&&i.paidDate===receipt.date&&
  receipt.label==='Invoice '+i.number&&Math.abs(i.total-receipt.amount)<=.05):[];
 return candidates.length===1?candidates[0]:null;
}
function updateReceiptPaidDate(d,receipt,date,group,invoices=d.invoices){
 const prior=receipt.date, invoice=receiptInvoice(receipt,invoices);
 const related=receipt.rowIds||invoice?.rowIds||(receipt.kind==='item'&&receipt.ref?[receipt.ref]:[]);
 const groupRows=group?activeGroupRows(group,d).filter(r=>r.status==='Paid'):[];
 const rows=related.length?d.items.filter(r=>related.includes(r.id)&&r.status==='Paid'):
  groupRows.filter(r=>r.paidDate===prior&&r.historicalPaid);
 for(const row of rows)if(!row.paidDate||row.paidDate===prior)row.paidDate=date;
 if(invoice){invoice.paidDate=date;receipt.ref=invoice.id;}
 if(group)group.paidDate=groupRows.map(r=>r.paidDate).filter(Boolean).sort().at(-1)||date;
 Object.assign(receipt,{date,month:date.slice(0,7)+'-01',dateQuality:'exact'});
}
function rentalRevenuePayment(booking,equipment){
 if(booking.revenuePaymentHidden||booking.status==='Cancelled'||(booking.payment!=='Paid'&&num(booking.advance)<=0))return null;
 return {key:'booking:'+booking.id,date:booking.paymentDate||booking.date,client:null,sourceClient:booking.customer,
  label:equipment.find(e=>e.id===booking.equipment)?.name||'Rental booking',
  amount:booking.payment==='Paid'?booking.paymentAmount??booking.amount:booking.advance,kind:'rental'};
}
function rentalRevenuePayments(){
 return state.bookings.map(b=>rentalRevenuePayment(b,state.equipment)).filter(Boolean);
}
function revenuePaymentAction(key,action){
 const remove=action==='delete', editDate=action==='date';
 const rental=key.startsWith('booking:'), id=key.slice(key.indexOf(':')+1);
 const find=d=>rental?d.bookings.find(b=>b.id===id):d.receipts.find(r=>r.id===id);
 const record=find(state);
 const payment=rental&&record?rentalRevenuePayment(record,state.equipment):record;
 if(!payment)return;
 const summary='<div class="dialog-note">'+esc(nameFor(payment.client,payment.sourceClient))+' · '+esc(payment.label)+
  ' · '+money(payment.amount)+' · '+esc(fmtDate(payment.date))+'</div>';
 modal(remove?'Delete payment?':editDate?'Edit paid date':'Edit payment amount',summary+(remove?'<p>This removes the payment entry from Revenue.</p>':
  fields(editDate?input('Paid date','date',payment.date,{...dateField,...req}):input('Amount received (₹)','amount',num(payment.amount),{...number,...req}))),async data=>{
  const amount=remove||editDate?null:worksheetNumber(data.amount);
  if(!remove&&!editDate&&amount==null)throw new Error('Enter a valid payment amount.');
  await change(d=>{
   const current=find(d);
   if(!current||(rental&&!rentalRevenuePayment(current,d.equipment)))throw new Error('This payment is no longer available.');
   if(remove){
    if(rental)current.revenuePaymentHidden=true;
    else d.receipts.splice(d.receipts.indexOf(current),1);
   }else if(rental){
    if(editDate)current.paymentDate=data.date;
    else if(current.payment==='Paid')current.paymentAmount=round(amount);
    else{
     if(amount>num(current.amount))throw new Error('Advance exceeds the agreed amount.');
     current.advance=round(amount);
    }
   }else{
    const groupId=current.groupRef||(current.kind==='group'?current.ref:current.kind==='item'&&current.ref?d.items.find(r=>r.id===current.ref)?.group:null);
    let group=d.groups.find(g=>g.id===groupId);
    if(!group&&!groupId&&current.client&&['deal','project','invoice'].includes(current.kind)){
     const matches=d.groups.filter(g=>g.client===current.client&&groupPaymentLinks(d,g).historical===current);
     if(matches.length===1){group=matches[0];current.groupRef=group.id;}
    }
    if(editDate)updateReceiptPaidDate(d,current,data.date,group);
    else{
     const invoice=receiptInvoice(current,d.invoices);
     if(invoice)current.ref=invoice.id;
     current.amount=round(amount);
    }
   }
   if(editDate){
    openMonths.add(data.date.slice(0,7));
    if(year)year=data.date.slice(0,4);
   }
  },remove?'Payment deleted from Revenue.':editDate?'Paid date updated.':'Payment amount updated.');
 },remove?'Delete payment':editDate?'Save paid date':'Save amount');
}
function dateStatus(n){
 if(n.status==='Completed')return 'Completed';
 return noticeTime(n)<Date.now()?'Overdue':'Scheduled';
}
const noticeTime=n=>new Date(n.date+'T'+(n.time||'00:00').slice(0,5)+':00+05:30').getTime();
function noticeCountdown(n){
 const gap=noticeTime(n)-Date.now(), minutes=Math.ceil(Math.abs(gap)/60000);
 if(!Number.isFinite(minutes))return '';
 const amount=minutes>1440?Math.floor(minutes/1440)+'d '+Math.floor(minutes%1440/60)+'h':
  minutes>60?Math.floor(minutes/60)+'h '+minutes%60+'m':minutes+'m';
 return gap<0?amount+' overdue':'Due in '+amount;
}
function noticeBoard(){
 const notes=[...state.notices].sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time));
 return heading('Notice Board','Studio reminders, deadlines and upcoming work.',button('Add reminder','notice-new','primary','plus'))+
 ['Overdue','Scheduled','Completed'].map(title=>{
  const matches=notes.filter(n=>dateStatus(n)===title);
  const mark=title==='Overdue'?'clock':title==='Completed'?'check':'pin';
  return '<section class="notice-section notice-'+title.toLowerCase()+'"><h2>'+icon(mark)+title+' <small class="muted">'+matches.length+'</small></h2>'+
   (matches.length?'<div class="cards">'+matches.map(n=>'<article class="panel card notice-ticket'+(title==='Scheduled'&&noticeTime(n)-Date.now()<=3600000?' notice-soon':'')+
    '"><div class="spread"><small class="notice-date">'+esc(fmtDate(n.date))+' · '+esc(n.time||'00:00')+' IST</small>'+
    (title==='Completed'?chip(title):'<span class="notice-countdown">'+icon('clock')+esc(noticeCountdown(n))+'</span>')+'</div><h3>'+esc(n.title)+'</h3>'+
    (n.description?'<p>'+esc(n.description)+'</p>':'')+
    (n.author?'<small class="muted">'+esc(n.author)+'</small>':'')+
    '<div class="actions">'+button(title==='Completed'?'Reopen':'Complete','notice-toggle','tinted','check',n.id)+(title==='Completed'?'':button('Snooze 15 min','notice-snooze','','clock',n.id))+
    button('Edit','notice-edit','','',n.id)+button('Delete','notice-delete','danger','',n.id)+'</div></article>').join('')+'</div>':empty('No '+title.toLowerCase()+' reminders.'))+'</section>';
 }).join('');
}
function editNotice(n){
 modal(n?'Edit reminder':'Add reminder',fields(input('Title','title',n?.title,{...req,...full}),input('Due date','date',n?.date||today(),{...req,...dateField}),
  input('Due time (IST)','time',n?.time||'09:00',{type:'time',...req}),input('Created by','author',n?.author),input('Description','description',n?.description,{...full,type:'textarea'})),async data=>{
  await change(d=>n?Object.assign(d.notices.find(x=>x.id===n.id),data):d.notices.push({id:id(),...data,status:'Scheduled'}),'Reminder saved.');
 });
}
function revenue(){
 const rentalPaid=rentalRevenuePayments();
 const all=[...state.receipts.map(r=>({...r,key:'receipt:'+r.id})),...rentalPaid];
 const monthKey=r=>/^\d{4}-(0[1-9]|1[0-2])/.exec(String(r.month||r.date||''))?.[0]||'Undated';
 const visible=all.filter(r=>(!year||monthKey(r).startsWith(year))&&(!revenueClient||r.client===revenueClient));
 const rows=state.items.filter(r=>(!year||String(r.date).startsWith(year))&&(!revenueClient||r.client===revenueClient));
 const projectDeals=state.groups.filter(g=>g.deal!=null&&(!revenueClient||g.client===revenueClient)&&(!year||String(g.dealDate||activeGroupRows(g)[0]?.date||'').startsWith(year)));
 const months=new Map();
 for(const receipt of [...visible].sort((a,b)=>monthKey(b).localeCompare(monthKey(a))||String(b.date||'').localeCompare(String(a.date||'')))){
  const month=monthKey(receipt);
  if(!months.has(month))months.set(month,[]);
  months.get(month).push(receipt);
 }
 const years=[...new Set([...all.map(monthKey),...state.items.map(r=>r.date)].map(date=>String(date||'').slice(0,4)).filter(x=>/^\d{4}$/.test(x)))].sort().reverse();
 const title=m=>m==='Undated'?m:new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
 const workBalance=r=>Math.max(0,effective(r)-num(r.advance));
 const serviceReceived=sum(visible.filter(r=>r.kind!=='rental'),r=>r.amount);
 const rentalReceived=sum(visible.filter(r=>r.kind==='rental'),r=>r.amount);
 return heading('Revenue','Review recorded payments, open work and negotiated project amounts.',
  '<select id="revenue-year" aria-label="Revenue year">'+options([['','All years'],...years],year)+'</select><select id="revenue-client" aria-label="Revenue client">'+options([['','All clients'],...state.clients.map(c=>[c.id,c.name])],revenueClient)+'</select>')+
  '<div class="metrics">'+metric('Service cash received',money(serviceReceived),'cash','green')+metric('Paid work value',money(sum(rows.filter(r=>r.status==='Paid'),effective)),'check','blue')+
  metric('Open-work advances',money(sum(rows.filter(isOpen),r=>r.advance)),'cash','gold')+metric('Discarded work value',money(sum(rows.filter(r=>r.status==='Discarded'),valueOf)),'close')+
  metric('Sent balance due',money(sum(rows.filter(r=>r.status==='Sent'),workBalance)),'export','gold')+metric('Estimated incoming',money(sum(rows.filter(isOpen),workBalance)),'clock')+
  metric('Rentals cash received',money(rentalReceived),'box','blue')+metric('Combined cash received',money(serviceReceived+rentalReceived),'bars','green')+'</div>'+
  panel('Payments by month',months.size?'<div class="months">'+[...months].map(([month,records])=>'<details data-month="'+esc(month)+'"'+(openMonths.has(month)?' open':'')+'><summary>'+esc(title(month))+
  ' <small>'+records.length+' payments</small><strong>'+money(sum(records,r=>r.amount))+'</strong></summary>'+
  table(['Payment date','Client','Payment or service','Amount','Actions'],records.map(r=>[esc(fmtDate(r.date)),esc(nameFor(r.client,r.sourceClient)),esc(r.label)+(r.dateQuality&&r.dateQuality!=='exact'?' <small class="muted">· '+esc(r.dateQuality)+'</small>':''),money(r.amount),
   '<div class="actions">'+button('Edit paid date','revenue-paid-date','','',r.key)+button('Edit amount','revenue-payment-amount','','',r.key)+button('Delete','revenue-delete-payment','danger','',r.key)+'</div>']))+'</details>').join('')+'</div>':empty('No payments match these filters.'))+
  panel('Project deals',projectDeals.length?table(['Project','Client','Agreement date','Agreed value'],projectDeals.map(g=>[esc(g.name),esc(nameFor(g.client)),esc(fmtDate(g.dealDate)),money(g.deal)])):empty('No project deals match these filters.'));
}
const bookingExpenses=b=>num(b.fuel)+num(b.transport)+num(b.other);
const copiedBookingMessages=new Map();
function bookingDuration(b){
 const duration=num(b.duration);
 if(duration<=0)return '';
 const unit=String(b.unit||'Hour').toLowerCase().replace(/s$/,'');
 const label=unit==='other'?'unit':unit;
 return duration+' '+label+(duration===1?'':'s');
}
function bookingMessage(b,equipment,legacy=false){
 const item=equipment.find(e=>e.id===b.equipment)?.name||'rental equipment';
 const duration=bookingDuration(b);
 return 'Rental gig on '+fmtDate(b.date)+(legacy?' for '+b.customer:'')+' with '+item+
  (b.venue?.trim()?' at '+b.venue.trim():'')+(!legacy&&duration?' for '+duration:'')+'.';
}
async function notifyBooking(id,control){
 const booking=state.bookings.find(b=>b.id===id);
 if(!booking||control.disabled)return;
 const message=bookingMessage(booking,state.equipment);
 control.disabled=true;
 try{
  await navigator.clipboard.writeText(message);
  if(booking.notificationMessage===message){notify('Booking message copied. Paste it into WhatsApp.');return;}
  copiedBookingMessages.set(id,message);
  control.textContent='Notified';
  control.classList.replace('booking-unnotified','booking-notified');
  const mark=workspace=>{
   const current=workspace.bookings.find(b=>b.id===id);
   if(!current||bookingMessage(current,workspace.equipment)!==message)throw new Error('The booking changed. Copy its updated details.');
   current.notificationMessage=message;
  };
  try{
   await change(mark,undefined,{rebase:mark});
   copiedBookingMessages.delete(id);
   notify('Booking message copied. Paste it into WhatsApp.');
  }catch(error){notify('Message copied. '+error.message+' Click Notified to retry saving the status.');}
 }finally{control.disabled=false;}
}
function rentals(){
 const incoming=state.bookings.filter(b=>b.status!=='Cancelled'&&b.payment!=='Paid');
 return heading('Rentals','Manage equipment, bookings, payments and gig expenses.',button('Add equipment','equipment-new','','plus')+button('New booking','booking-new','primary','plus'))+
  '<div class="metrics rental-metrics">'+metric('Equipment items',state.equipment.length,'box')+
   metric('Active bookings',state.bookings.filter(b=>['Pending','Booked'].includes(b.status)).length,'clock','blue')+
   metric('Rental cash received',money(sum(rentalRevenuePayments(),r=>r.amount)),'cash','green')+
   metric('Gig expenses',money(sum(state.bookings,bookingExpenses)),'bars','gold')+
   metric('Expected turnover',money(sum(incoming,b=>b.amount)),'bars','blue')+
   metric('Expected net profit',money(sum(incoming,b=>num(b.amount)-bookingExpenses(b))),'cash','green')+'</div>'+
  panel('Bookings',state.bookings.length?table(['Event date','Customer','Equipment','Venue','Duration','Booking','Payment','Agreed','Advance','Expenses','Net','WhatsApp',''],state.bookings.map(b=>{
   const exp=bookingExpenses(b), message=bookingMessage(b,state.equipment);
   const notified=b.notificationMessage===message||b.notificationMessage===bookingMessage(b,state.equipment,true)||copiedBookingMessages.get(b.id)===message;
   return [esc(fmtDate(b.date)),esc(b.customer),esc(state.equipment.find(e=>e.id===b.equipment)?.name||'—'),esc(b.venue),esc(bookingDuration(b)||'—'),chip(b.status),chip(b.payment),money(b.amount),money(b.advance),money(exp),money(num(b.amount)-exp),
    button(notified?'Notified':'Notify','booking-notify',notified?'booking-notified':'booking-unnotified','',b.id),button('Edit','booking-edit','','',b.id)];
  })):empty('No bookings yet. Add equipment to start taking bookings.'))+
  panel('Equipment catalog',state.equipment.length?table(['Item','Category','Rate','Billing unit',''],state.equipment.map(e=>[esc(e.name),esc(e.category),money(e.rate),esc(e.unit),button('Edit','equipment-edit','','',e.id)])):empty('Your equipment catalog is empty.'));
}
function editEquipment(e){
 modal(e?'Edit equipment':'Add equipment',fields(input('Item name','name',e?.name,{...req,...full}),input('Category','category',e?.category,req),
  input('Rate (₹)','rate',e?.rate??0,{...req,...number}),input('Billing unit','unit',e?.unit||'Hour',{list:['Hour','Day','Event','Other']})),async data=>{
  if(!data.name.trim())throw new Error('Enter an equipment name.');
  await change(d=>e?Object.assign(d.equipment.find(x=>x.id===e.id),data,{rate:num(data.rate)}):d.equipment.push({id:id(),...data,rate:num(data.rate)}),'Equipment saved.');
 });
}
function editBooking(b){
 if(!state.equipment.length){editEquipment();return;}
 const equipment=state.equipment.map(e=>[e.id,e.name+' · '+money(e.rate)+' / '+e.unit.toLowerCase()]);
 modal(b?'Edit booking':'New booking',fields(input('Customer','customer',b?.customer,req),input('Equipment','equipment',b?.equipment||equipment[0][0],{list:equipment}),
  input('Booking date','bookedOn',b?.bookedOn||today(),{...req,...dateField}),input('Gig date','date',b?.date||today(),{...req,...dateField}),
  input('Event type','event',b?.event),input('Gig time','time',b?.time,{type:'time'}),input('Venue / location','venue',b?.venue,{...full}),
  input('Duration','duration',b?.duration??1,{...number,...req,min:.01}),input('Duration unit','unit',b?.unit||'Hour',{list:['Hour','Day','Event','Other']}),
  input('Agreed amount (₹)','amount',b?.amount??state.equipment[0].rate,{...number,...req}),input('Advance received (₹)','advance',b?.advance??0,number),
  input('Booking status','status',b?.status||'Booked',{list:['Pending','Booked','Completed','Cancelled']}),input('Payment status','payment',b?.payment||'Pending',{list:['Pending','Advance','Paid']}),
  input('Payment date','paymentDate',b?.paymentDate||today(),dateField),input('Fuel expense (₹)','fuel',b?.fuel??0,number),
  input('Transport expense (₹)','transport',b?.transport??0,number),input('Other expenses (₹)','other',b?.other??0,number),input('Expense notes','notes',b?.notes,{...full,type:'textarea'})),async data=>{
  for(const key of ['duration','amount','advance','fuel','transport','other'])data[key]=num(data[key]);
  if(data.advance>data.amount)throw new Error('Advance exceeds the agreed amount.');
  if((data.advance>0||data.payment==='Paid')&&!data.paymentDate)throw new Error('Enter the payment date.');
  if(!data.customer.trim())throw new Error('Enter a customer name.');
  await change(d=>{
   if(!b){d.bookings.push({id:id(),...data});return;}
   const current=d.bookings.find(x=>x.id===b.id);
   if(bookingDuration(current)!==bookingDuration(data))delete current.notificationMessage;
   if(current.payment!==data.payment)delete current.paymentAmount;
   if(current.payment!==data.payment||num(current.advance)!==data.advance||data.payment==='Paid'&&num(current.amount)!==data.amount)delete current.revenuePaymentHidden;
   Object.assign(current,data);
  },'Booking saved.');
 },'Save booking',true);
 dialog.classList.add('booking-dialog');
 const inputs=$('form',dialog).elements;
 inputs.equipment.addEventListener('change',()=>{
  const item=state.equipment.find(e=>e.id===inputs.equipment.value);
  inputs.unit.value=item.unit;inputs.amount.value=round(item.rate*num(inputs.duration.value));
 });
}
function clients(){
 return heading('Client Details','Maintain worksheet names, billing contacts and invoice details.',button('New client','new-client','primary','plus'))+
 panel('Clients · '+state.clients.length,table(['Worksheet','Invoice name','Email','Phone','GSTIN',''],state.clients.map(c=>[
  esc(c.name),esc(c.invoiceName||c.name),esc(c.email||'—'),esc(c.phone||'—'),esc(c.gstin||'—'),
  '<div class="actions">'+button('Worksheet','client-worksheet','','grid',c.id)+button('Edit','edit-client','','',c.id)+'</div>'
 ])));
}
function editClient(c){
 modal(c?'Edit client':'New client',fields(input('Worksheet name','name',c?.name,req),input('Name on invoice','invoiceName',c?.invoiceName),
  input('Email','email',c?.email,{type:'email'}),input('Phone','phone',c?.phone),input('GSTIN','gstin',c?.gstin),input('PAN','pan',c?.pan),
  input('Billing address','address',c?.address,{...full,type:'textarea'})),async data=>{
   data.name=data.name.trim();
   if(!data.name)throw new Error('Enter a client name.');
   if(state.clients.some(x=>x.id!==c?.id&&x.name.toLowerCase()===data.name.toLowerCase()))throw new Error('A worksheet already uses that name.');
   data.invoiceName=data.invoiceName.trim()||data.name;
   await change(d=>c?Object.assign(d.clients.find(x=>x.id===c.id),data):d.clients.push({id:id(),...data}),'Client saved.');
 });
}
