const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {pathToFileURL} = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const updates = require('./update.cjs');
const version = require('./version.json').version;

const [portArgument, localKey] = process.argv.slice(2);
const port = Number(portArgument);
if (!Number.isInteger(port) || port < 1 || !/^[a-f\d]{48,}$/.test(localKey || '')) throw new Error('Start MeowSheet using its Windows launcher.');
const directory = process.env.MEOWSHEET_DATA || path.join(process.env.LOCALAPPDATA, 'MeowSheet');
const packaged = process.env.MEOWSHEET_PACKAGE_APP || __dirname;
const arrays = ['clients','items','groups','receipts','invoices','notices','diagnostics','equipment','bookings'];
const emptyWorkspace = {schema:1,settings:{}, ...Object.fromEntries(arrays.map(key=>[key,[]]))};
const seed = path.join(packaged,'studio.seed.json');
const logo = path.join(packaged,'logo.png');
const originalWorkbook=fs.existsSync(seed)?fs.readFileSync(seed,'utf8'):null;
fs.mkdirSync(directory, {recursive:true});
const db = new DatabaseSync(path.join(directory,'studio.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, body TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS desktop_alerts (key TEXT PRIMARY KEY)');
db.exec('CREATE TABLE IF NOT EXISTS desktop_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
db.exec(`CREATE TABLE IF NOT EXISTS workspace_backups (
  id TEXT PRIMARY KEY, scope TEXT NOT NULL, day TEXT NOT NULL,
  created TEXT NOT NULL, kind TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_backup_daily ON workspace_backups(scope,day) WHERE kind='daily';`);
db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 1, ?)').run(originalWorkbook||JSON.stringify(emptyWorkspace));
const read = db.prepare('SELECT version, body FROM workspace WHERE id=1');
const save = db.prepare('UPDATE workspace SET version=version+1, body=? WHERE id=1 AND version=?');
const claimAlert = db.prepare('INSERT OR IGNORE INTO desktop_alerts VALUES (?)');
const addBackup=db.prepare('INSERT OR IGNORE INTO workspace_backups VALUES (?,?,?,?,?,?,?)');
const listBackups=db.prepare('SELECT id,day,created,kind,revision FROM workspace_backups WHERE scope=? ORDER BY created DESC');
const readBackup=db.prepare('SELECT body FROM workspace_backups WHERE scope=? AND id=?');
const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
const dailyBackedUp=new Map();
function backupScope(code){return code?keyFor(code,'backup-scope').toString('hex'):'local';}
function saveBackup(scope,version,body,kind='daily'){
  const now=new Date(), day=localDay.format(now);
  if(kind==='daily'&&dailyBackedUp.get(scope)===day)return;
  addBackup.run(crypto.randomUUID(),scope,day,now.toISOString(),kind,version,body);
  if(kind==='daily')dailyBackedUp.set(scope,day);
}
function recoverInvoiceDetails(workspace){
  const result=new Map();
 const {items,invoices}=workspace;
 const explicitlyLinked=new Set(invoices.flatMap(i=>i.rowIds||[]));
  const pools=new Map();
  for(const r of items){
    if(!r.onInvoice||r.status==='Discarded'||explicitlyLinked.has(r.id))continue;
    const key=r.client+'|'+(r.group||'');
    if(!pools.has(key))pools.set(key,[]);
    pools.get(key).push(r);
  }
  const matches=new Map();
  for(const invoice of invoices.filter(i=>i.historical)){
    const count=Number(invoice.rowCount), poolsForClient=[...pools.values()].filter(a=>a[0].client===invoice.client);
    const date=invoice.paidDate==='—'?null:invoice.paidDate;
    const candidates=poolsForClient.flatMap(a=>count===1?a.map(r=>[r]):[a]).filter(rows=>{
      if(rows.length!==count||!rows.every(r=>date?r.paidDate===date:r.date<=invoice.date))return false;
      const total=field=>rows.reduce((value,r)=>value+Number(r[field]||0),0);
      return [total('quoted'),total('effective')].some(sum=>Math.abs(Number(invoice.subtotal)-sum)<=.05);
    });
    if(candidates.length===1)matches.set(invoice.id,candidates[0]);
  }
  const counts=new Map();
  for(const rows of matches.values())for(const r of rows)counts.set(r.id,(counts.get(r.id)||0)+1);
  for(const [invoice,rows] of matches){
    if(rows.some(r=>counts.get(r.id)!==1))continue;
    result.set(invoice,{rowIds:rows.map(r=>r.id),lines:rows.map(r=>({service:r.service,qty:r.qty,rate:r.rate,amount:r.quoted}))});
  }
  return result;
}
const recoveredInvoices=originalWorkbook?recoverInvoiceDetails(JSON.parse(originalWorkbook)):null;
function addRecoveredInvoices(state){
  const details=recoveredInvoices??recoverInvoiceDetails(state);
  for(const invoice of state.invoices){
    const recovered=details.get(invoice.id);
    if(!invoice.historical||!recovered)continue;
    invoice.lines??=recovered.lines;
    invoice.recoveredRowIds??=recovered.rowIds;
  }
  return state;
}
const packagedConfig = path.join(packaged,'supabase.json');
const savedConfig = path.join(directory,'supabase.json');
const config = fs.existsSync(packagedConfig)?packagedConfig:savedConfig;
const source = fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):null;
if(source&&config===packagedConfig){
  try{fs.copyFileSync(packagedConfig,savedConfig,fs.constants.COPYFILE_EXCL);}
  catch(error){if(error.code!=='EEXIST')console.error('Could not save Supabase configuration for this Windows profile.');}
}
const stickerDirectory=path.join(packaged,'stickers');
const stickerManifest=path.join(stickerDirectory,'library.json');
const reactionLibrary=fs.existsSync(stickerManifest)?JSON.parse(fs.readFileSync(stickerManifest,'utf8')):{families:{},stickers:[]};
const stickers=new Map(reactionLibrary.stickers.filter(sticker=>/^[a-z-]+$/.test(sticker.id)).map(sticker=>[sticker.id,sticker]));
const reactionInbox=[];
const sourceTables = ['workspaces','clients','work_items','project_groups','deal_groups','payment_receipts','invoices'];
let installing = false, installingLauncher = false, launcherRestartReady = false;
let progress = {received:0,total:0};
const files = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ...['studio','operations','billing','events'].map(n=>['/'+n+'.js',[n+'.js','text/javascript; charset=utf-8']])
]);

const setting=db.prepare('SELECT value FROM desktop_settings WHERE key=?');
const setSetting=db.prepare('INSERT INTO desktop_settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
const dropSetting=db.prepare('DELETE FROM desktop_settings WHERE key=?');
const deskId=setting.get('device')?.value||crypto.randomUUID();
setSetting.run('device',deskId);
let pair=setting.get('pair')?.value||'';
let connection, reconnect, heartbeat, nextRef=0;
let joined=false, peerAt=0, lastPeerReply=0, lastPing=0;
const replies=new Map();
const workspaceStreams=new Set();
let advertisedRevision=null, workspaceReconnect=false;
function workspaceSignal(event,version){
  for(const stream of workspaceStreams)stream.write('event: '+event+'\ndata: '+JSON.stringify(version)+'\n\n');
}
function publishWorkspaceSave(code,version){
  advertisedRevision={code,version};
  if(!joined||pair!==code)return;
  try{
    sendFrame(connection,roomFor(code),'broadcast',{type:'broadcast',event:'workspace',
      payload:seal({device:deskId,at:Date.now(),revision:version},code,'ping')},'workspace-'+ ++nextRef);
  }catch{}
}
const pairPattern=/^[a-f0-9]{64}$/;
const keyFor=(code,purpose)=>crypto.createHmac('sha256',Buffer.from(code,'hex')).update('meowsheet-desktop-v1:'+purpose).digest();
const roomFor=code=>'realtime:meowsheet-'+keyFor(code,'room').toString('hex');
function seal(value,code,purpose){
  const nonce=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',keyFor(code,purpose),nonce);
  const body=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),body]).toString('base64');
}
function unseal(value,code,purpose){
  const body=Buffer.from(value,'base64');
  const cipher=crypto.createDecipheriv('aes-256-gcm',keyFor(code,purpose),body.subarray(0,12));
  cipher.setAuthTag(body.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(body.subarray(28)),cipher.final()]).toString('utf8'));
}
function sendFrame(socket,topic,event,payload,ref){
  socket.send(JSON.stringify({topic,event,payload,ref,join_ref:topic==='phoenix'?null:'join'}));
}
function announce(){
  if(joined)sendFrame(connection,roomFor(pair),'broadcast',
    {type:'broadcast',event:'hello',payload:seal({device:deskId,at:Date.now(),
      revision:advertisedRevision?.code===pair?advertisedRevision.version:undefined},pair,'ping')},'hello-'+ ++nextRef);
}
function stopPingConnection(){
  clearTimeout(reconnect);clearInterval(heartbeat);
  if(connection){const socket=connection;connection=null;socket.close();}
  for(const reply of replies.values())reply(false);
  replies.clear();joined=false;peerAt=0;lastPeerReply=0;
}
function connectPings(){
  if(!source||!pair||connection)return;
  const code=pair, topic=roomFor(code), endpoint=new URL('/realtime/v1/websocket',source.url);
  endpoint.protocol='wss:';endpoint.searchParams.set('apikey',source.key);endpoint.searchParams.set('vsn','1.0.0');
  const socket=new WebSocket(endpoint);connection=socket;
  const opening=setTimeout(()=>{if(connection===socket&&!joined)socket.close();},10000);
  socket.addEventListener('open',()=>{
    if(connection!==socket)return;
    sendFrame(socket,topic,'phx_join',{config:{broadcast:{ack:true,self:false},presence:{enabled:false},postgres_changes:[],private:false},access_token:source.key},'join');
  });
  socket.addEventListener('message',event=>{
    if(connection!==socket||typeof event.data!=='string'||event.data.length>5000)return;
    try{
      const frame=JSON.parse(event.data);
      if(frame.topic===topic&&['phx_close','phx_error'].includes(frame.event)){socket.close();return;}
      if(frame.event==='phx_reply'&&frame.ref==='join'){
        clearTimeout(opening);
        if(frame.payload.status!=='ok'){socket.close();return;}
        joined=true;announce();
        if(workspaceReconnect&&setting.get('shared')?.value===code)workspaceSignal('reconnect',null);
        workspaceReconnect=false;
        heartbeat=setInterval(()=>{sendFrame(socket,'phoenix','heartbeat',{},String(++nextRef));announce();},20000);
        return;
      }
      if(frame.event==='phx_reply'&&replies.has(frame.ref)){replies.get(frame.ref)(frame.payload.status==='ok');return;}
      if(frame.event!=='broadcast'||!['hello','ping','workspace'].includes(frame.payload?.event))return;
      const message=unseal(frame.payload.payload,code,'ping');
      const now=Date.now();
      if(message.device===deskId||!Number.isFinite(message.at)||Math.abs(now-message.at)>120000)return;
      peerAt=now;
      if(Number.isSafeInteger(message.revision)&&message.revision>0&&setting.get('shared')?.value===code)
        workspaceSignal('revision',message.revision);
      if(frame.payload.event==='workspace')return;
      if(frame.payload.event==='hello'){
        if(now-lastPeerReply>7000){lastPeerReply=now;announce();}
        return;
      }
      if(stickers.has(message.sticker)&&/^[a-f0-9-]{36}$/.test(message.id||'')&&
        claimAlert.run('ping:'+message.id).changes&&reactionInbox.length<15)
        reactionInbox.push({sticker:message.sticker});
    }catch{}
  });
  socket.addEventListener('error',()=>socket.close());
  socket.addEventListener('close',()=>{
    clearTimeout(opening);
    if(connection!==socket)return;
    if(setting.get('shared')?.value===code)workspaceReconnect=true;
    stopPingConnection();
    reconnect=setTimeout(connectPings,4000);
  });
}
function sendPing(sticker){
  if(!joined)return Promise.resolve(false);
  const ref='ping-'+ ++nextRef;
  return new Promise(resolve=>{
    const timeout=setTimeout(()=>finish(false),5000);
    const finish=ok=>{clearTimeout(timeout);replies.delete(ref);resolve(ok);};
    replies.set(ref,finish);
    try {
      sendFrame(connection,roomFor(pair),'broadcast',{type:'broadcast',event:'ping',
        payload:seal({device:deskId,id:crypto.randomUUID(),sticker,at:Date.now()},pair,'ping')},ref);
    } catch {finish(false);}
  });
}
function setPair(code){
  stopPingConnection();
  reactionInbox.length=0;
  pair=code;setSetting.run('pair',pair);connectPings();
}
function workspaceIsValid(state){
  return state?.schema===1&&arrays.every(key=>Array.isArray(state[key]))&&state.settings&&typeof state.settings==='object';
}
async function sharedRequest(code,operation,version=null,state=null){
  if(!source)throw new Error('This copy needs its Supabase connection file.');
  const endpoint=new URL('/rest/v1/rpc/meowsheet_desktop_workspace',source.url);
  const response=await fetch(endpoint,{method:'POST',headers:{apikey:source.key,'Content-Type':'application/json'},
    body:JSON.stringify({p_access:keyFor(code,'access').toString('hex'),p_operation:operation,p_revision:version,
      p_snapshot:state?seal(state,code,'workspace'):null}),redirect:'error',signal:AbortSignal.timeout(8500)});
  if(response.status===404||response.status===401||response.status===403)
    throw new Error('The Supabase shared-workspace migration still needs to be applied.');
  if(!response.ok)throw new Error('Supabase shared workspace returned HTTP '+response.status+'.');
  const result=await response.json();
  if(result.error)return result;
  if(!Number.isSafeInteger(result.version))throw new Error('Shared workspace returned an invalid version.');
  if(result.snapshot){
    result.state=unseal(result.snapshot,code,'workspace');
    if(!workspaceIsValid(result.state))throw new Error('Shared workspace returned invalid data.');
  }
  return result;
}
function sharedCache(){return JSON.parse(setting.get('shared-cache')?.value||'null');}
function cacheShared(version,state){
  const previous=sharedCache();
  if(!previous||previous.version<=version)setSetting.run('shared-cache',JSON.stringify({version,state}));
}
function portalDocuments(state){
  const clients=new Map(state.clients.map(c=>[c.id,c.name]));
  const documents=new Map(state.groups.map(g=>[g.id,{
    company:state.settings.business||'Get It Rendered',client:clients.get(g.client)||'Client',project:g.name,rows:[]
  }]));
  for(const row of state.items){
    const document=documents.get(row.group);
    if(!document)continue;
    document.rows.push({id:row.id,date:row.date,service:row.service,qty:Number(row.qty)||0,
      status:row.status,remarks:row.remarks??''});
  }
  return documents;
}
let portalReady;
async function portalOwner(code,action,data){
  const response=await fetch(new URL('/rest/v1/rpc/meowsheet_portal_owner',source.url),{
    method:'POST',headers:{apikey:source.key,'Content-Type':'application/json'},
    body:JSON.stringify({p_access:keyFor(code,'access').toString('hex'),p_action:action,p_data:data}),
    redirect:'error',signal:AbortSignal.timeout(8500)
  });
  if(response.status===404){portalReady=false;throw new Error('Install the client portal SQL in your Supabase project first.');}
  if(!response.ok)throw new Error('Could not reach the client portal.');
  const result=await response.json();
  portalReady=true;
  if(result.error)throw new Error(result.error==='stale'?'Sync the shared workspace before publishing.':'The client portal could not apply this change.');
  return result;
}
const pendingPortals=new Map();
let portalSending=false, portalRetry=0, portalFailures=0;
function syncPortals(code,revision,previous,next){
  if(!previous||portalReady===false)return;
  const before=portalDocuments(previous), after=portalDocuments(next);
  for(const group of new Set([...before.keys(),...after.keys()])){
    const document=after.get(group)??null;
    if(JSON.stringify(before.get(group))!==JSON.stringify(document))pendingPortals.set(group,{code,revision,group,document});
  }
  if(pendingPortals.size){portalFailures=0;flushPortalChanges();}
}
async function flushPortalChanges(){
  if(portalSending||!pendingPortals.size)return;
  clearTimeout(portalRetry);
  portalSending=true;
  try{
    while(pendingPortals.size){
      const first=pendingPortals.values().next().value;
      if(setting.get('shared')?.value!==first.code){pendingPortals.delete(first.group);continue;}
      const entries=[...pendingPortals.values()].filter(item=>item.code===first.code&&item.revision===first.revision);
      let batch=[];
      const send=async()=>{
        await portalOwner(first.code,'sync',{revision:first.revision,projects:batch.map(({group,document})=>({group,document}))});
        for(const item of batch)if(pendingPortals.get(item.group)===item)pendingPortals.delete(item.group);
      };
      let bytes=0;
      for(const entry of entries){
        const size=Buffer.byteLength(JSON.stringify(entry));
        if(bytes+size>950000&&batch.length){await send();batch=[];bytes=0;}
        batch.push(entry);bytes+=size;
      }
      if(batch.length)await send();
    }
    portalFailures=0;
  }catch{
    if(portalReady===false)pendingPortals.clear();
    else if(++portalFailures<=3)portalRetry=setTimeout(flushPortalChanges,2000*2**(portalFailures-1));
  }finally{portalSending=false;}
}
const portalToken=(code,id)=>keyFor(code,'client-portal:view:'+id).subarray(0,16).toString('base64url');
async function managePortal(req,res){
  const code=setting.get('shared')?.value, cache=sharedCache();
  if(!source||!code||!cache)return json(res,409,{error:'Open the shared workspace before publishing a group.'});
  const {action,group,heading,origin}=await getBody(req,8000);
  if(!['status','publish','unpublish','clear_media'].includes(action)||typeof group!=='string')
    return json(res,400,{error:'Invalid portal request.'});
  const document=portalDocuments(cache.state).get(group);
  if(!document)return json(res,404,{error:'This project group is unavailable.'});
  const id=crypto.randomUUID();
  const data={group};
  if(action==='publish'){
    if(typeof heading!=='string'||!heading.trim()||heading.trim().length>40)
      return json(res,400,{error:'Enter a column heading up to 40 characters.'});
    let target;
    try{target=new URL(origin);}catch{}
    if(!target||target.protocol!=='https:'||target.username||target.password||target.origin!==origin)
      return json(res,400,{error:'Enter the HTTPS address of the Vercel portal.'});
    const hash=crypto.createHash('sha256').update(portalToken(code,id)).digest('hex');
    Object.assign(data,{heading:heading.trim(),origin,id,hash,studioHash:crypto.randomBytes(32).toString('hex'),revision:cache.version,document});
  }
  const result=await portalOwner(code,action,data);
  if(action==='publish')setSetting.run('client-portal-origin',origin);
  if(result.active)result.token=portalToken(code,result.id);
  const defaultOrigin=new URL(source.url).hostname==='vlalwufschcbfvozcseb.supabase.co'
    ? 'https://gir-client-viewer.vercel.app':undefined;
  return json(res,200,{...result,origin:result.origin||setting.get('client-portal-origin')?.value||defaultOrigin,project:document});
}
let workspaceModeChanging=false, activeWorkspaceWrites=0;
function captureDailyBackup(){
  const code=setting.get('shared')?.value;
  if(code)return;
  const row=read.get();
  saveBackup('local',row.version,row.body);
}
captureDailyBackup();
setInterval(captureDailyBackup,300000).unref();
function equal(value, key) {
  const a=Buffer.from(value || ''), b=Buffer.from(key);
  return a.length===b.length && crypto.timingSafeEqual(a,b);
}
function json(res, code, body) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
}
async function getBody(req, limit=16*1024*1024) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('A JSON request is required.');
  let size=0;
  const chunks=[];
  for await (const chunk of req) {
    size += chunk.length;
    if (size>limit) throw new Error('Request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
const runPdfBrowser=promisify(execFile);
let exportingInvoice=false;
async function invoicePdf(req,res){
  const {document}=await getBody(req,4*1024*1024);
  if(typeof document!=='string'||!document.startsWith('<article class="invoice-sheet">'))
    return json(res,400,{error:'Invalid invoice document.'});
  if(exportingInvoice)return json(res,409,{error:'Wait for the current invoice download to finish.'});
  const browser=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean)
    .flatMap(root=>['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(file=>path.join(root,file)))
    .find(file=>fs.existsSync(file));
  if(!browser)return json(res,503,{error:'Install Microsoft Edge or Google Chrome to download invoice PDFs.'});
  exportingInvoice=true;
  let folder;
  try{
    folder=await fs.promises.mkdtemp(path.join(directory,'invoice-pdf-'));
    const html=path.join(folder,'invoice.html'), pdf=path.join(folder,'invoice.pdf');
    const css=await fs.promises.readFile(path.join(__dirname,'style.css'),'utf8');
    await fs.promises.writeFile(html,'<!doctype html><html lang="en" class="invoice-export"><meta charset="utf-8">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'">'+
      '<title>Get It Rendered</title><style>'+css+'</style><body>'+document+'</body></html>');
    await runPdfBrowser(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run',
      '--no-pdf-header-footer','--user-data-dir='+path.join(folder,'profile'),'--print-to-pdf='+pdf,pathToFileURL(html).href],
      {windowsHide:true,timeout:30000});
    const file=await fs.promises.readFile(pdf);
    if(file.subarray(0,5).toString()!=='%PDF-')throw new Error('Invalid PDF.');
    res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store'});
    res.end(file);
  }catch{
    if(!res.headersSent)return json(res,503,{error:'Could not create the invoice PDF. Please try again.'});
    res.end();
  }finally{
    exportingInvoice=false;
    if(folder)await fs.promises.rm(folder,{recursive:true,force:true,maxRetries:5}).catch(()=>{});
  }
}
async function readSupabase(req,res){
  if(!source)return json(res,404,{error:'This installation has no Supabase read-only connection configured.'});
  const {table,token}=await getBody(req,12000);
  if(!sourceTables.includes(table))return json(res,400,{error:'Select one of the existing MeowSheet tables.'});
  if(token && !/^[a-zA-Z0-9_.-]{20,8192}$/.test(token))return json(res,400,{error:'Enter a valid user access token.'});
  const headers={apikey:source.key,Prefer:'count=exact'};
  if(token)headers.Authorization='Bearer '+token;
  const result=await fetch(new URL('/rest/v1/'+table+'?select=*&limit=25',source.url),
    {method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!result.ok) {
    if(result.status===401 || result.status===403)return json(res,result.status,{error:'Supabase denied this read. Check the user access token and workspace permissions.'});
    return json(res,result.status,{error:'Supabase returned HTTP '+result.status+' when reading this table.'});
  }
  const rows=await result.json();
  const count=result.headers.get('content-range')?.split('/').pop();
  return json(res,200,{rows,count:count && /^\d+$/.test(count)?Number(count):null});
}
function reminderAlerts(){
  const workspace=(setting.get('shared')&&sharedCache()?.state)||JSON.parse(read.get().body);
  if(workspace.settings.desktopAlerts===false)return [];
  const now=Date.now();
  const alerts=[];
  for(const notice of workspace.notices) {
    if(notice.status==='Completed')continue;
    const due=new Date(notice.date+'T'+String(notice.time||'00:00').slice(0,5)+':00+05:30').getTime();
    const time=due-now;
    if(!Number.isFinite(time)||time>30*60000)continue;
    const stage=time<=0?'overdue':'soon';
    const key=['notice',notice.id,due,stage].join(':');
    if(claimAlert.run(key).changes)alerts.push({title:notice.title,stage,minutes:Math.max(1,Math.ceil(time/60000))});
  }
  return alerts;
}
function reactionOverlay(res,sticker){
  const title=String(sticker.title).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>MeowSheet Cat Ping</title><link rel="stylesheet" href="/style.css"><body class="reaction-overlay">'+
    '<div><strong>Cat Reaction Ping</strong><span>'+title+'</span><img alt="" src="/stickers/'+sticker.id+'.webp"></div></body></html>');
}
const server=http.createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'");
  try {
    const url=new URL(req.url,'http://localhost');
    if (req.headers.host!=='127.0.0.1:'+port)return json(res,403,{error:'Invalid desktop host.'});
    if (req.method==='GET' && url.pathname==='/' && equal(url.searchParams.get('launch'),localKey)) {
      res.writeHead(303,{'Set-Cookie':'meowsheet='+localKey+'; Path=/; HttpOnly; SameSite=Strict','Location':'/'});
      return res.end();
    }
    if (!equal((req.headers.cookie||'').match(/(?:^|;\s*)meowsheet=([a-f\d]+)/)?.[1],localKey))
      return json(res,401,{error:'Open MeowSheet from its Windows launcher.'});
    if(req.method!=='GET' && req.headers.origin && req.headers.origin!=='http://127.0.0.1:'+port)
      return json(res,403,{error:'Invalid desktop origin.'});
    if(req.method==='POST'&&url.pathname==='/api/invoice-pdf')return await invoicePdf(req,res);
    if(req.method==='POST'&&url.pathname==='/api/client-portal')return await managePortal(req,res);
    if(req.method==='POST'&&url.pathname==='/api/launcher/install'){
      if(installingLauncher)return json(res,409,{error:'The launcher update is already running.'});
      installingLauncher=true;
      try{
        const installed=await updates.installLauncher(packaged);
        launcherRestartReady=true;
        return json(res,200,{installed});
      }
      finally{installingLauncher=false;}
    }
    if(req.method==='POST'&&url.pathname==='/api/launcher/restart'){
      if(!launcherRestartReady||activeWorkspaceWrites)return json(res,409,{error:'Finish installing the launcher and saving your workspace before restarting.'});
      launcherRestartReady=false;
      try{
        db.exec('PRAGMA wal_checkpoint(PASSIVE);');
        await updates.restartLauncher(packaged);
        return json(res,200,{restarting:true});
      }catch(error){launcherRestartReady=true;throw error;}
    }
    if(url.pathname==='/api/workspace/events'&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      res.write(': connected\n\n');
      workspaceStreams.add(res);
      res.on('close',()=>workspaceStreams.delete(res));
      return;
    }
    if(url.pathname==='/api/workspace' && req.method==='GET') {
      const code=setting.get('shared')?.value;
      if(code){
        const cached=sharedCache();
        try{
          const remote=await sharedRequest(code,'read',cached?.version);
          if(setting.get('shared')?.value!==code)return json(res,409,{error:'The shared workspace changed. Try again.'});
          if(remote.conditional===true&&cached&&remote.version===cached.version){
            addRecoveredInvoices(cached.state);
            saveBackup(backupScope(code),cached.version,JSON.stringify(cached.state));
            return json(res,200,{...cached,mode:'shared',conditional:true});
          }
          if(!remote.state)throw new Error('Could not read the shared workspace.');
          addRecoveredInvoices(remote.state);
          cacheShared(remote.version,remote.state);
          saveBackup(backupScope(code),remote.version,JSON.stringify(remote.state));
          return json(res,200,{version:remote.version,state:remote.state,mode:'shared',conditional:remote.conditional===true});
        }catch(error){
          const fallback=setting.get('shared')?.value===code?sharedCache():null;
          if(!fallback)throw error;
          return json(res,200,{...fallback,mode:'shared-offline'});
        }
      }
      const row=read.get();
      saveBackup('local',row.version,row.body);
      return json(res,200,{version:row.version,state:addRecoveredInvoices(JSON.parse(row.body)),mode:'local'});
    }
    if(url.pathname==='/api/workspace' && req.method==='PUT') {
      const payload=await getBody(req);
      if (!Number.isSafeInteger(payload.version) || !workspaceIsValid(payload.state) || !['local','shared'].includes(payload.mode||'local'))
        return json(res,400,{error:'Invalid workspace data.'});
      const code=setting.get('shared')?.value;
      if(workspaceModeChanging||(payload.mode||'local')!==(code?'shared':'local'))
        return json(res,409,{error:'The workspace changed. Refresh before editing.'});
      if(code){
        activeWorkspaceWrites++;
        try{
          const previous=sharedCache()?.state;
          const remote=await sharedRequest(code,'write',payload.version,payload.state);
          if(remote.error)return json(res,409,{error:'A newer shared copy is available. Refresh and apply your change again.'});
          cacheShared(remote.version,payload.state);
          publishWorkspaceSave(code,remote.version);
          syncPortals(code,remote.version,previous,payload.state);
          return json(res,200,{version:remote.version});
        }finally{activeWorkspaceWrites--;}
      }
      captureDailyBackup();
      if(!save.run(JSON.stringify(payload.state),payload.version).changes)
        return json(res,409,{error:'Another window saved a newer copy. Reload the local workspace and review your edit.'});
      return json(res,200,{version:payload.version+1});
    }
    if(url.pathname==='/api/backups' && req.method==='GET'){
      return json(res,200,{backups:listBackups.all(backupScope(setting.get('shared')?.value))});
    }
    if(url.pathname==='/api/backups/restore' && req.method==='POST'){
      const {id,version,mode}=await getBody(req,1000);
      if(typeof id!=='string'||!Number.isSafeInteger(version))return json(res,400,{error:'Invalid backup request.'});
      const code=setting.get('shared')?.value;
      if(workspaceModeChanging||activeWorkspaceWrites||mode!==(code?'shared':'local'))
        return json(res,409,{error:'The workspace changed. Refresh before restoring.'});
      const scope=backupScope(code), snapshot=readBackup.get(scope,id);
      if(!snapshot)return json(res,404,{error:'This backup is unavailable.'});
      const restored=JSON.parse(snapshot.body);
      if(!workspaceIsValid(restored))return json(res,400,{error:'This backup contains invalid workspace data.'});
      workspaceModeChanging=true;
      try{
        const current=code?await sharedRequest(code,'read'):read.get();
        if(current.version!==version)return json(res,409,{error:'A newer workspace is available. Refresh and review it before restoring.'});
        saveBackup(scope,version,code?JSON.stringify(current.state):current.body,'before-restore');
        if(code){
          const remote=await sharedRequest(code,'write',version,restored);
          if(remote.error)return json(res,409,{error:'The shared workspace changed during restore. Refresh and try again.'});
          cacheShared(remote.version,restored);
          publishWorkspaceSave(code,remote.version);
          syncPortals(code,remote.version,current.state,restored);
          return json(res,200,{version:remote.version});
        }
        save.run(snapshot.body,version);
        return json(res,200,{version:version+1});
      }finally{workspaceModeChanging=false;}
    }
    if(url.pathname==='/api/supabase' && req.method==='GET')return json(res,200,{url:source?.url||'',tables:sourceTables});
    if(url.pathname==='/api/supabase/read' && req.method==='POST')return await readSupabase(req,res);
    if(url.pathname==='/api/team' && req.method==='GET')
      return json(res,200,{configured:!!source,code:pair,connected:joined,peerOnline:Date.now()-peerAt<50000,
        shared:!!setting.get('shared'),provisioningHash:pair?
          crypto.createHash('sha256').update(keyFor(pair,'access')).digest('hex'):null});
    if(url.pathname==='/api/team' && req.method==='POST') {
      const {action,code}=await getBody(req,1000);
      if(!source)return json(res,503,{error:'Install the configured Windows package to connect to Supabase.'});
      if(action==='generate'||action==='pair'){
        if(setting.get('shared')||workspaceModeChanging)return json(res,409,{error:'Disconnect shared editing before changing the pairing code.'});
        if(action==='pair'&&(typeof code!=='string'||!pairPattern.test(code)))return json(res,400,{error:'Enter the full pairing code.'});
        if(action==='generate'&&pair)return json(res,200,{code:pair});
        setPair(action==='generate'?crypto.randomBytes(32).toString('hex'):code);
        return json(res,200,{code:pair});
      }
      if(workspaceModeChanging||activeWorkspaceWrites)return json(res,409,{error:'Wait for the current workspace change to finish.'});
      workspaceModeChanging=true;
      try{
        if(action==='disconnect'){
          dropSetting.run('shared');dropSetting.run('shared-cache');
          return json(res,200,{shared:false});
        }
        const joining=action==='join';
        if(joining&&(typeof code!=='string'||!pairPattern.test(code)))return json(res,400,{error:'Enter the full workspace code.'});
        if(joining&&setting.get('shared')?.value&&code!==pair)
          return json(res,409,{error:'Switch to your local worksheet before joining a different workspace.'});
        const secret=joining?code:pair;
        if(!['connect','initialize','join'].includes(action)||!secret)return json(res,400,{error:'Enter a workspace code first.'});
        let remote=await sharedRequest(secret,'read');
        if(remote.error==='empty'&&action==='initialize')
          remote=await sharedRequest(secret,'initialize',0,addRecoveredInvoices(JSON.parse(read.get().body)));
        if(remote.error==='empty')return json(res,409,{error:'Ask your teammate to copy their workspace code first.'});
        if(!remote.state)return json(res,409,{error:joining?'This code has no shared workspace. Check the code with your teammate.':
          'Register this code in Supabase first. Open Workspace setup to copy the setup line.'});
        if(joining&&pair!==secret)setPair(secret);
        cacheShared(remote.version,remote.state);setSetting.run('shared',secret);
        return json(res,200,{shared:true});
      }finally{workspaceModeChanging=false;}
    }
    if(url.pathname==='/api/reactions' && req.method==='GET')return json(res,200,reactionLibrary);
    if(url.pathname==='/api/reactions/send' && req.method==='POST') {
      const {sticker}=await getBody(req,1000);
      if(!stickers.has(sticker))return json(res,400,{error:'Choose a sticker from the library.'});
      if(!joined)return json(res,503,{error:'Pair your PCs and wait for the ping connection.'});
      if(Date.now()-peerAt>=50000)return json(res,409,{error:'Your teammate is offline. Keep MeowSheet running in their tray.'});
      if(Date.now()-lastPing<1000)return json(res,429,{error:'Wait a moment before sending another ping.'});
      lastPing=Date.now();
      if(!await sendPing(sticker))return json(res,503,{error:'The ping was not accepted by Supabase. Try again.'});
      return json(res,200,{sent:true});
    }
    if(url.pathname==='/api/reactions/inbox' && req.method==='POST')return json(res,200,{ping:reactionInbox.shift()||null});
    if(req.method==='GET' && url.pathname==='/reactions/overlay') {
      const sticker=stickers.get(url.searchParams.get('sticker'));
      if(sticker)return reactionOverlay(res,sticker);
    }
    if(req.method==='GET' && url.pathname.startsWith('/stickers/')) {
      const id=/^\/stickers\/([a-z-]+)\.webp$/.exec(url.pathname)?.[1];
      if(stickers.has(id)) {
        res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, max-age=86400'});
        return res.end(fs.readFileSync(path.join(stickerDirectory,id+'.webp')));
      }
    }
    if(req.method==='GET' && url.pathname==='/logo.png' && fs.existsSync(logo)) {
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});
      return res.end(fs.readFileSync(logo));
    }
    if(url.pathname==='/api/notifications/reminders' && req.method==='POST')return json(res,200,{alerts:reminderAlerts()});
    if(url.pathname==='/api/notifications/update' && req.method==='POST') {
      const {version:next}=await getBody(req,1000);
      const enabled=JSON.parse(read.get().body).settings.desktopAlerts!==false;
      const notify=enabled&&updates.isVersion(next)&&updates.compare(next,version)>0&&!!claimAlert.run('release:'+next).changes;
      return json(res,200,{notify});
    }
    if(url.pathname==='/api/updates' && req.method==='GET')return json(res,200,{version,pending:updates.pending(directory,version),...progress});
    if(url.pathname==='/api/updates/check' && req.method==='POST')return json(res,200,await updates.check(version));
    if(url.pathname==='/api/updates/install' && req.method==='POST') {
      if(installing)return json(res,409,{error:'An update is already downloading.'});
      installing=true;
      try {
        const update=await updates.check(version);
        if(!update.available)return json(res,409,{error:'MeowSheet is already up to date.'});
        progress={received:0,total:update.size};
        await updates.install(update,directory,fetch,(received,total)=>{progress={received,total};},true);
        return json(res,200,{version:update.version});
      } finally { installing=false; }
    }
    if(url.pathname==='/api/updates/restart' && req.method==='POST') {
      db.exec('PRAGMA wal_checkpoint(PASSIVE);');
      const next=updates.activate(directory,version);
      res.once('finish',()=>console.log('RESTART'));
      return json(res,200,{version:next});
    }
    if(req.method==='GET' && files.has(url.pathname)) {
      const [file,type]=files.get(url.pathname);
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
      return res.end(fs.readFileSync(path.join(__dirname,file)));
    }
    return json(res,404,{error:'Route not found.'});
  } catch(error) {
    if (!res.headersSent) json(res,503,{error:error.message==='fetch failed'?
      (req.url.startsWith('/api/updates/')?'GitHub could not be reached. Try checking for updates again.':'Supabase could not be reached from this computer.'):error.message});
    else res.end();
  }
});
server.listen(port,'127.0.0.1',()=>console.log('READY'));
connectPings();
