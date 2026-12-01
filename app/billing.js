const businessFields=[
 ['business','Business name'],['address','Business address','textarea'],['email','Email','email'],['phone','Phone'],
 ['pan','PAN'],['gstin','GSTIN'],['taxRate','Default tax rate (%)','number'],['prefix','Invoice prefix'],
 ['bank','Bank name'],['beneficiary','Account holder'],['account','Account number'],['ifsc','IFSC'],['upi','UPI ID'],
 ['invoiceNotes','Additional invoice details','textarea']
];
function settings(){
 const details=state.settings;
 return heading('Settings','Set up your invoice identity, payment details and data sources.')+
 panel('Business & invoice settings','<div class="settings-pad"><form id="business-form">'+fields(...businessFields.map(([key,label,type])=>input(label,key,details[key]??(key==='business'?'Get It Rendered':key==='prefix'?'GIR':''),{type,full:type==='textarea'})))+
 '<div class="actions" style="margin-top:14px"><button class="button primary" type="submit">Save settings</button></div></form></div>')+
 panel('Desktop updates','<div class="settings-pad"><div class="actions">'+button('Check for updates','check-updates','tinted','export')+
 '<span id="desktop-update-status" class="muted" role="status">Get new releases from the MeowSheet Desktop repository.</span></div></div>')+
 panel('Data sources','<div class="settings-pad"><p class="content-gap">The worksheet uses your imported Excel data. Supabase requests are read-only and displayed separately.</p><div class="actions">'+button('Fetch from Supabase','connection','tinted','export')+
 button('Download local backup','backup','','export')+'</div></div>')+
 panel('Workbook import notes',state.diagnostics.length?table(['Finding','Client','Details','Amount'],state.diagnostics.map(d=>[esc(d.category),esc(d.client),esc(d.detail),d.amount==null?'—':money(d.amount)])):empty('No source notes.'));
}
async function checkForDesktopUpdate(_, control){
 control.disabled=true;
 const status=$('#desktop-update-status');
 status.textContent='Checking GitHub…';
 try {
  const update=await api('/api/updates/check','POST');
  status.textContent=update.available?'Version '+update.version+' is available.':'MeowSheet '+update.current+' is up to date.';
  if(update.available){
   control.textContent='Download and restart';
   control.dataset.action='install-update';
  }
 }catch(error){status.textContent=error.message;}
 finally{control.disabled=false;}
}
async function installDesktopUpdate(_,control){
 const status=$('#desktop-update-status');
 if(saving){status.textContent='Wait for the current edit to finish saving.';return;}
 control.disabled=true;
 status.textContent='Downloading and verifying the update…';
 try{
  const result=await api('/api/updates/install','POST');
  status.textContent='Version '+result.version+' downloaded. MeowSheet is restarting.';
 }catch(error){status.textContent=error.message;control.disabled=false;}
}
function invoices(){
 return heading('Invoices','Browse the historical ledger and print new project invoices.',button('New invoice','invoice-workspace','primary','plus'))+
 panel('Invoice ledger · '+state.invoices.length,state.invoices.length?table(['Invoice','Client','Issued','Rows','Amount due at issue','Status',''],[...state.invoices].sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(i=>[
  esc(i.number),esc(nameFor(i.client,i.sourceClient)),esc(fmtDate(i.date)),i.rowCount??i.lines?.length??0,money(i.total),chip(i.status),
  '<div class="actions">'+button('View','view-invoice','','file',i.id)+(i.status==='Paid'||i.historical?'':button('Record payment','pay-invoice','tinted','cash',i.id))+'</div>'
 ])):empty('No invoices yet.'));
}
function invoiceEditor(g){
 const group=g||null;
 const selectedIds=new Set(selected);
 const rows=group?activeGroupRows(group):clientRows().filter(r=>selectedIds.has(r.id)&&r.status!=='Discarded');
 const usable=rows.filter(r=>!r.onInvoice), waiting=usable.filter(r=>!accepted(r));
 if(!usable.length){notify('No uninvoiced, non-discarded work rows are available.');return;}
 const c=state.clients.find(c=>c.id===(group?.client||clientId));
 const already=rows.length-usable.length;
 const described=waiting.length?'<div class="dialog-note">'+waiting.length+' rows are Pending, Working or Changes.<br>'+waiting.map(r=>esc(r.service)+' ('+esc(r.status)+')').join(' · ')+'</div>':'';
 modal('Create invoice · '+(g?.name||c.name),
  described+(already?'<div class="dialog-note">'+already+' rows already appear on an invoice.</div>':'')+
  fields(input('Invoice layout','layout','Breakdown',{list:['Breakdown','Lump sum']}),
   input('Invoice date','date',today(),{...dateField,...req}),input('Lump sum label','label',group?.name||'',{...full,hint:'e.g. Wedding design services'}),
   input('Tax rate (%)','taxRate',state.settings.taxRate||0,number),
   input('Advance already received (₹)','advance',sum(usable.filter(accepted),r=>r.advance),number),
   ...(waiting.length?[input('Mark unfinished rows Sent and include them','include',false,{type:'checkbox',full:true})]:[]))+
   '<div class="dialog-note" id="invoice-summary"></div>',async data=>{
   const billing=usable.filter(r=>accepted(r)||data.include);
   if(!billing.length)throw new Error('Include the unfinished work or mark it Sent before invoicing.');
   if(data.layout==='Lump sum'&&!data.label.trim())throw new Error('Enter the lump sum label.');
   if(num(data.taxRate)>100)throw new Error('Enter a tax rate from 0 to 100.');
   let invoice;
   await change(d=>{
    const chosen=new Set(billing.map(r=>r.id));
    const live=d.items.filter(r=>chosen.has(r.id));
    for(const r of live)if(!accepted(r))r.status='Sent';
    const quote=sum(live,valueOf), subtotal=group?.deal!=null&&live.length===rows.length?group.deal:sum(live,r=>effective(r,d));
    const tax=round(subtotal*num(data.taxRate)/100), advance=num(data.advance), total=round(subtotal+tax-advance);
    if(total<0)throw new Error('Advance exceeds the invoice amount.');
    const prefix=String(d.settings.prefix||'GIR').trim()||'GIR', yy=data.date.slice(0,4);
    const base=prefix+'-'+yy+'-';
    const sequence=Math.max(0,...d.invoices.map(i=>i.number?.startsWith(base)?num(i.number.slice(base.length)):0))+1;
    invoice={id:id(),number:base+String(sequence).padStart(4,'0'),client:c.id,date:data.date,status:'Issued',rowCount:live.length,group:group?.id,
     rowIds:live.map(r=>r.id),lines:live.map(r=>({service:r.service,qty:r.qty,rate:num(r.rate),amount:valueOf(r)})),layout:data.layout,label:String(data.label||'').trim(),
     quote,subtotal,adjustment:round(subtotal-quote),taxRate:num(data.taxRate),tax,advance,total,
     business:{business:'Get It Rendered',...d.settings},customer:{...c}};
    d.invoices.push(invoice);
    live.forEach(r=>r.onInvoice=true);
   },'Invoice created.');
   setTimeout(()=>showInvoice(invoice),0);
  },'Create invoice',true);
 const form=$('form',dialog), label=form.elements.label, advance=form.elements.advance;
 function summary(){
  const chosen=usable.filter(r=>accepted(r)||form.elements.include?.checked);
  $('#invoice-summary',dialog).textContent=chosen.length+' rows eligible · '+money(sum(chosen,effective))+' before tax and advance';
 }
 form.elements.layout.addEventListener('change',()=>{label.disabled=form.elements.layout.value!=='Lump sum';label.closest('label').hidden=label.disabled;});
 form.elements.layout.dispatchEvent(new Event('change'));
 form.elements.include?.addEventListener('change',()=>{advance.value=sum(usable.filter(r=>accepted(r)||form.elements.include.checked),r=>r.advance);summary();});
 summary();
}
function showInvoice(i){
 const issuer=i.business||{business:'Get It Rendered'}, c=i.customer||state.clients.find(x=>x.id===i.client)||{name:i.sourceClient};
 const info=(data,keys)=>keys.filter(([k])=>data[k]).map(([k,label])=>(label?label+' ':'')+data[k]).join('\n');
 const billing=i.historical?'<div class="dialog-note">Imported invoice ledger entry. The workbook contains totals and status for this invoice.</div>':
  i.layout==='Lump sum'?table(['Description','Amount'],[[esc(i.label),money(i.subtotal)]]):
  table(['Description','Quantity','Rate','Amount'],i.lines.map(l=>[esc(l.service),esc(l.qty),money(l.rate),money(l.amount)]));
 const line=(label,value)=>'<div><span>'+label+'</span><strong>'+money(value)+'</strong></div>';
 const bank=info(issuer,[['bank','Bank'],['beneficiary','Account holder'],['account','Account'],['ifsc','IFSC'],['upi','UPI']]);
 modal(i.number,'<article class="invoice-sheet"><div class="spread"><div class="invoice-logo">'+esc(issuer.business||'Get It Rendered')+'</div>'+chip(i.status)+'</div>'+
  '<h1>Invoice</h1><p>'+esc(i.number)+' · '+esc(fmtDate(i.date))+'</p><div class="document-meta"><div><strong>From</strong><p>'+esc(info(issuer,[['business',''],['address',''],['email',''],['phone',''],['pan','PAN'],['gstin','GSTIN']]))+'</p></div>'+
  '<div><strong>Bill to</strong><p>'+esc(c.invoiceName||c.name||'')+'\n'+esc(info(c,[['address',''],['email',''],['phone',''],['pan','PAN'],['gstin','GSTIN']]))+'</p></div></div>'+
  billing+'<div class="invoice-totals">'+(i.layout==='Lump sum'?'':line('Subtotal',i.quote??i.subtotal))+
  (i.layout==='Lump sum'?'':i.adjustment?line('Project deal adjustment',i.adjustment):i.discount?line('Discount',-i.discount):'')+(i.tax?line('Tax ('+esc(i.taxRate)+'%)',i.tax):'')+
  (i.advance?line('Advance received',-i.advance):'')+line(i.status==='Paid'?'Invoice amount':'Amount due',i.total)+'</div>'+
  (bank?'<div class="invoice-bank"><strong>Payment details</strong><br>'+esc(bank)+'</div>':'')+
  (issuer.invoiceNotes?'<p class="invoice-bank">'+esc(issuer.invoiceNotes)+'</p>':'')+'</article>',null,'',true);
 $('.form-actions',dialog).insertAdjacentHTML('beforeend',button('Print / Save PDF','print','primary','file'));
}
function payInvoice(i){
 modal('Record payment · '+i.number,fields(input('Payment date','date',today(),{...dateField,...req})),async data=>{
  await change(d=>{
   const invoice=d.invoices.find(x=>x.id===i.id);
   if(invoice.status==='Paid')return;
   const linked=d.items.filter(r=>invoice.rowIds.includes(r.id));
   const prior=sum(d.receipts.filter(r=>r.kind==='item'&&linked.some(x=>x.id===r.ref)),r=>r.amount);
   recordPayment(d,{date:data.date,client:i.client,label:'Invoice '+i.number,amount:Math.max(0,i.total-prior),ref:i.id,kind:'invoice'});
   invoice.status='Paid';invoice.paidDate=data.date;
   for(const r of linked)if(r.status!=='Discarded')setStatus(d,r,'Paid',data.date,false);
  },'Invoice payment recorded.');
 },'Record payment');
}
async function connectionDialog(){
 const source=await api('/api/supabase');
 if(!source.url){
  modal('Supabase · read-only','<p>This installation has no Supabase connection configured.</p>');
  return;
 }
 modal('Supabase · read-only', '<div class="dialog-note">'+esc(source.url)+
  '<br>The publishable key can identify the project. Use an existing Supabase access token if your workspace requires sign-in.</div>'+
  fields(input('Table','table',source.tables[0],{list:source.tables}),input('Existing user access token (optional)','token','',{type:'password',full:true}))+
  '<div class="content-gap"></div><div class="preview" id="source-preview">'+empty('Select a table and fetch a sample.')+'</div>',null,'',true);
 $('.form-actions',dialog).insertAdjacentHTML('beforeend',button('Fetch sample','read-source','primary','export'));
}
async function fetchSample(){
 const box=$('#source-preview',dialog), elements=$('form',dialog).elements, trigger=$('[data-action=read-source]',dialog);
 trigger.disabled=true;box.innerHTML=empty('Fetching read-only sample…');
 try{
  const {rows,count}=await api('/api/supabase/read','POST',{table:elements.table.value,token:elements.token.value.trim()});
  const keys=Object.keys(rows[0]||{});
  box.innerHTML=rows.length?'<p class="dialog-note">Showing '+rows.length+' sample rows'+(count==null?'':' of '+count)+'.</p>'+
   table(keys,rows.map(r=>keys.map(k=>esc(typeof r[k]==='object'&&r[k]!=null?JSON.stringify(r[k]):r[k])))):
   empty('0 rows visible to this session. Workspace data may require an existing signed-in access token.');
 }catch(error){box.innerHTML=empty(error.message);}
 finally{trigger.disabled=false;}
}
