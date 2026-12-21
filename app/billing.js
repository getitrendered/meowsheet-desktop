const businessFields=[
 ['business','Business name'],['address','Business address','textarea'],['email','Email','email'],['phone','Phone'],
 ['pan','PAN'],['gstin','GSTIN'],['taxRate','Default tax rate (%)','number'],['prefix','Invoice prefix'],
 ['invoiceNotes','Additional invoice details','textarea']
];
const bankFields=[['bank','Bank name'],['beneficiary','Account holder'],['account','Account number'],['ifsc','IFSC'],['upi','UPI ID']];
function bankAccounts(settings){
 if(Array.isArray(settings.bankAccounts))return settings.bankAccounts;
 const details=Object.fromEntries(bankFields.map(([key])=>[key,String(settings[key]??'').trim()]));
 return Object.values(details).some(Boolean)?[{id:'legacy',label:details.bank||'Existing account',...details}]:[];
}
function activeBankAccount(settings,accounts=bankAccounts(settings)){
 return accounts.find(account=>account.id===settings.activeBankAccountId)||accounts[0];
}
function bankAccountsPanel(settings){
 const accounts=bankAccounts(settings), active=activeBankAccount(settings,accounts);
 return panel('Bank accounts for client payments','<div class="settings-pad bank-accounts"><p class="muted">The active account is printed on new invoices.</p>'+
  (accounts.length?accounts.map(account=>{
   const isActive=active?.id===account.id;
   return '<article class="bank-account-card'+(isActive?' active':'')+'"><div class="bank-account-header"><div class="bank-account-title"><h3>'+
    esc(account.label)+'</h3>'+(account.bank&&account.bank!==account.label?'<span class="muted">'+esc(account.bank)+'</span>':'')+
    (isActive?'<span class="chip paid">'+icon('check')+' Active on invoices</span>':'')+'</div><div class="actions">'+
    (isActive?'':button('Set active','activate-bank','tinted','',account.id))+button('Edit','edit-bank','','',account.id)+'</div></div>'+
    '<dl>'+bankFields.filter(([key])=>key!=='bank'&&account[key]).map(([key,label])=>
     '<div><dt>'+label+'</dt><dd>'+esc(account[key])+'</dd></div>').join('')+'</dl></article>';
  }).join(''):empty('No bank accounts added yet.'))+'</div>',button('Add account','add-bank','primary','plus'));
}
function editBankAccount(id){
 if(businessDirty){notify('Save business settings before editing bank accounts.');return;}
 const existing=bankAccounts(state.settings).find(account=>account.id===id);
 if(id&&!existing)return;
 modal(existing?'Edit bank account':'Add bank account',
  fields(input('Account nickname','label',existing?.label||'',{...req,full:true}),
   ...bankFields.map(([key,label])=>input(label,key,existing?.[key]||''))),async data=>{
  const values=Object.fromEntries(Object.entries(data).map(([key,value])=>[key,value.trim()]));
  if(!values.label)throw new Error('Enter an account nickname.');
  if(!values.upi&&!(values.beneficiary&&values.account&&values.ifsc))
   throw new Error('Enter a UPI ID or complete the account holder, account number and IFSC.');
  values.ifsc=values.ifsc.toUpperCase();
  await change(d=>{
   const settings=d.settings, accounts=bankAccounts(settings);
   const current=activeBankAccount(settings,accounts);
   const entry={id:existing?.id||crypto.randomUUID(),...values};
   settings.bankAccounts=existing?accounts.map(account=>account.id===existing.id?entry:account):[...accounts,entry];
   settings.activeBankAccountId=current?.id||entry.id;
  },'Bank account saved.');
 },'Save account');
}
async function setActiveBank(id){
 if(businessDirty){notify('Save business settings before switching bank accounts.');return;}
 await change(d=>{
  const accounts=bankAccounts(d.settings);
  if(!accounts.some(account=>account.id===id))throw new Error('This bank account is unavailable.');
  d.settings.bankAccounts=accounts;
  d.settings.activeBankAccountId=id;
 },'Active invoice account updated.');
}
function settings(){
 const details=state.settings;
 return heading('Settings','Set up your invoice identity, payment details and data sources.')+
 panel('Business & invoice settings','<div class="settings-pad"><form id="business-form">'+fields(...businessFields.map(([key,label,type])=>input(label,key,details[key]??(key==='business'?'Get It Rendered':key==='prefix'?'GIR':''),{type,full:type==='textarea'})))+
 '<div class="invoice-logo-settings">'+invoiceBrandPreview(details.invoiceLogo)+
 '<label class="field">Company logo for invoices<input type="file" name="invoiceLogoFile" accept="image/png,image/jpeg,image/webp"></label>'+
 (details.invoiceLogo?'<label><input type="checkbox" name="removeInvoiceLogo"> Remove logo</label>':'')+'</div>'+
 input('Windows notifications for reminders and updates','desktopAlerts',details.desktopAlerts!==false,{type:'checkbox'})+
 '<div class="actions" style="margin-top:14px"><button class="button primary" type="submit">Save settings</button></div></form></div>')+
 bankAccountsPanel(details)+
 panel('Desktop updates','<div class="settings-pad"><div class="actions">'+button('Check for updates','check-updates','tinted','export')+
 button('Update Windows launcher','launcher-update','','export')+
 '<span id="desktop-update-status" class="muted" role="status">Get new releases from the MeowSheet Desktop repository.</span></div></div>')+
 panel('Team workspace','<div class="settings-pad"><p class="content-gap">Pair two PCs to send pings and open the shared worksheet. No sign-in is required.</p><div class="actions">'+button('Pair MeowSheet PCs','team','tinted','people')+
 '</div></div>')+
 panel('Backups','<div class="settings-pad"><p class="content-gap">MeowSheet saves a daily snapshot on this PC when the workspace is available. Restoring also backs up the current state.</p>'+
 '<div class="actions">'+button('View backups','view-backups','tinted','clock')+button('Download current workspace','backup','','export')+'</div></div>')+
 panel('Workbook import notes',state.diagnostics.length?table(['Finding','Client','Details','Amount'],state.diagnostics.map(d=>[esc(d.category),esc(d.client),esc(d.detail),d.amount==null?'—':money(d.amount)])):empty('No source notes.'));
}
function invoiceBrandPreview(logo){
 return typeof logo==='string'&&/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(logo)?
  '<img class="invoice-company-logo" src="'+esc(logo)+'" alt="Company logo">':'';
}
async function prepareInvoiceLogo(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)
  throw new Error('Choose a PNG, JPEG or WebP logo up to 10 MB.');
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
 }finally{bitmap.close();}
}
const backupTitle=b=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(b.created));
async function showBackups(){
 const {backups}=await api('/api/backups');
 modal('Workspace backups',backups.length?table(['Created (IST)','Backup',''],backups.map(b=>[
  esc(backupTitle(b)),b.kind==='before-restore'?'Before restore':'Daily',
  button('Restore','restore-backup','','',b.id,mode==='shared-offline')
 ])):empty('No backups yet for this workspace.'),null,'',true);
}
async function restoreBackup(id){
 const {backups}=await api('/api/backups');
 const backup=backups.find(b=>b.id===id);
 if(!backup)return;
 modal('Restore workspace backup?',
  '<p>Restore the '+esc(backupTitle(backup))+' snapshot? This replaces '+(mode==='shared'?'the shared workspace for both PCs':'this local workspace')+
  ', including worksheet rows, revenue, invoices and settings. MeowSheet will make a backup of the current state first.</p>',async()=>{
   if(saving||inlineEdits.size)throw new Error('Finish saving your worksheet edits before restoring a backup.');
   await api('/api/backups/restore','POST',{id,version:revision,mode});
   businessDirty=false;
   await load(true);
   notify('Workspace restored. The previous state is saved in Backups.');
  },'Restore workspace');
}
let checkingDesktop=false, updateBusy=false, businessDirty=false, promptedVersion='';
async function checkForDesktopUpdate(_, control){
 if(checkingDesktop)return;
 const manual=!!control;
 const status=$('#desktop-update-status');
 checkingDesktop=true;
 if(control)control.disabled=true;
 if(status)status.textContent='Checking GitHub…';
 try {
  const desktop=await api('/api/updates');
  if(desktop.pending){
   if(manual||desktopCanPrompt())showRestartUpdate(desktop.pending);
   else setTimeout(()=>checkForDesktopUpdate(),5000);
   return;
  }
  const update=await api('/api/updates/check','POST');
  if(status)status.textContent=update.available?'Version '+update.version+' is available.':'MeowSheet '+update.current+' is up to date.';
  if(!update.available)return;
  notifyDesktopUpdate(update.version);
  if(!manual&&promptedVersion===update.version)return;
  if(manual||desktopCanPrompt())showAvailableUpdate(update);
  else {
   const retry=setInterval(()=>{
    if(!desktopCanPrompt())return;
    clearInterval(retry);showAvailableUpdate(update);
   },2500);
  }
 }catch(error){if(status)status.textContent=error.message;}
 finally{checkingDesktop=false;if(control)control.disabled=false;}
}
function desktopCanPrompt(){
 return state&&!dialog.open&&!saving&&!businessDirty&&!document.activeElement?.matches('input,textarea,select');
}
function showAvailableUpdate(update){
 promptedVersion=update.version;
 modal('MeowSheet update found','<div class="update-heading"><img class="update-icon" src="/logo.png" alt="">'+
  '<div><h3>MeowSheet '+esc(update.version)+'</h3><p>Current version '+esc(update.current)+'</p></div></div>'+
  '<h3 class="notes-title">Release notes</h3><div class="release-notes">'+esc((update.notes||'No release notes were included.')
   .replace(/^#{1,6}\s+/gm,'').replace(/\*\*/g,''))+'</div>',null);
 const actions=$('.form-actions',dialog);
 actions.innerHTML=button('Cancel','close')+button('Update','install-update','primary','export');
}
function showRestartUpdate(version){
 modal('Update ready · '+version,'<p>The download has been verified. MeowSheet will check your workspace before it restarts.</p>',null);
 $('.form-actions',dialog).innerHTML=button('Later','close')+button('Sync and restart','restart-update','primary','refresh');
}
async function installDesktopUpdate(){
 modal('Downloading update','<div class="update-heading"><span class="update-icon">'+icon('export')+
  '</span><div><h3>Downloading and verifying</h3><p id="update-bytes">Connecting to GitHub…</p></div></div>'+
  '<progress id="update-progress" class="update-progress" aria-label="Download progress" max="100"></progress>',null);
 updateBusy=true;
 $$('[data-action="close"]',dialog).forEach(b=>b.disabled=true);
 const timer=setInterval(async()=>{
  try{
   const {received,total}=await api('/api/updates');
   const bar=$('#update-progress',dialog), bytes=$('#update-bytes',dialog);
   if(!bar||!bytes||!total)return;
   const percent=Math.floor(received/total*100);
   bar.value=percent;bytes.textContent=percent+'% · '+Math.ceil(received/1024)+' of '+Math.ceil(total/1024)+' KB';
  }catch{}
 },250);
 try{
  const result=await api('/api/updates/install','POST');
  showRestartUpdate(result.version);
 }catch(error){
  modal('Update download failed','<p>'+esc(error.message)+'</p>',null);
  $('.form-actions',dialog).insertAdjacentHTML('beforeend',button('Try again','install-update','primary','export'));
 }finally{clearInterval(timer);updateBusy=false;}
}
async function confirmWorkspaceForRestart(){
 if(saving||businessDirty||inlineEdits.size)throw new Error('Finish saving your edits, then open Desktop updates again.');
 await load();
 if(!reachable||mode==='shared-offline')throw new Error('MeowSheet could not confirm your workspace. Reconnect and try again.');
}
async function restartDesktopUpdate(_,control){
 const status=$('.error-text',dialog);
 control.disabled=true;updateBusy=true;
 try{
  await confirmWorkspaceForRestart();
  status.textContent=(mode==='shared'?'Shared workspace':'Local workspace')+' saved. Restarting…';
  await api('/api/updates/restart','POST');
 }catch(error){status.textContent=error.message;control.disabled=false;updateBusy=false;}
}
function invoices(){
 const entries=state.invoices.filter(i=>!i.deletedAt);
 return heading(icon('file')+' Invoices','Browse the historical ledger and print new project invoices.',button('New invoice','invoice-workspace','primary','plus'))+
 panel('Invoice ledger · '+entries.length,entries.length?table(['Invoice','Client','Issued','Rows','Amount due at issue','Status',''],entries.sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(i=>[
  esc(i.number),esc(nameFor(i.client,i.sourceClient)),esc(fmtDate(i.date)),i.rowCount??i.lines?.length??0,money(i.total),chip(i.status),
  '<div class="actions">'+button('View invoice','view-invoice','','file',i.id)+button('Edit','edit-invoice','','',i.id)+(i.status==='Paid'||i.historical?'':button('Record payment','pay-invoice','tinted','cash',i.id))+button('Delete','delete-invoice','danger','',i.id)+'</div>'
 ])):empty('No invoices yet.'));
}
function invoiceEditor(g){
 const group=g||null;
 const selectedIds=new Set(selected);
 const rows=group?activeGroupRows(group):clientRows().filter(r=>selectedIds.has(r.id)&&r.status!=='Discarded');
 const usable=rows.filter(r=>canInvoiceRow(r,state)), waiting=usable.filter(r=>!accepted(r));
 if(!usable.length){notify(rows.length?'These rows are already invoiced or have a recorded payment.':'Select non-discarded work rows to create an invoice.');return;}
 const c=state.clients.find(c=>c.id===(group?.client||clientId));
 const already=rows.length-usable.length;
 const described=waiting.length?'<div class="dialog-note">'+waiting.length+' rows are Pending, Working or Changes.<br>'+waiting.map(r=>esc(r.service)+' ('+esc(r.status)+')').join(' · ')+'</div>':'';
 modal('Create invoice · '+(g?.name||c.name),
  described+(already?'<div class="dialog-note">'+already+' rows already appear on an invoice.</div>':'')+
  fields(input('Document title','documentTitle','Invoice',{...full,...req,hint:'Invoice, Quotation, or your own title'}),
   input('Invoice layout','layout','Breakdown',{list:['Breakdown','Lump sum']}),
   input('Invoice date','date',today(),{...dateField,...req}),input('Lump sum label','label',group?.name||'',{...full,hint:'e.g. Wedding design services'}),
   input('Tax rate (%)','taxRate',state.settings.taxRate||0,number),
   input('Advance already received (₹)','advance',sum(usable.filter(accepted),r=>r.advance),number),
   ...(waiting.length?[input('Mark unfinished rows Sent and include them','include',false,{type:'checkbox',full:true})]:[]))+
   '<div class="dialog-note" id="invoice-summary"></div>',async data=>{
   const billing=usable.filter(r=>accepted(r)||data.include);
   if(!billing.length)throw new Error('Include the unfinished work or mark it Sent before invoicing.');
   const documentTitle=data.documentTitle.trim();
   if(!documentTitle)throw new Error('Enter a document title.');
   if(data.layout==='Lump sum'&&!data.label.trim())throw new Error('Enter the lump sum label.');
   if(num(data.taxRate)>100)throw new Error('Enter a tax rate from 0 to 100.');
   let invoice;
   await change(d=>{
    const chosen=new Set(billing.map(r=>r.id));
    const live=d.items.filter(r=>chosen.has(r.id)&&r.status!=='Discarded'&&canInvoiceRow(r,d));
    if(live.length!==chosen.size)throw new Error('Invoice eligibility changed. Reopen the invoice editor to review the rows.');
    for(const r of live)if(!accepted(r))r.status='Sent';
    const quote=sum(live,valueOf), subtotal=group?.deal!=null&&live.length===rows.length?group.deal:sum(live,r=>effective(r,d));
    const tax=round(subtotal*num(data.taxRate)/100), advance=num(data.advance), total=round(subtotal+tax-advance);
    if(total<0)throw new Error('Advance exceeds the invoice amount.');
    const prefix=String(d.settings.prefix||'GIR').trim()||'GIR', yy=data.date.slice(0,4);
    const base=prefix+'-'+yy+'-';
    const sequence=Math.max(0,...d.invoices.map(i=>i.number?.startsWith(base)?num(i.number.slice(base.length)):0))+1;
    const active=activeBankAccount(d.settings);
    const payment=active?Object.fromEntries(bankFields.map(([key])=>[key,active[key]||''])):{};
    invoice={id:id(),number:base+String(sequence).padStart(4,'0'),client:c.id,date:data.date,status:'Issued',rowCount:live.length,group:group?.id,documentTitle,
     rowIds:live.map(r=>r.id),lines:live.map(r=>({service:r.service,qty:r.qty,rate:num(r.rate),amount:valueOf(r)})),layout:data.layout,label:String(data.label||'').trim(),
     quote,subtotal,adjustment:round(subtotal-quote),taxRate:num(data.taxRate),tax,advance,total,
     business:Object.fromEntries(businessFields.map(([key])=>[key,d.settings[key]??(key==='business'?'Get It Rendered':'')])),payment,customer:{...c}};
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
function invoiceCustomer(invoice,workspace=state){
 return invoice.customer||workspace.clients.find(c=>c.id===invoice.client)||{name:invoice.sourceClient};
}
function invoiceHasPayment(invoice,workspace){
 return invoice.status==='Paid'||workspace.receipts.some(r=>receiptInvoice(r,workspace.invoices)?.id===invoice.id);
}
const invoiceRowIds=invoice=>invoice.rowIds||invoice.recoveredRowIds||[];
function canInvoiceRow(row,workspace){
 const linked=workspace.invoices.filter(i=>invoiceRowIds(i).includes(row.id));
 if(linked.some(i=>!i.deletedAt||invoiceHasPayment(i,workspace)))return false;
 return !row.onInvoice||(row.status!=='Paid'&&linked.length>0);
}
function deleteInvoice(invoice){
 if(!invoice||invoice.deletedAt)return;
 modal('Delete invoice '+invoice.number+'?',
  '<p>This removes the invoice from the ledger. Worksheet rows and any recorded payments are kept. Unpaid work linked only to this invoice can be invoiced again.</p>',
  async()=>{
   await change(d=>{
    const current=d.invoices.find(i=>i.id===invoice.id);
    if(!current||current.deletedAt)throw new Error('This invoice is no longer available.');
    current.deletedAt=new Date().toISOString();
    if(invoiceHasPayment(current,d))return;
    const linked=new Set(invoiceRowIds(current));
    for(const row of d.items){
     if(!linked.has(row.id)||row.status==='Paid')continue;
     if(canInvoiceRow(row,d))row.onInvoice=false;
    }
   },'Invoice deleted.');
  },'Delete invoice');
}
function editInvoice(invoice){
 if(!invoice||invoice.deletedAt)return;
 const customer=invoiceCustomer(invoice);
 const editableAmounts=(i,d)=>!invoiceHasPayment(i,d);
 const amounts=editableAmounts(invoice,state);
 const layout=invoice.layout||'Breakdown';
 const taxRate=invoice.taxRate??0;
 modal('Edit invoice · '+invoice.number,
  fields(input('Document title','documentTitle',invoice.documentTitle||'Invoice',{...full,...req,hint:'Invoice, Quotation, or your own title'}),
   input('Invoice date','date',invoice.date,{...dateField,...req}),
   input('Invoice layout','layout',layout,{list:['Breakdown','Lump sum']}),
   input('Lump sum label','label',invoice.label||'',full),
   input('Bill to name','invoiceName',customer.invoiceName||customer.name,{...full,...req}),
   input('Billing address','address',customer.address,{...full,type:'textarea'}),
   input('Billing email','email',customer.email),input('Billing phone','phone',customer.phone),
   input('Customer PAN','pan',customer.pan),input('Customer GSTIN','gstin',customer.gstin),
   ...(amounts?[input('Tax rate (%)','taxRate',taxRate,{...number,...req}),
    input('Advance received (₹)','advance',invoice.advance??0,{...number,...req})]:[]))+
  (amounts?'':'<p class="dialog-note">Payment is recorded. Edit the received amount or paid date in Revenue.</p>'),async data=>{
   const name=data.invoiceName.trim(), label=(data.label??invoice.label??'').trim();
   const documentTitle=data.documentTitle.trim();
   if(!documentTitle)throw new Error('Enter a document title.');
   if(!name)throw new Error('Enter the bill-to name.');
   if(data.layout==='Lump sum'&&!label)throw new Error('Enter the lump sum label.');
   const rate=Number(data.taxRate), enteredAdvance=Number(data.advance), advance=round(enteredAdvance);
   const changedAmounts=amounts&&(rate!==Number(taxRate)||advance!==num(invoice.advance));
   if(amounts&&(!Number.isFinite(rate)||rate<0||rate>100||!Number.isFinite(enteredAdvance)||enteredAdvance<0))throw new Error('Enter a tax rate from 0 to 100 and a valid advance.');
   let saved;
   await change(d=>{
    const current=d.invoices.find(i=>i.id===invoice.id);
    if(!current||current.deletedAt)throw new Error('This invoice is no longer available.');
    if(changedAmounts){
     if(!editableAmounts(current,d))throw new Error('A payment has been recorded. Open the invoice again to review it.');
     const tax=round(num(current.subtotal)*rate/100);
     const total=round(num(current.subtotal)-num(current.discount)+tax-advance);
     if(total<0)throw new Error('Advance exceeds the invoice amount.');
     Object.assign(current,{taxRate:rate,tax,advance,total});
    }
    const billing={...invoiceCustomer(current,d),invoiceName:name};
    for(const key of ['address','email','phone','pan','gstin'])billing[key]=data[key].trim();
    Object.assign(current,{date:data.date,layout:data.layout,label,customer:billing,documentTitle});
    saved=current;
   },'Invoice updated.');
   setTimeout(()=>showInvoice(saved),0);
  },'Save changes',true);
 const form=$('form',dialog), label=form.elements.label;
 const showLabel=()=>{label.disabled=form.elements.layout.value!=='Lump sum';label.closest('label').hidden=label.disabled;};
 form.elements.layout.addEventListener('change',showLabel);
 showLabel();
}
function invoiceDocument(i,layout){
 const lumpSum=layout==='Lump sum';
 const title=i.label||state.groups.find(g=>g.id===i.group)?.name||'Design services';
 const issuer=i.business||{business:state.settings.business||'Get It Rendered'}, c=invoiceCustomer(i);
 const info=(data,keys)=>keys.filter(([k])=>data[k]).map(([k,label])=>(label?label+' ':'')+data[k]).join('\n');
 const lines=Array.isArray(i.lines)?i.lines:[];
 const billing=lumpSum?table(['Description','Amount'],[[esc(title),money(i.subtotal)]]):lines.length?
  table(['Description','Qty','Unit price','Amount'],lines.map(l=>[esc(l.service),esc(l.qty),money(l.rate),money(l.amount)])):
  table(['Description','Amount'],[['Recorded invoice subtotal',money(i.subtotal)]]);
 const source=i.historical&&!lumpSum&&!lines.length?
  'The export records '+esc(i.rowCount)+' billed '+(Number(i.rowCount)===1?'row':'rows')+'. The individual services could not be matched uniquely.':'';
 const lineTotal=i.quote??(lines.length&&i.historical?sum(lines,l=>l.amount):i.subtotal);
 const adjustment=i.adjustment??(i.historical?round(num(i.subtotal)-num(lineTotal)):0);
 const line=(label,value)=>'<div><span>'+label+'</span><strong>'+money(value)+'</strong></div>';
 const bank=info(i.payment??issuer,[['bank','Bank'],['beneficiary','Account holder'],['account','Account'],['ifsc','IFSC'],['upi','UPI']]);
 return '<article class="invoice-sheet"><div class="invoice-masthead"><div class="invoice-logo">'+
  (invoiceBrandPreview(state.settings.invoiceLogo||issuer.invoiceLogo)||esc(issuer.business||'Get It Rendered'))+'</div><div class="invoice-reference"><h1>'+esc(i.documentTitle||'Invoice')+'</h1><strong>'+esc(i.number)+'</strong>'+chip(i.status)+'</div></div>'+
  '<p class="invoice-dates">Issued '+esc(fmtDate(i.date))+(i.paidDate&&i.paidDate!=='—'?' · Paid '+esc(fmtDate(i.paidDate)):'')+
  '</p><div class="document-meta"><div><strong>From</strong><p>'+esc(info(issuer,[['business',''],['address',''],['email',''],['phone',''],['pan','PAN'],['gstin','GSTIN']]))+'</p></div>'+
  '<div><strong>Bill to</strong><p>'+esc(c.invoiceName||c.name||'')+'\n'+esc(info(c,[['address',''],['email',''],['phone',''],['pan','PAN'],['gstin','GSTIN']]))+'</p></div></div>'+
  billing+(source?'<p class="invoice-source">'+source+'</p>':'')+'<div class="invoice-summary">'+
  (bank?'<div class="invoice-bank"><strong>Payment details</strong><br>'+esc(bank)+'</div>':'<div></div>')+
  '<div class="invoice-totals">'+(lumpSum?'':line('Subtotal',lineTotal))+
  (!lumpSum&&adjustment?line('Project deal adjustment',adjustment):'')+(i.discount?line('Discount',-i.discount):'')+
  (i.tax?line('Tax ('+esc(i.taxRate)+'%)',i.tax):'')+
  (i.advance?line('Advance received',-i.advance):'')+line(i.status==='Paid'?'Invoice amount':'Amount due',i.total)+'</div>'+
  (issuer.invoiceNotes?'<p class="invoice-bank invoice-notes">'+esc(issuer.invoiceNotes)+'</p>':'')+'</div></article>';
}
function showInvoice(i){
 if(!i||i.deletedAt)return;
 modal(i.number,invoiceDocument(i,i.layout),null,'',true);
 $('.form-actions',dialog).insertAdjacentHTML('beforeend',button('Edit invoice','edit-invoice','','',i.id)+
  button('Delete invoice','delete-invoice','danger','',i.id)+button('Download breakdown','invoice-breakdown','tinted','file',i.id)+
  button('Download lump sum','invoice-lump-sum','primary','file',i.id));
}
async function downloadInvoice(id,layout,control){
 const invoice=findRecord(state.invoices,id);
 if(!invoice||invoice.deletedAt)return;
 control.disabled=true;
 try{
  const response=await fetch('/api/invoice-pdf',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({document:invoiceDocument(invoice,layout)})});
  if(!response.ok)throw new Error((await response.json()).error||'Could not create the invoice PDF.');
  const filename=('Get It Rendered - '+invoice.number+' - '+layout).replace(/[<>:"/\\|?*]+/g,'-');
  exportFile(filename+'.pdf',await response.blob(),'application/pdf');
 }finally{control.disabled=false;}
}
function payInvoice(i){
 const {amount,deal}=invoicePaymentBalance(state,i);
 modal('Record payment · '+i.number,
  '<p class="dialog-note">Invoice total '+money(i.total)+(deal==null?'':' · Agreed group amount '+money(deal))+
  '. Confirm the amount actually received for Revenue.</p>'+
  fields(input('Payment date','date',today(),{...dateField,...req}),
   input('Amount received (₹)','amount',amount,{...number,...req,min:0})),async data=>{
  const received=worksheetNumber(data.amount);
  if(received==null)throw new Error('Enter a valid payment amount.');
  await change(d=>settleInvoice(d,d.invoices.find(x=>x.id===i.id),data.date,received),'Invoice payment recorded.');
 },'Record payment');
}
function invoicePaymentBalance(d,invoice){
 const ids=new Set(invoiceRowIds(invoice));
 const linked=d.items.filter(r=>ids.has(r.id));
 const group=d.groups.find(g=>g.id===linked[0]?.group&&g.client===invoice.client);
 const coversGroup=group&&linked.length===ids.size&&linked.every(r=>r.group===group.id)&&
  activeGroupRows(group,d).every(r=>ids.has(r.id));
 const deal=coversGroup&&invoice.subtotal!=null?group.deal:null;
 let total=num(invoice.total);
 if(deal!=null){
  const rate=num(invoice.taxRate)/100, subtotal=num(invoice.subtotal);
  total+=num(deal)-subtotal+round(num(deal)*rate)-round(subtotal*rate);
 }
 const prior=sum(linked,r=>{
  const item=d.receipts.find(p=>p.kind==='item'&&p.ref===r.id);
  if(item)return item.amount;
  return r.status==='Paid'||d.receipts.some(p=>p.kind==='group'&&p.rowIds?.includes(r.id))?
   Math.max(0,effective(r,d)-num(r.advance)):0;
 });
 return {linked,amount:round(Math.max(0,total-prior)),deal};
}
function settleInvoice(d,invoice,date,received){
 if(!invoice||invoice.deletedAt)throw new Error('This invoice is no longer available.');
 if(invoice.status==='Paid')return;
 const {linked,amount}=invoicePaymentBalance(d,invoice);
 recordPayment(d,{date,client:invoice.client,label:'Invoice '+invoice.number,amount:round(received??amount),
  ref:invoice.id,kind:'invoice'});
 invoice.status='Paid';invoice.paidDate=date;
 for(const r of linked)if(r.status!=='Discarded')setStatus(d,r,'Paid',date,false);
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
