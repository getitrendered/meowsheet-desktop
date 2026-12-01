const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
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
fs.mkdirSync(directory, {recursive:true});
const db = new DatabaseSync(path.join(directory,'studio.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, body TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 1, ?)').run(fs.existsSync(seed)?fs.readFileSync(seed,'utf8'):JSON.stringify(emptyWorkspace));
const read = db.prepare('SELECT version, body FROM workspace WHERE id=1');
const save = db.prepare('UPDATE workspace SET version=version+1, body=? WHERE id=1 AND version=?');
const source = fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):null;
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
function applyDesktopCaption(){
  if(process.platform!=='win32'||!process.env.MEOWSHEET_PACKAGE_APP)return;
  const script=`
    $owner = Get-Process -Id ${process.ppid} -ErrorAction SilentlyContinue
    if ($owner.ProcessName -ne 'MeowSheet') { exit }
    $filter = "ParentProcessId=${process.ppid} AND Name='msedge.exe'"
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MeowSheetCaption {
  [DllImport("dwmapi.dll")]
  public static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
'@
    for ($i=0; $i -lt 26; $i++) {
      $candidate = Get-CimInstance Win32_Process -Filter $filter -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($candidate) {
        $edge = Get-Process -Id $candidate.ProcessId -ErrorAction SilentlyContinue
        if ($edge.MainWindowHandle) {
          $light=0; $background=0x00f8fbf8; $text=0x00374829
          [void][MeowSheetCaption]::DwmSetWindowAttribute($edge.MainWindowHandle,20,[ref]$light,4)
          [void][MeowSheetCaption]::DwmSetWindowAttribute($edge.MainWindowHandle,35,[ref]$background,4)
          [void][MeowSheetCaption]::DwmSetWindowAttribute($edge.MainWindowHandle,36,[ref]$text,4)
          break
        }
      }
      Start-Sleep -Milliseconds 250
    }`;
  const systemPowerShell=path.join(process.env.SystemRoot || 'C:/Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  execFile(systemPowerShell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],
    {windowsHide:true,timeout:12000},()=>{});
}
server.listen(port,'127.0.0.1',()=>{
  console.log('READY');
  applyDesktopCaption();
});
