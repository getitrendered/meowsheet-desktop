const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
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
const config = path.join(packaged,'supabase.json');
const logo = path.join(packaged,'logo.png');
fs.mkdirSync(directory, {recursive:true});
const db = new DatabaseSync(path.join(directory,'studio.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, body TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS desktop_alerts (key TEXT PRIMARY KEY)');
db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 1, ?)').run(fs.existsSync(seed)?fs.readFileSync(seed,'utf8'):JSON.stringify(emptyWorkspace));
const read = db.prepare('SELECT version, body FROM workspace WHERE id=1');
const save = db.prepare('UPDATE workspace SET version=version+1, body=? WHERE id=1 AND version=?');
const claimAlert = db.prepare('INSERT OR IGNORE INTO desktop_alerts VALUES (?)');
const source = fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):null;
const stickerDirectory=path.join(packaged,'stickers');
const stickerManifest=path.join(stickerDirectory,'library.json');
const reactionLibrary=fs.existsSync(stickerManifest)?JSON.parse(fs.readFileSync(stickerManifest,'utf8')):{families:{},stickers:[]};
const stickers=new Map(reactionLibrary.stickers.filter(sticker=>/^[a-z-]+$/.test(sticker.id)).map(sticker=>[sticker.id,sticker]));
const reactionInbox=[];
const sourceTables = ['workspaces','clients','work_items','project_groups','deal_groups','payment_receipts','invoices'];
let installing = false;
let progress = {received:0,total:0};
const files = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ...['studio','operations','billing','events'].map(n=>['/'+n+'.js',[n+'.js','text/javascript; charset=utf-8']])
]);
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
  const workspace=JSON.parse(read.get().body);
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
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'");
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
    if(url.pathname==='/api/workspace' && req.method==='GET') {
      const row=read.get();
      return json(res,200,{version:row.version,state:JSON.parse(row.body),mode:'local'});
    }
    if(url.pathname==='/api/workspace' && req.method==='PUT') {
      const payload=await getBody(req);
      if (!Number.isSafeInteger(payload.version) || payload.state?.schema!==1 || !arrays.every(key=>Array.isArray(payload.state[key])) || !payload.state.settings)
        return json(res,400,{error:'Invalid workspace data.'});
      if(!save.run(JSON.stringify(payload.state),payload.version).changes)
        return json(res,409,{error:'Another window saved a newer copy. Reload the local workspace and review your edit.'});
      return json(res,200,{version:payload.version+1});
    }
    if(url.pathname==='/api/supabase' && req.method==='GET')return json(res,200,{url:source?.url||'',tables:sourceTables});
    if(url.pathname==='/api/supabase/read' && req.method==='POST')return await readSupabase(req,res);
    if(url.pathname==='/api/reactions' && req.method==='GET')return json(res,200,reactionLibrary);
    if(url.pathname==='/api/reactions/test' && req.method==='POST') {
      const {sticker,desktop}=await getBody(req,1000);
      if(!stickers.has(sticker))return json(res,400,{error:'Choose a sticker from the library.'});
      if(reactionInbox.length>=10)return json(res,429,{error:'Wait for the current ping previews to finish.'});
      reactionInbox.push({sticker,desktop:desktop===true});
      return json(res,200,{queued:true});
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
