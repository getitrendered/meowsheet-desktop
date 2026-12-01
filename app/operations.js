function groupPage(){
 const all=state.groups.filter(g=>!groupsClient||g.client===groupsClient);
 return heading('Groups','Open a project worksheet, agree a closing amount, or create its invoice.')+
 panel('Project groups · '+all.length,all.length?table(['Project','Client','Active rows','Worksheet value','Agreed amount','Actions'],all.map(g=>{
  const rows=activeGroupRows(g);
  return [esc(g.name),esc(nameFor(g.client)),rows.length,money(sum(rows,valueOf)),g.deal==null?'—':money(g.deal),
   '<div class="actions">'+button('Open worksheet','open-group','','grid',g.id)+button('Deal','deal','','cash',g.id)+button('Invoice','invoice','','file',g.id)+'</div>'];
 })):empty('No projects match this client.'),'<select id="groups-client" aria-label="Filter project groups by client">'+options([['','All clients'],...state.clients.map(c=>[c.id,c.name])],groupsClient)+'</select>');
}
function dateStatus(n){
 if(n.status==='Completed')return 'Completed';
 const at=new Date(n.date+'T'+(n.time||'00:00').slice(0,5)+':00+05:30').getTime();
 return at<Date.now()?'Overdue':'Scheduled';
}
function noticeBoard(){
 const notes=[...state.notices].sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time));
 return heading('Notice Board','Studio reminders, deadlines and upcoming work.',button('Add reminder','notice-new','primary','plus'))+
 ['Overdue','Scheduled','Completed'].map(title=>{
  const matches=notes.filter(n=>dateStatus(n)===title);
  return '<section class="notice-section"><h2>'+title+' <small class="muted">· '+matches.length+'</small></h2>'+
   (matches.length?'<div class="cards">'+matches.map(n=>'<article class="panel card"><div class="spread">'+chip(title)+'<small class="muted">'+esc(fmtDate(n.date))+' · '+esc(n.time||'00:00')+' IST</small></div><h3>'+esc(n.title)+'</h3><p>'+esc(n.description)+'</p>'+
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
 const rentalPaid=state.bookings.filter(b=>b.status!=='Cancelled' && (b.payment==='Paid'||num(b.advance)>0)).map(b=>({
  date:b.paymentDate||b.date,client:null,sourceClient:b.customer,label:state.equipment.find(e=>e.id===b.equipment)?.name||'Rental booking',
  amount:b.payment==='Paid'?b.amount:b.advance,kind:'rental'
 }));
 const all=[...state.receipts,...rentalPaid];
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
 const years=[...new Set([...all,...state.items].map(r=>String(r.date||'').slice(0,4)).filter(x=>/^\d{4}$/.test(x)))].sort().reverse();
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
  table(['Payment date','Client','Payment or service','Amount'],records.map(r=>[esc(fmtDate(r.date)),esc(nameFor(r.client,r.sourceClient)),esc(r.label)+(r.dateQuality&&r.dateQuality!=='exact'?' <small class="muted">· '+esc(r.dateQuality)+'</small>':''),money(r.amount)]))+'</details>').join('')+'</div>':empty('No payments match these filters.'))+
  panel('Project deals',projectDeals.length?table(['Project','Client','Agreement date','Agreed value'],projectDeals.map(g=>[esc(g.name),esc(nameFor(g.client)),esc(fmtDate(g.dealDate)),money(g.deal)])):empty('No project deals match these filters.'));
}
function rentals(){
 return heading('Rentals','Manage equipment, bookings, payments and gig expenses.',button('Add equipment','equipment-new','','plus')+button('New booking','booking-new','primary','plus'))+
  panel('Bookings',state.bookings.length?table(['Event date','Customer','Equipment','Venue','Booking','Payment','Agreed','Advance','Expenses','Net',''],state.bookings.map(b=>{
   const exp=num(b.fuel)+num(b.transport)+num(b.other);
   return [esc(fmtDate(b.date)),esc(b.customer),esc(state.equipment.find(e=>e.id===b.equipment)?.name||'—'),esc(b.venue),chip(b.status),chip(b.payment),money(b.amount),money(b.advance),money(exp),money(num(b.amount)-exp),button('Edit','booking-edit','','',b.id)];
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
  await change(d=>b?Object.assign(d.bookings.find(x=>x.id===b.id),data):d.bookings.push({id:id(),...data}),'Booking saved.');
 },'Save booking',true);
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
