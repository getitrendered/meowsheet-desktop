'use strict';

const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>Array.from(root.querySelectorAll(s));
const view=$('#view'), dialog=$('#dialog');
const statuses=['Pending','Working','Changes','Sent','Paid','Discarded'];
const paths={
 cat:'M4 11V4l5 4h6l5-4v7a8 8 0 0 1-16 0ZM9 13h.01M15 13h.01M10 16h4',
 grid:'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18',
 pin:'m16 3 5 5-4 1-3 5-5 1-4-4 1-5 5-3 5 0zM9 15l-6 6',
 notice:'M9 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-4M9 4h6v5H9zM7 13h10M7 17h7',
 layers:'m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
 bars:'M3 3v17h18M8 15v-3m5 3V8m5 7V5',
 box:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10',
 file:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20m-10-10c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10Z',
 send:'m22 2-7 20-4-9-9-4 20-7Zm0 0L11 13',
 sliders:'M4 6h5m4 0h7M4 12h9m4 0h3M4 18h2m4 0h10M9 4v4m8 2v4M6 16v4',
 calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5h2m3 0h2',
 pencil:'m4 16 12-12 4 4L8 20l-5 1 1-5Zm10-10 4 4',
 unlink:'m10 14 4-4m-6 6-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 3-.7m7-1.3 2-2a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-3 .7M4 4l16 16',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6',
 people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm11 10v-2a4 4 0 0 0-3-4m-1-11a4 4 0 0 1 0 7',
 settings:'M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M6 18l2-2m8-8 2-2M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
 plus:'M12 5v14M5 12h14', spark:'m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
 search:'M20 20l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z', chevron:'m9 5 7 7-7 7', back:'m14 6-6 6 6 6',
 down:'m6 9 6 6 6-6', up:'m6 15 6-6 6 6', close:'m6 6 12 12M18 6 6 18',
 expand:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5', refresh:'M20 7v5h-5M4 17v-5h5m10-1a7 7 0 0 0-12-5L4 9m1 4a7 7 0 0 0 12 5l3-3',
 cash:'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
 clock:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
 check:'m4 12 5 5L20 6', more:'M5 12h.01m7 0h.01m7 0h.01', export:'M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4'
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=value=>Number(String(value??'').replaceAll(',',''))||0;
const round=value=>Math.round((value+Number.EPSILON)*100)/100;
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=value=>currency.format(round(num(value)));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const fmtDate=value=>value && /^\d{4}-\d\d-\d\d/.test(value)?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value.slice(0,10)+'T00:00:00Z')):String(value||'—');
const id=()=>crypto.randomUUID();
const sum=(rows,fn)=>round(rows.reduce((a,r)=>a+num(fn(r)),0));
const nameFor=(cid,fallback='')=>state.clients.find(c=>c.id===cid)?.name||fallback||'—';
const isOpen=r=>!['Paid','Discarded'].includes(r.status);
const valueOf=r=>num(r.quoted ?? round(num(r.qty)*num(r.rate)));
const accepted=r=>['Sent','Paid'].includes(r.status);
const button=(label,action,kind='',key='',entry='',disabled=false)=>'<button type="button" class="button '+kind+'" data-action="'+action+'"'+(entry?' data-id="'+esc(entry)+'"':'')+(disabled?' disabled':'')+'>'+(key?icon(key):'')+esc(label)+'</button>';
const chip=status=>'<span class="chip '+esc(String(status||'neutral').toLowerCase())+'"><i></i>'+esc(status||'—')+'</span>';
const options=(list,selected)=>list.map(x=>{const [key,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(key)+'"'+(key===selected?' selected':'')+'>'+esc(label)+'</option>';}).join('');
const input=(label,key,value='',opts={})=>{
 const {type='text',list,full=false,required=false,hint='',min=0}=opts;
 const attrs=' name="'+key+'" aria-label="'+esc(label)+'" '+(required?' required':'')+(hint?' placeholder="'+esc(hint)+'"':'');
 let field=list?'<select'+attrs+'>'+options(list,value)+'</select>':type==='textarea'?'<textarea'+attrs+' rows="3">'+esc(value)+'</textarea>':type==='checkbox'?'<input type="checkbox"'+attrs+(value?' checked':'')+'>':'<input type="'+type+'"'+attrs+' value="'+esc(value)+'"'+(type==='number'?' min="'+min+'" step="any"':'')+'>';
 return '<label class="field'+(full?' full':'')+'">'+esc(label)+field+'</label>';
};
const heading=(title,description,actions='',kicker='')=>'<div class="heading"><div>'+(kicker?'<div class="eyebrow">'+kicker+'</div>':'')+'<h1>'+title+'</h1><p>'+description+'</p></div><div class="actions">'+actions+'</div></div>';
const metric=(label,value,mark,color='')=>'<article class="metric"><div class="metric-label"><span class="metric-icon '+color+'">'+icon(mark)+'</span>'+esc(label)+'</div><strong>'+esc(value)+'</strong></article>';
const empty=message=>'<div class="empty">'+esc(message)+'</div>';
const table=(headers,rows)=>'<div class="table-scroll"><table class="data-table list-table"><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const panel=(title,body,extra='')=>'<section class="panel content-gap"><div class="panel-head"><h2>'+title+'</h2>'+extra+'</div>'+body+'</section>';

let state, revision=0, mode='local', page='Worksheet', clientId='', filter='', query='';
let year='', revenueClient='', groupsClient='', openMonths=new Set(), selected=new Set(), folded=new Map(), lastSelected='';
let rowDrag=null, isolation=null;
let saving=false, syncing=false, reachable=true, toastTimer, pendingRemote=false, lastSharedSync=null;
const inlineEdits=new Map();
let inlineSaveFailed=false, inlineConflict=false, inlineNeedsPaint=false;
let receivedRevision=0, attemptedRevision=0, reconnectRefresh=false, refreshTimer=0;
let tabMode=false;
let tabStatusFilter='open';
const tabOptionalColumns={date:'Date',qty:'Qty',rate:'Rate',total:'Total',advance:'Advance',remarks:'Remarks'};
const tabColumns=new Set();
try{
 for(const key of JSON.parse(localStorage.getItem('meowsheet-tab-columns')||'[]')){
  if(Object.hasOwn(tabOptionalColumns,key))tabColumns.add(key);
 }
}catch{}
let drafts=24;
const viewHistory=[];
const navigation=[['Worksheet','grid'],['Notice Board','notice'],['Groups','layers'],['Revenue','bars'],
 ['Rentals','box'],['Invoices','file'],['Client Details','people'],['Settings','settings']];
$('#back-nav').insertAdjacentHTML('afterbegin',icon('back'));
$('#full-window').innerHTML=icon('expand');
function notify(message){
 const t=$('#toast');t.textContent=message;t.classList.add('visible');clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>t.classList.remove('visible'),4700);
}
function syncBadge(){
 const s=$('#sync-state');
 s.disabled=saving||syncing;
 const time=lastSharedSync?.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
 const shared=mode.startsWith('shared');
 s.innerHTML=icon('refresh')+'<span><strong>Sync now</strong><small>'+esc(syncing?'Syncing…':saving?'Saving…':
  inlineEdits.size?'Edits waiting to save':!shared?'Connect to Supabase':mode==='shared-offline'||!reachable?'Shared · offline':
  pendingRemote?'Changes available':time?'Synced · '+time:'Shared workspace')+'</small></span>';
 s.classList.toggle('error',!reachable||pendingRemote||mode==='shared-offline');
 s.title=inlineEdits.size?'Retry saving worksheet edits.':shared?'Pull the latest saved worksheet from Supabase.':'Set up shared worksheet sync.';
}
async function api(url,method='GET',payload){
 const r=await fetch(url,{method,headers:payload===undefined?{}:{'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
 const data=await r.json();
 if(!r.ok){const error=new Error(data.error||'Workspace request failed.');error.status=r.status;throw error;}
 return data;
}
async function load(force=false,{paint=true}={}){
 if(saving)return;
 try {
  const next=await api('/api/workspace');
  if(saving||(next.mode===mode&&next.version<revision))return;
  reachable=true;
  if(force || inlineNeedsPaint || next.version!==revision || next.mode!==mode){
   if(mode.startsWith('shared')!==next.mode.startsWith('shared'))receivedRevision=attemptedRevision=0;
   if(!force && (inlineEdits.size || rowDrag || dialog.open || businessDirty || document.activeElement?.dataset?.edit || document.activeElement?.hasAttribute('data-draft-field') ||
     document.activeElement?.id==='worksheet-search')){
    pendingRemote=true;syncBadge();return;
   }
   state=next.state;revision=next.version;mode=next.mode;pendingRemote=false;
   if(!state.clients.some(c=>c.id===clientId))clientId=state.clients[0]?.id||'';
   if(paint){inlineNeedsPaint=false;render(true);}
  }
  if(next.mode==='shared')lastSharedSync=new Date();
  if(next.mode==='local')lastSharedSync=null;
  syncBadge();
  return next.mode;
 } catch(error){
  reachable=false;
  if(!state)view.innerHTML='<article class="panel empty">'+esc(error.message)+' '+button('Try again','retry')+' '+button('Pair MeowSheet PCs','team')+'</article>';
 }
 syncBadge();
}
async function change(update,message,{paint=true,rebase=update}={}){
 if(saving)throw new Error('A save is already in progress.');
 if(mode==='shared-offline')throw new Error('Shared workspace is offline. Reconnect before saving changes.');
 let next=structuredClone(state);
 update(next);
 saving=true;syncBadge();
 try {
  let reply, expected=revision;
  for(let attempt=0;!reply;attempt++){
   try{reply=await api('/api/workspace','PUT',{version:expected,state:next,mode});}
   catch(error){
    if(!rebase||mode!=='shared'||error.status!==409||attempt>=3)throw error;
    const latest=await api('/api/workspace');
    if(latest.mode!==mode)throw error;
    next=latest.state;expected=latest.version;rebase(next);
   }
  }
  if(mode==='shared')lastSharedSync=new Date();
  state=next;revision=reply.version;reachable=true;pendingRemote=false;
  if(paint)render(true);
  if(message)notify(message);
 } catch(error){
  if(error.status===409)pendingRemote=true;else reachable=false;
  throw error;
 } finally{
  saving=false;syncBadge();
  scheduleWorkspaceRefresh();
  if(paint&&inlineEdits.size&&!inlineSaveFailed)queueMicrotask(()=>flushInlineEdits());
 }
}
function scheduleWorkspaceRefresh(){
 if(refreshTimer||!mode.startsWith('shared')||(!reconnectRefresh&&receivedRevision<=Math.max(revision,attemptedRevision)))return;
 refreshTimer=setTimeout(async()=>{
  refreshTimer=0;
  if(saving||syncing||dialog.open||businessDirty||inlineEdits.size||rowDrag||document.activeElement?.matches('.inline-cell,[data-draft-field],#worksheet-search')){
   scheduleWorkspaceRefresh();return;
  }
  reconnectRefresh=false;
  const requested=receivedRevision;
  attemptedRevision=requested;
  await load();
  if(pendingRemote&&reachable&&mode==='shared'&&revision<requested)attemptedRevision=revision;
  scheduleWorkspaceRefresh();
 },250);
}
function render(keep=false){
 if(page==='Worksheet'&&isolation&&!isolatedGroup()){exitIsolation();return;}
 inlineNeedsPaint=false;
 const previousGrid=$('.grid-scroll,.tab-workspace .table-scroll',view);
 const oldTop=keep?previousGrid?.scrollTop ?? 0:0;
 const oldGridLeft=keep?previousGrid?.scrollLeft ?? 0:0;
 const oldLeft=keep?$('.tabs',view)?.scrollLeft ?? 0:0;
 $('#navigation').innerHTML=navigation.map(([name,key])=>nav(name,key)).join('');
 $('#back-nav').disabled=!viewHistory.length&&!isolation;
 document.body.classList.toggle('worksheet-open',page==='Worksheet');
 document.body.classList.toggle('tab-mode',tabMode);
 if(!state)return;
 view.innerHTML=tabMode?tabWorkspace():({Worksheet:worksheet,'Notice Board':noticeBoard,Groups:groupPage,Revenue:revenue,Rentals:rentals,Invoices:invoices,'Client Details':clients,Settings:settings})[page]();
 paintWorksheet();
 const grid=$('.grid-scroll,.tab-workspace .table-scroll',view), tabs=$('.tabs',view);
 if(grid){grid.scrollTop=oldTop;grid.scrollLeft=oldGridLeft;}
 if(tabs){
  tabs.scrollLeft=oldLeft;
  if(!keep){
   const current=$('.tab.current',tabs);
   if(current && current.offsetLeft+current.offsetWidth>tabs.clientWidth)tabs.scrollLeft=current.offsetLeft-12;
  }
 }
}
function nav(name,key){
 const overdue=name==='Notice Board'&&state?state.notices.filter(n=>dateStatus(n)==='Overdue').length:0;
 return '<button type="button" class="nav'+(page===name?' active':'')+'" data-page="'+name+'"'+(page===name?' aria-current="page"':'')+'>'+
  icon(key)+name+(overdue?'<span class="nav-alert" aria-hidden="true" title="'+overdue+' overdue">'+overdue+'</span>':'')+'</button>';
}
function rememberView(){
 const grid=$('.grid-scroll',view);
 viewHistory.push({page,clientId,query,filter,drafts,isolation,vertical:grid?.scrollTop??window.scrollY,horizontal:grid?.scrollLeft??0});
 if(viewHistory.length>50)viewHistory.shift();
}
function go(next,remember=true){
 if(tabMode&&next!=='Worksheet')requestTabMode(false);
 if(remember&&page===next)return;
 if(remember)rememberView();
 if(next!==page){selected.clear();lastSelected='';isolation=null;}
 page=next;window.scrollTo(0,0);render();
}
function goBack(){
 if(isolation){exitIsolation();return;}
 const entry=viewHistory.pop();
 if(!entry)return;
 ({page,clientId,query,filter,drafts,isolation}=entry);
 selected.clear();lastSelected='';
 render();
 const grid=$('.grid-scroll',view);
 if(grid)grid.scrollTo(entry.horizontal,entry.vertical);
 else window.scrollTo(0,entry.vertical);
}
const isolatedGroup=()=>isolation?state.groups.find(g=>g.id===isolation.id&&g.client===clientId):null;
function isolateGroup(key){
 if(isolation||!state.groups.some(g=>g.id===key&&g.client===clientId))return;
 const grid=$('.grid-scroll',view);
 isolation={id:key,query,filter,drafts,top:grid.scrollTop,left:grid.scrollLeft};
 query='';filter='';drafts=24;selected.clear();lastSelected='';
 render();
 $('[data-action="exit-isolation"]',view)?.focus({preventScroll:true});
}
function exitIsolation(){
 const previous=isolation;
 if(!previous)return;
 isolation=null;
 ({query,filter,drafts}=previous);
 selected.clear();lastSelected='';
 render();
 $('.grid-scroll',view)?.scrollTo(previous.left,previous.top);
 $$('[data-action="isolate-group"]',view).find(control=>control.dataset.id===previous.id)?.focus({preventScroll:true});
}
const clientRows=()=>state.items.filter(r=>r.client===clientId);
function filteredRows(){
 const term=query.trim().toLowerCase(), group=isolatedGroup();
 return clientRows().filter(r=>(!group||r.group===group.id)&&(!filter||r.status===filter)&&(!term||[r.service,r.remarks,r.serial,state.groups.find(g=>g.id===r.group)?.name].some(v=>String(v??'').toLowerCase().includes(term))));
}
function tabWorkspace(){
 const columns=Object.entries(tabOptionalColumns).filter(([key])=>tabColumns.has(key));
 const rows=clientRows().filter(r=>tabStatusFilter==='open'?['Pending','Working','Changes'].includes(r.status):
  !tabStatusFilter||r.status===tabStatusFilter);
 const cell=(r,field,value)=>button(String(value??'')||'—','cell','','',r.id).replace('data-action="cell"','data-action="cell" data-field="'+field+'"');
 return '<section class="tab-workspace"><div class="tab-tools">'+
  '<select id="tab-client" aria-label="Client">'+options(state.clients.map(c=>[c.id,c.name]),clientId)+'</select>'+
  '<select id="tab-status-filter" aria-label="Show statuses">'+options([['open','Open work'],['','All work'],...statuses],tabStatusFilter)+'</select>'+
  '<details id="tab-columns"><summary>Columns</summary><div class="tab-column-options">'+Object.entries(tabOptionalColumns).map(([key,label])=>
   '<label><input type="checkbox" data-tab-column="'+key+'"'+(tabColumns.has(key)?' checked':'')+'> '+label+'</label>').join('')+'</div></details></div>'+
  (rows.length?table(['Service provided','Status',...columns.map(([,label])=>label)],rows.map(row=>{
    const r=inlineRow(row);
    const values={date:fmtDate(r.date),qty:r.qty,rate:r.rate,total:money(valueOf(r)),advance:money(r.advance),remarks:r.remarks};
    return [cell(r,'service',r.service),'<select aria-label="Status for '+esc(r.service)+'" data-tab-status="'+esc(r.id)+'">'+options(statuses,r.status)+'</select>',
     ...columns.map(([key])=>key==='total'?esc(values[key]):cell(r,key,values[key]))];
   })):empty('No work matches this view.'))+'</section>';
}
async function saveTabStatus(control){
 const status=control.value;
 try{
  await change(d=>{
   const row=d.items.find(r=>r.id===control.dataset.tabStatus);
   if(!row)throw new Error('This work row was removed.');
   setStatus(d,row,status);
  },'Status updated.');
 }catch(error){render(true);notify(error.message);}
}
function worksheet(){
 const group=isolatedGroup();
 const title=group?button('Exit isolation','exit-isolation','','back')+'<h1 class="isolated-title" title="'+esc(group.name)+'">'+esc(group.name)+'</h1>':
  '<h1>Worksheet</h1>'+icon('chevron')+'<button type="button" class="client-title" data-action="current-client" title="Open current client details">'+esc(nameFor(clientId))+'</button>';
 return '<section class="workbook'+(group?' isolated-workbook':'')+'"><div class="workbook-bar"><div class="workbook-title">'+title+'</div>'+
 '<div class="actions"><output id="selection-total" class="selection-total" hidden></output><label class="search">'+icon('search')+'<input id="worksheet-search" aria-label="Find work" placeholder="Find work…" value="'+esc(query)+'"></label><select id="status-filter" aria-label="Filter by status">'+options([['','All work'],...statuses],filter)+'</select></div></div>'+
 '<div class="toolbar"><div class="actions worksheet-tools"><select id="bulk-status" aria-label="Set status"><option value="">Set status…</option>'+options(statuses)+'</select>'+
 (group?'':button('Create group','create-empty-group','tinted','plus','',!clientId)+button('Group project','group','','layers','',!selected.size)+button('Add to group','add-group','','plus','',!selected.size))+
 button('Row actions','row-actions','','more','',!selected.size)+
 '<span class="tool-divider"></span>'+button('Add row','row','primary','plus')+button('Add multiples','multiple','tinted','plus')+
 button('Smart update','smart','smart-tool','spark')+button('Export CSV','export','','export')+'</div></div>'+
 '<div class="grid-scroll"><table class="data-table worksheet"><colgroup><col style="width:37px"><col style="width:50px"><col style="width:105px"><col><col style="width:54px"><col style="width:76px"><col style="width:81px"><col style="width:102px"><col style="width:77px"><col class="worksheet-remarks"></colgroup><thead><tr><th><input id="select-all" type="checkbox" aria-label="Select visible rows"></th><th>SR</th><th>Date</th><th>Service provided</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Total</th><th>Status</th><th class="num">Advance</th><th>Remarks</th></tr></thead><tbody id="worksheet-rows"></tbody></table></div>'+
 '<div class="clients-bar"><strong>CLIENTS</strong><div class="tabs">'+state.clients.map(c=>'<button type="button" data-action="switch" data-id="'+esc(c.id)+'" class="tab'+(c.id===clientId?' current':'')+'">'+esc(c.name)+'</button>').join('')+'</div><button type="button" class="button icon" data-action="new-client" aria-label="New client" title="New client">'+icon('plus')+'</button></div><div class="table-foot" id="worksheet-foot"></div></section>';
}
function paintSelectionTotal(){
 const output=$('#selection-total',view);
 if(!output)return;
 const rows=selected.size?state.items.filter(row=>selected.has(row.id)):[];
 output.hidden=!rows.length;
 const label=rows.length?'Selected total '+money(sum(rows,row=>valueOf(inlineRow(row)))):'';
 if(output.textContent!==label)output.textContent=label;
}
function paintSelection(){
 paintSelectionTotal();
 const rows=$$('[data-row]',view), count=rows.filter(row=>selected.has(row.dataset.row)).length;
 $('#worksheet-foot').textContent=(count?count+' selected · Press Delete to remove rows · ':'')+rows.length+' rows shown · Click a cell to edit · Right-click a row for more actions';
 for(const control of $$('[data-action="group"],[data-action="add-group"],[data-action="row-actions"],#bulk-status',view))control.disabled=!selected.size;
 const checkbox=$('#select-all');
 checkbox.checked=!!rows.length&&count===rows.length;checkbox.indeterminate=count>0&&count<rows.length;
 for(const row of rows){
  const checked=selected.has(row.dataset.row);
  row.classList.toggle('selected',checked);
  $('[data-select]',row).checked=checked;
 }
}
function groupQuantityProgress(rows){
 const units=rows.map(inlineRow);
 return sum(units.filter(accepted),r=>r.qty)+'/'+sum(units,r=>r.qty)+' complete';
}
function worksheetGroupPaid(g){
 const rows=activeGroupRows(g).map(inlineRow);
 return rows.length>0&&rows.every(row=>row.status==='Paid');
}
function worksheetGroupClosed(g){
 const paid=worksheetGroupPaid(g), preference=folded.get(g.id);
 if(preference&&preference.paid===paid)return preference.closed;
 folded.delete(g.id);
 return paid&&!query.trim()&&!filter;
}
function worksheetGroup(g,members){
 const isolated=isolation?.id===g.id, closed=!isolated&&worksheetGroupClosed(g), active=activeGroupRows(g);
 const serials=closed?null:new Map(state.items.filter(row=>row.group===g.id).map((row,index)=>[row.id,index+1]));
 const completed=active.filter(accepted).length, paid=active.filter(r=>r.status==='Paid').length;
 return '<tr class="group-row" data-sheet-group="'+esc(g.id)+'" tabindex="-1"><td colspan="10"><div class="group-head">'+
   (isolated||!members.length?'':button(closed?'Expand':'Collapse','fold','icon',closed?'chevron':'down',g.id))+
   '<strong title="'+esc(g.name)+'">'+esc(g.name)+'</strong><small><span data-group-progress>'+groupQuantityProgress(active)+'</span> · '+(g.deal==null?'Total ':'Agreed ')+'<span data-group-amount>'+money(groupValue(g))+'</span></small><div class="actions">'+
   button('Select all','select-group','','',g.id,!members.length)+button('Create invoice','invoice','tinted','',g.id,!active.length)+
   (isolated?'':button('Isolate','isolate-group','tinted','',g.id))+
   button('Mark sent','group-sent','','',g.id,completed===active.length)+button('Mark paid','group-paid','','',g.id,paid===active.length)+groupStatusControl(g,active.length&&paid<active.length)+
   button(g.deal==null?'Group deal':'Edit deal','deal','','',g.id,!active.length)+button('Paid date','group-paid-date','','',g.id,!paid)+
   button('Add rows','group-add-rows','tinted','plus',g.id)+button('Rename','rename-group','','',g.id)+button('Ungroup','ungroup','','',g.id)+'</div></div></td></tr>'+
   (closed?'':members.map(row=>rowHtml(row,serials.get(row.id))).join(''));
}
function paintWorksheet(){
 const target=$('#worksheet-rows');
 if(!target)return;
 const rows=filteredRows(), group=isolatedGroup();
 let html='';
 if(group)html=worksheetGroup(group,rows);
 else{
  const groups=new Map(state.groups.filter(g=>g.client===clientId).map(g=>[g.id,g]));
  const buckets=new Map(), seen=new Set();
  for(const row of rows)if(groups.has(row.group)){
   if(!buckets.has(row.group))buckets.set(row.group,[]);
   buckets.get(row.group).push(row);
  }
  const occupied=new Set(clientRows().map(row=>row.group));
  if(!filter){
   const term=query.trim().toLowerCase();
   html=[...groups.values()].reverse().filter(g=>!occupied.has(g.id)&&g.name.toLowerCase().includes(term)).map(g=>worksheetGroup(g,[])).join('');
  }
  for(const row of rows){
   const g=groups.get(row.group);
   if(!g)html+=rowHtml(row);
   else if(!seen.has(g.id)){seen.add(g.id);html+=worksheetGroup(g,buckets.get(g.id));}
  }
 }
 if(draftsVisible())html+=draftRows(0,drafts);
 else if(!rows.length&&(!html||group))html+='<tr><td colspan="10">'+empty('No work items match this view.')+'</td></tr>';
 target.innerHTML=html;
 paintSelection();
}
function draftsVisible(){return !!(clientId&&!filter&&!query.trim());}
function worksheetNumber(value){
 const raw=value.trim().replace(/^₹\s*/,'');
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})?(?:\.\d+)?$/.test(raw)||!raw)return null;
 const number=Number(raw.replaceAll(',',''));
 return Number.isFinite(number)?number:null;
}
function draftRows(start,end){
 let html='';
 for(let index=start;index<end;index++){
  html+='<tr class="draft-row" data-draft="'+index+'"><td></td><td class="serial">·</td><td></td><td><input type="text" class="cell draft-cell" data-draft-field="service"'+
   ' aria-label="New work description" placeholder="'+(index===0?'Type a service to add a row…':'')+
   '"></td><td class="num"><input class="cell draft-cell" inputmode="decimal" data-draft-field="qty" aria-label="New work quantity" placeholder="1"></td>'+
   '<td class="num"><input class="cell draft-cell" inputmode="decimal" data-draft-field="rate" aria-label="New work rate" placeholder="0"></td>'+
   '<td class="num" data-draft-total></td><td></td><td></td><td></td></tr>';
 }
 return html;
}
function draftValues(row){
 const value=key=>$('[data-draft-field="'+key+'"]',row).value.trim();
 const service=value('service'), qty=value('qty'), rate=value('rate');
 return {service,qty,rate,quantity:qty?worksheetNumber(qty):1,unitRate:rate?worksheetNumber(rate):0};
}
function paintDraftTotal(row){
 const {service,qty,rate,quantity,unitRate}=draftValues(row);
 $('[data-draft-total]',row).textContent=(service||qty||rate)&&quantity!=null&&unitRate!=null?money(quantity*unitRate):'';
}
async function createDraftRow(row,next){
 const draft=draftValues(row);
 if(!draft.service){
  if(next)$('[data-draft-field="service"]',row).focus();
  return;
 }
 if(row.dataset.saving||saving)return;
 if(draft.quantity==null||draft.unitRate==null){
  notify('Enter a valid quantity and rate.');
  return;
 }
 const cid=clientId, groupId=isolation?.id, index=Number(row.dataset.draft);
 row.dataset.saving='true';
 try {
  await change(d=>{
   const group=groupId?d.groups.find(g=>g.id===groupId&&g.client===cid):null;
   if(groupId&&!group)throw new Error('This project group is no longer available.');
   const serial=nextSerial(d.items.filter(r=>r.client===cid));
   const row=newRow({service:draft.service,date:today(),qty:draft.quantity,rate:draft.unitRate,status:'Pending'},cid,serial,group?.id);
   const anchor=group?d.items.findLastIndex(r=>r.group===group.id):-1;
   d.items.splice(anchor<0?d.items.length:anchor+1,0,row);
   if(group?.deal!=null)group.modified=true;
  },'Work row added.');
  const following=next?$('[data-draft="0"] [data-draft-field="service"]',view):null;
  if(following&&clientId===cid&&isolation?.id===groupId)following.focus();
 }catch(error){
  const retry=$('[data-draft="'+index+'"]',view);
  if(retry&&clientId===cid&&isolation?.id===groupId){
   for(const key of ['service','qty','rate'])$('[data-draft-field="'+key+'"]',retry).value=draft[key];
   paintDraftTotal(retry);
  }
  notify(error.message);
 }finally{delete row.dataset.saving;}
}
function rowHtml(r,displaySerial=r.serial){
 r=inlineRow(r);
 const field=(name,value,kind='')=>'<button type="button" class="cell '+kind+'" data-action="cell" data-id="'+esc(r.id)+'" data-field="'+name+'" title="'+esc(value)+'">'+esc(value||'—')+'</button>';
 return '<tr data-row="'+esc(r.id)+'" class="'+(selected.has(r.id)?'selected':'')+'"><td><input type="checkbox" aria-label="Select row '+esc(displaySerial)+'" data-select="'+esc(r.id)+'"'+(selected.has(r.id)?' checked':'')+'></td><td class="serial">'+
  '<button type="button" class="row-number" aria-label="Select row '+esc(displaySerial)+' by number" title="Drag or Shift-click for a range · Ctrl-click to toggle">'+esc(displaySerial)+'</button></td>'+
  '<td>'+field('date',fmtDate(r.date))+'</td><td>'+field('service',r.service,'service')+'</td><td class="num">'+field('qty',String(r.qty??''))+'</td><td class="num">'+field('rate',r.rate==null?'':num(r.rate) || r.rate)+'</td><td class="num" data-work-total>'+money(valueOf(r))+'</td><td><button type="button" class="chip '+esc(r.status.toLowerCase())+'" data-action="cell" data-field="status" data-id="'+esc(r.id)+'"><i></i>'+esc(r.status)+'</button></td><td class="num">'+field('advance',money(r.advance))+'</td><td>'+field('remarks',r.remarks)+'</td></tr>';
}
function activeGroupRows(g,source=state){return source.items.filter(r=>r.group===g.id&&r.status!=='Discarded');}
function effective(r,source=state){
 const g=source.groups.find(x=>x.id===r.group);
 if(!g || g.deal==null || r.status==='Discarded')return r.effective ?? valueOf(r);
 if(g.kind==='Deal Group' && r.legacyDeal===g.id && r.effective!=null && !g.modified)return r.effective;
 const members=activeGroupRows(g,source);
 const quoted=sum(members,valueOf);
 return quoted?g.deal*valueOf(r)/quoted:g.deal/Math.max(1,members.length);
}
function groupValue(g,source=state){
 const rows=activeGroupRows(g,source);
 return rows.length?(g.deal??sum(rows,valueOf)):0;
}

function modal(title,body,submit,label='Save',wide=false){
 dialog.className=wide?'wide':'';
 dialog.innerHTML='<form><div class="dialog-head"><h2>'+esc(title)+'</h2>'+button('Close','close','icon','close')+'</div><div class="dialog-body">'+body+'<div class="error-text" role="alert"></div></div><div class="form-actions">'+button(submit?'Cancel':'Done','close')+(submit?'<button class="button primary" type="submit">'+esc(label)+'</button>':'')+'</div></form>';
 if(!dialog.open)dialog.showModal();
 $('form',dialog).addEventListener('submit',async e=>{
  e.preventDefault();
  if(!submit)return;
  const action=$('button[type=submit]',dialog);
  const errors=$('.error-text',dialog);
  action.disabled=true;errors.textContent='';
  try{
   await submit(Object.fromEntries(new FormData(e.currentTarget)));
   dialog.close();
  }catch(error){errors.textContent=error.message;}
  finally{action.disabled=false;}
 });
}
const fields=(...inner)=>'<div class="fields">'+inner.join('')+'</div>';
const req={required:true}, full={full:true}, number={type:'number'}, dateField={type:'date'};
const statusField=(status='Pending')=>input('Status','status',status,{list:statuses});
function rowFields(row={}){
 return fields(input('Service provided','service',row.service,{...full,...req}),input('Date','date',row.date||today(),{...req,...dateField}),
  statusField(row.status),input('Quantity','qty',row.qty??1,{...number,...req}),input('Rate (₹)','rate',row.rate??0,{...number,...req}),
  input('Advance (₹)','advance',row.advance??0,number),input('Remarks','remarks',row.remarks,{...full,type:'textarea'}));
}
function newRow(data,client,serial,group=null){
 const qty=num(data.qty), rate=num(data.rate);
 return {id:id(),client,serial:String(serial),service:data.service.trim(),date:data.date,qty,rate,quoted:round(qty*rate),effective:null,
  status:data.status,advance:num(data.advance),remarks:data.remarks||'',group,legacyDeal:null,paidDate:null,onInvoice:false};
}
function nextSerial(rows){return Math.max(0,...rows.map(r=>Number(r.serial)).filter(Number.isFinite))+1;}
function recordPayment(d,{date,client,label,amount,ref,kind,groupRef,rowIds}){
 if(amount<=0||d.receipts.some(r=>r.ref===ref&&r.kind===kind))return;
 d.receipts.push({id:id(),date,client,label,raw:amount,amount,source:'studio',kind,ref,groupRef,rowIds,dateQuality:'exact'});
}
function setStatus(d,r,status,paidDate=today(),receipt=true){
 if(r.status===status)return;
 const previous=r.status;
 r.status=status;
 if(status==='Paid'){
  r.paidDate=paidDate;
  if(receipt&&!r.historicalPaid&&!d.receipts.some(p=>p.kind==='group'&&p.rowIds?.includes(r.id))&&
     !d.invoices.some(i=>i.status==='Paid'&&i.rowIds?.includes(r.id)))
   recordPayment(d,{date:paidDate,client:r.client,label:r.service,amount:round(Math.max(0,effective(r,d)-num(r.advance))),ref:r.id,kind:'item'});
 }else if(previous==='Paid'){
  r.paidDate=null;
 }
}
function addRow(where='',reference='',group=reference?null:isolatedGroup()){
 const cid=group?.client||clientId;
 if(!cid){editClient();return;}
 modal('Add work row'+(group?' · '+group.name:''),rowFields(),async data=>{
  if(!data.service.trim())throw new Error('Enter a service description.');
  await change(d=>{
   if(group&&!d.groups.some(g=>g.id===group.id))throw new Error('This project group is no longer available.');
   const anchor=group?d.items.findLastIndex(r=>r.group===group.id):d.items.findIndex(r=>r.id===reference);
   const row=newRow(data,cid,nextSerial(d.items.filter(r=>r.client===cid)),group?.id||(anchor>=0?d.items[anchor].group:null));
   const status=row.status;row.status='Pending';
   if(anchor<0)d.items.push(row);else d.items.splice(anchor+(where==='below'||group?1:0),0,row);
   if(group?.deal!=null)d.groups.find(g=>g.id===group.id).modified=true;
   setStatus(d,row,status);
  },'Work row added.');
 });
}
const editable={date:['Date',dateField],service:['Service provided',{}],qty:['Quantity',number],rate:['Rate (₹)',number],advance:['Advance (₹)',number],remarks:['Remarks',{type:'textarea'}],status:['Status',{list:statuses}]};
function storeCell(d,rowId,field,value){
 const row=d.items.find(x=>x.id===rowId);
 applyCellValue(row,field,value);
 if(field==='qty'||field==='rate'){
  const group=d.groups.find(g=>g.id===row.group);
  if(group?.deal!=null)group.modified=true;
 }
}
function applyCellValue(row,field,value){
 row[field]=['qty','rate','advance'].includes(field)?num(value):value.trim();
 if(field==='qty'||field==='rate'){
  row.quoted=round(num(row.qty)*num(row.rate));row.effective=null;
 }
}
function inlineRow(row){
 for(const edit of inlineEdits.values()){
  if(edit.id!==row.id)continue;
  row={...row};applyCellValue(row,edit.field,edit.value);
 }
 return row;
}
function inlineCellText(field,value){
 return field==='advance'?money(value):String(value??'');
}
async function flushInlineEdits(){
 if(saving||!inlineEdits.size)return false;
 const batch=new Map(inlineEdits);
 const apply=workspace=>{
  for(const edit of batch.values()){
   const row=workspace.items.find(item=>item.id===edit.id);
   if(!row){inlineConflict=true;throw new Error('A row was removed. Use Sync now to review your pending edits.');}
   storeCell(workspace,edit.id,edit.field,edit.value);
  }
 };
 inlineSaveFailed=false;
 try{
  if(mode==='shared-offline'){
   await load(true,{paint:false});
   if(mode!=='shared')throw new Error('Supabase is offline. Click Sync now to retry.');
  }
  await change(apply,undefined,{paint:false,rebase:apply});
  for(const [key,edit] of batch){
   const current=inlineEdits.get(key);
   if(current===edit)inlineEdits.delete(key);
  }
  inlineConflict=false;
  const groupIds=new Set([...batch.values()].map(edit=>edit.group).filter(Boolean));
  for(const header of $$('[data-sheet-group]',view)){
   if(!groupIds.has(header.dataset.sheetGroup))continue;
   const group=state.groups.find(g=>g.id===header.dataset.sheetGroup);
   if(group){
    $('[data-group-amount]',header).textContent=money(groupValue(group));
    $('[data-group-progress]',header).textContent=groupQuantityProgress(activeGroupRows(group));
   }
  }
  if(inlineEdits.size)return flushInlineEdits();
  inlineNeedsPaint=true;
  if(!document.activeElement?.matches('.inline-cell,[data-draft-field],#worksheet-search')&&!dialog.open)render(true);
  return true;
 }catch(error){
  inlineSaveFailed=true;
  notify(error.status===409?'Worksheet changed during saving. Click Sync now to retry.':error.message+' Your edits remain visible.');
  return false;
 }finally{syncBadge();scheduleWorkspaceRefresh();}
}
function editCell(button){
 const r=state.items.find(x=>x.id===button.dataset.id), field=button.dataset.field, [label,opts]=editable[field];
 if(['service','qty','rate','remarks','advance'].includes(field)){
  const editor=document.createElement('input');
  editor.className='cell inline-cell';
  editor.dataset.edit=field;
  editor.setAttribute('aria-label',label);
  if(opts.type==='number')editor.inputMode='decimal';
  editor.value=inlineRow(r)[field]??'';
  const initial=editor.value;
  button.replaceWith(editor);editor.focus();editor.select();
  let finished=false;
  function commit(){
   if(finished)return;
   finished=true;
   const value=editor.value.trim();
   if(editor.isConnected)editor.replaceWith(button);
   if(value===initial)return;
   if((field==='service'||opts.type==='number')&&!value){
    notify(label+' is required.');return;
   }
   const saved=opts.type==='number'?worksheetNumber(value):value;
   if(saved==null){notify('Enter a valid '+label.toLowerCase()+'.');return;}
   const key=r.id+':'+field;
   inlineEdits.set(key,{id:r.id,field,value:saved,group:r.group});
   const preview=inlineRow(state.items.find(item=>item.id===r.id)??r);
   const text=inlineCellText(field,preview[field]);
   button.title=text;button.textContent=text||'—';
   const total=button.closest('[data-row]')?.querySelector('[data-work-total]');
   if(total)total.textContent=money(valueOf(preview));
   if(field==='qty'&&r.group){
    const header=$$('[data-sheet-group]',view).find(row=>row.dataset.sheetGroup===r.group);
    const group=state.groups.find(g=>g.id===r.group);
    if(header&&group)$('[data-group-progress]',header).textContent=groupQuantityProgress(activeGroupRows(group));
   }
   if(selected.has(r.id))paintSelectionTotal();
   if(mode==='shared-offline')inlineSaveFailed=true;
   syncBadge();
   if(!inlineSaveFailed)queueMicrotask(()=>flushInlineEdits());
  }
  editor.addEventListener('blur',commit);
  editor.addEventListener('keydown',e=>{
   if(e.key==='Enter'){e.preventDefault();commit();}
   if(e.key==='Escape'){finished=true;editor.replaceWith(button);button.focus();}
  });
  return;
 }
 const date=r.paidDate||today();
 modal('Edit '+label.toLowerCase(),fields(input(label,field,r[field],{...opts,...full,required:field!=='remarks'}),
  ...(field==='status'?[input('Payment date when marked Paid','paidDate',date,dateField)]:[])),async data=>{
   await change(d=>{
    const row=d.items.find(x=>x.id===r.id);
    if(field==='status'){setStatus(d,row,data.status,data.paidDate||today());return;}
    storeCell(d,row.id,field,data[field]);
   },'Cell updated.');
 });
}
function applyStatus(status){
 const ids=new Set(selected), rows=state.items.filter(r=>ids.has(r.id));
 if(!rows.length)return;
 const submit=async data=>{
  await change(d=>d.items.filter(r=>ids.has(r.id)).forEach(r=>setStatus(d,r,status,data.paidDate||today())),'Status updated.');
  selected.clear();paintWorksheet();
 };
 if(status==='Paid')modal('Mark '+rows.length+' rows paid',fields(input('Payment date','paidDate',today(),{...dateField,...req})),submit,'Mark paid');
 else modal('Set row status','<p>Update '+rows.length+' selected rows to '+esc(status)+'?</p>',submit,'Update status');
}
function groupEditor(existing,empty=false){
 const ids=new Set(empty?[]:selected), groups=state.groups.filter(g=>g.client===clientId), cid=clientId;
 if(existing&&!groups.length){notify('Create a project group for this worksheet first.');return;}
 const controls=existing?input('Project group','group',groups[0]?.id,{list:groups.map(g=>[g.id,g.name]),full:true}):input('Group name','name','',{...full,...req});
 modal(existing?'Add to group':'Create project group',fields(controls),async data=>{
  await change(d=>{
   if(!existing&&!data.name.trim())throw new Error('Enter a group name.');
   const group=existing?d.groups.find(g=>g.id===data.group):{id:id(),client:cid,name:data.name.trim(),kind:'Project Group',deal:null,createdAt:new Date().toISOString()};
   if(!existing)d.groups.push(group);
   for(const r of d.items.filter(r=>ids.has(r.id))){
    const previous=d.groups.find(g=>g.id===r.group);
    if(previous?.deal!=null)previous.modified=true;
    if(group.deal!=null)group.modified=true;
    r.group=group.id;r.effective=null;
   }
  },existing?'Rows added to group.':'Project group created.');
  selected.clear();
  if(empty){query='';filter='';render();}
  else paintWorksheet();
 },existing?'Add to group':'Create group');
}
function groupDeal(g){
 const members=activeGroupRows(g);
 modal('Group deal · '+g.name,
  '<div class="dialog-note">Worksheet value '+money(sum(members,valueOf))+'. The agreed amount will appear in Revenue under Project deals.</div>'+
  fields(input('Agreed amount (₹)','deal',g.deal??sum(members,valueOf),{...full,...number,...req}),input('Agreement date','dealDate',g.dealDate||today(),{...dateField,...req})),async data=>{
  await change(d=>Object.assign(d.groups.find(x=>x.id===g.id),{deal:num(data.deal),dealDate:data.dealDate,modified:true}),'Group deal saved.');
 });
}
function rowActions(){
 const ids=new Set(selected), row=state.items.find(r=>ids.has(r.id));
 if(!row)return;
 modal('Row actions', '<div class="actions">'+(isolation?'':button('Group project','group','','layers')+button('Add to group','add-group','','plus'))+
  button('Insert row above','above','','up',row.id)+button('Insert row below','below','','down',row.id)+
  button('Move row up','move-up','','up',row.id,ids.size!==1)+button('Move row down','move-down','','down',row.id,ids.size!==1)+
  button('Create invoice','invoice-selection','','file')+button('Delete '+ids.size+' row'+(ids.size===1?'':'s'),'delete-rows','danger')+'</div>');
}
function moveRow(rowId,step){
 const row=state.items.find(r=>r.id===rowId), peers=clientRows().filter(r=>r.group===row.group);
 const target=peers[peers.findIndex(r=>r.id===rowId)+step];
 if(!target){notify('This row is already at the edge of its section.');return;}
 dialog.close();
 return change(d=>{
  const a=d.items.findIndex(r=>r.id===rowId), b=d.items.findIndex(r=>r.id===target.id);
  if(a<0||b<0||d.items[a].group!==d.items[b].group)throw new Error('The rows changed. Review the worksheet before moving them.');
  [d.items[a],d.items[b]]=[d.items[b],d.items[a]];
 },'Row moved.');
}
const pasteExamples=['HALDI - FLOOR FLEX 2 × 400','3D CARNIVAL 1 x 13,500','Stage Design 5000','Mandap Setup - 12000/-','Passage Decor (night render)'].join('\n');
function parsePaste(text){
 return text.split(/\r?\n/).map(line=>line.trim().replace(/^(?:[-•*]\s+|\d+[.)]\s+)/,'')).filter(Boolean).map(line=>{
  const columns=line.split('\t').map(x=>x.trim());
  if(columns.length>=2){
   const [service,a,b,...extra]=columns;
   return {service,qty:columns.length>=3?num(a):1,rate:num(columns.length>=3?b:a),remarks:extra.join(' ')};
  }
  const remarks=[];
  line=line.replace(/\s*\(([^()]*)\)\s*$/g,(_,note)=>{remarks.push(note.trim());return '';});
  const amount='(?:₹\\s*)?([\\d,]+(?:\\.\\d+)?)\\s*(?:/-)?';
  const match=line.match(new RegExp('^(.*?)\\s+(\\d+(?:\\.\\d+)?)\\s*[x×*]\\s*'+amount+'\\s*$','i'));
  const single=!match&&line.match(new RegExp('^(.*?)\\s+(?:[-–@]\\s*)?'+amount+'\\s*$'));
  if(match)return {service:match[1].trim(),qty:num(match[2]),rate:num(match[3]),remarks:remarks.join(' ')};
  if(single)return {service:single[1].trim(),qty:1,rate:num(single[2]),remarks:remarks.join(' ')};
  return {service:line.trim(),qty:1,rate:0,remarks:remarks.join(' ')};
 }).filter(r=>r.service);
}
function addMultiple(group=isolatedGroup()){
 const cid=group?.client||clientId, serial=nextSerial(state.items.filter(r=>r.client===cid));
 modal('Add multiple rows · '+(group?.name||nameFor(cid)),'<div class="split"><div>'+input('WhatsApp text or Excel rows','paste','',{type:'textarea'})+
  '</div><div><p class="preview-label" id="paste-count">Live preview</p><div class="preview" id="paste-preview"></div></div></div>'+
  '<div class="content-gap"></div>'+fields(input('Starting serial','serial',serial,{...number,...req,min:1}),input('Default date','date',today(),{...dateField,...req}),statusField()),async data=>{
   const rows=parsePaste(data.paste), start=num(data.serial);
   if(!rows.length)throw new Error('Paste at least one work item.');
   if(!Number.isSafeInteger(start)||start<1)throw new Error('Starting serial must be a positive whole number.');
   await change(d=>{
    if(group&&!d.groups.some(g=>g.id===group.id))throw new Error('This project group is no longer available.');
    const existing=new Set(d.items.filter(r=>r.client===cid).map(r=>String(r.serial)));
    const anchor=group?d.items.findLastIndex(r=>r.group===group.id):-1;
    const added=rows.map((r,i)=>{
     if(existing.has(String(start+i)))throw new Error('Serial '+(start+i)+' is already in use.');
     return newRow({...r,date:data.date,status:'Pending'},cid,start+i,group?.id);
    });
    d.items.splice(anchor<0?d.items.length:anchor+1,0,...added);
    if(group?.deal!=null)d.groups.find(g=>g.id===group.id).modified=true;
    added.forEach(r=>setStatus(d,r,data.status));
   },rows.length+' work rows inserted.');
  },'Insert rows',true);
 const area=$('[name=paste]',dialog);
 area.placeholder=pasteExamples;
 function preview(){
  const rows=parsePaste(area.value);
  $('#paste-count',dialog).textContent='Live preview · '+rows.length+' rows · '+money(sum(rows,r=>r.qty*r.rate));
  $('#paste-preview',dialog).innerHTML=rows.length?table(['Service','Qty','Rate','Remarks'],rows.map(r=>[esc(r.service),esc(r.qty),money(r.rate),esc(r.remarks)])):empty('Paste a list to preview the rows.');
  $('button[type=submit]',dialog).disabled=!rows.length;
 }
 area.addEventListener('input',preview);preview();
}
function smartUpdate(){
 const cid=clientId, groupId=isolation?.id;
 const matches=term=>term.trim()?state.items.filter(r=>r.client===cid&&(!groupId||r.group===groupId)&&[r.service,r.remarks].some(v=>String(v??'').toLowerCase().includes(term.trim().toLowerCase()))):[];
 modal('Smart update',fields(input('Word or phrase to find','term','',{...req,hint:'e.g. flex'}),input('Update field','key','rate',{list:[['rate','Rate'],['status','Status'],['qty','Quantity']]}))+
  '<div class="content-gap"></div><div id="smart-value"></div><div class="content-gap"></div><div class="preview" id="smart-preview"></div>',async data=>{
   const rows=matches(data.term), ids=new Set(rows.map(r=>r.id));
   if(!rows.length)throw new Error('No matching worksheet rows.');
   await change(d=>{
    const updated=d.items.filter(r=>ids.has(r.id));
    for(const r of updated){
     if(data.key==='status'){setStatus(d,r,data.value,data.paidDate||today());continue;}
     r[data.key]=num(data.value);r.quoted=round(num(r.qty)*num(r.rate));r.effective=null;
     const group=d.groups.find(g=>g.id===r.group);
     if(group?.deal!=null)group.modified=true;
    }
   },rows.length+' matching rows updated.');
  },'Apply update',true);
 const term=$('[name=term]',dialog), key=$('[name=key]',dialog);
 function value(){
  $('#smart-value',dialog).innerHTML=key.value==='status'?fields(input('New status','value','Pending',{list:statuses}),input('Payment date when marked Paid','paidDate',today(),dateField)):
   fields(input(key.value==='rate'?'New rate (₹)':'New quantity','value','',{...number,...req}));
 }
 function preview(){
  const rows=matches(term.value);
  $('#smart-preview',dialog).innerHTML=rows.length?table(['Serial','Service · '+rows.length+' matches','Current rate','Quantity','Status'],rows.map(r=>[esc(r.serial),esc(r.service),money(r.rate),esc(r.qty),chip(r.status)])):empty('Enter a search term to see matching work.');
  $('button[type=submit]',dialog).disabled=!rows.length;
 }
 key.addEventListener('change',value);term.addEventListener('input',preview);value();preview();
}
