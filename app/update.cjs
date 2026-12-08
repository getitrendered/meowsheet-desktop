const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {setTimeout:delay} = require('node:timers/promises');

const repository = 'getitrendered/meowsheet-desktop';
const assetName = 'MeowSheet-Update.json';
const launcherTag = 'v1.0.31';
const launcherName = 'MeowSheet-Launcher.exe';
const releaseRoot = 'https://github.com/' + repository + '/releases/download/';
const payloadFiles = ['billing.js','events.js','index.html','operations.js','server.cjs','studio.js','style.css','update.cjs','version.json'];
const maxBytes = 4 * 1024 * 1024;
const isVersion = value => typeof value === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);

function compare(a,b) {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  return left[0]-right[0] || left[1]-right[1] || left[2]-right[2];
}

async function check(current, request=fetch) {
  const response = await request('https://api.github.com/repos/'+repository+'/releases/latest',
    {headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('GitHub update check returned HTTP '+response.status+'.');
  const release = await response.json();
  const version = release.tag_name?.slice(1);
  if (!isVersion(version) || release.tag_name !== 'v'+version || release.draft || release.prerelease)
    throw new Error('GitHub returned an invalid release version.');
  if (compare(version,current)<=0) return {current,version,available:false};
  const asset = release.assets?.find(a=>a.name===assetName);
  const url = releaseRoot+release.tag_name+'/'+assetName;
  if (!asset || asset.browser_download_url!==url || !Number.isSafeInteger(asset.size) ||
      asset.size<1 || asset.size>maxBytes || !/^sha256:[a-f\d]{64}$/.test(asset.digest))
    throw new Error('The release is missing a verified update asset.');
  return {current,version,available:true,url,size:asset.size,digest:asset.digest.slice(7),
    notes:typeof release.body==='string'?release.body.slice(0,18000):''};
}

async function downloadVerified(update,request,onProgress=()=>{}){
  const response = await request(update.url,{signal:AbortSignal.timeout(20000)});
  if (!response.ok || !response.body) throw new Error('GitHub update download failed.');
  const hash = crypto.createHash('sha256');
  const parts=[];
  let length=0;
  for await (const part of response.body) {
    length+=part.length;
    if (length>update.size || length>maxBytes) throw new Error('Update download exceeds its advertised size.');
    hash.update(part);parts.push(part);
    onProgress(length,update.size);
  }
  if (length!==update.size || hash.digest('hex')!==update.digest) throw new Error('The downloaded update failed verification.');
  return Buffer.concat(parts);
}

async function install(update, directory, request=fetch, onProgress=()=>{}, staged=false) {
  const payload=JSON.parse((await downloadVerified(update,request,onProgress)).toString('utf8'));
  if (payload.version!==update.version || !payload.files || Object.keys(payload.files).length!==payloadFiles.length ||
      !payloadFiles.every(name=>typeof payload.files[name]==='string') ||
      JSON.parse(payload.files['version.json']).version!==update.version)
    throw new Error('The downloaded update contains unexpected files.');
  const releases=path.join(directory,'updates');
  fs.mkdirSync(releases,{recursive:true});
  const target=path.join(releases,update.version);
  const stage=fs.mkdtempSync(path.join(releases,'.stage-'));
  try {
    for(const name of payloadFiles)fs.writeFileSync(path.join(stage,name),payload.files[name],{encoding:'utf8',flag:'wx'});
    try { fs.renameSync(stage,target); }
    catch(error) {
      if (!fs.existsSync(target) || !payloadFiles.every(name=>{
        const existing=path.join(target,name);
        return fs.existsSync(existing)&&fs.readFileSync(existing,'utf8')===payload.files[name];
      })) throw error;
    }
    writeReleaseMarker(releases,staged?'pending':'active',update.version);
  } finally {
    for (const name of payloadFiles) fs.rmSync(path.join(stage,name),{force:true});
    if (fs.existsSync(stage))fs.rmdirSync(stage);
  }
}

async function replaceWindowsLauncher(staged,target,backup){
  if(process.platform!=='win32')throw new Error('Launcher updates are supported on Windows.');
  const powershell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  await promisify(execFile)(powershell,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; [IO.File]::Replace($env:MEOWSHEET_NEW_LAUNCHER,$env:MEOWSHEET_ACTIVE_LAUNCHER,$env:MEOWSHEET_PREVIOUS_LAUNCHER)"],
    {windowsHide:true,timeout:12000,env:{...process.env,MEOWSHEET_NEW_LAUNCHER:staged,
      MEOWSHEET_ACTIVE_LAUNCHER:target,MEOWSHEET_PREVIOUS_LAUNCHER:backup}});
}

async function restartLauncher(packaged){
  if(process.platform!=='win32')throw new Error('Launcher restart is supported on Windows.');
  const target=path.join(path.dirname(packaged),'MeowSheet.exe');
  const powershell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const signal=path.join(os.tmpdir(),'meowsheet-restart-'+crypto.randomUUID());
  // Give the helper its own Windows console so it stays alive after the app closes this bridge.
  const command=`
    $ErrorActionPreference = 'Stop'
    $launcher = Get-Process -Id ([int]$env:MEOWSHEET_LAUNCHER_PID)
    $target = $env:MEOWSHEET_ACTIVE_LAUNCHER
    $previous = [regex]::Escape($target) + '\\.before-launcher-[a-f0-9-]{36}$'
    if (($launcher.Path -ine $target -and $launcher.Path -notmatch ('^' + $previous)) -or
        $launcher.MainWindowHandle -eq 0 -or -not [IO.File]::Exists($target)) { exit 1 }
    [IO.File]::WriteAllText($env:MEOWSHEET_RESTART_SIGNAL,'ready')
    Start-Sleep -Milliseconds 850
    if ($launcher.CloseMainWindow() -and $launcher.WaitForExit(12000)) {
      [Diagnostics.Process]::Start($target) | Out-Null
    }
  `;
  const encoded=Buffer.from(command,'utf16le').toString('base64');
  try{
    await promisify(execFile)(powershell,['-NoProfile','-NonInteractive','-Command',
      "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:MEOWSHEET_RESTART_POWERSHELL -ArgumentList ('-NoProfile','-NonInteractive','-EncodedCommand',$env:MEOWSHEET_RESTART_SCRIPT) -WindowStyle Hidden"],
      {windowsHide:true,timeout:5000,env:{...process.env,MEOWSHEET_RESTART_POWERSHELL:powershell,
        MEOWSHEET_RESTART_SCRIPT:encoded,MEOWSHEET_RESTART_SIGNAL:signal,
        MEOWSHEET_LAUNCHER_PID:String(process.ppid),MEOWSHEET_ACTIVE_LAUNCHER:target}});
    for(let attempt=0;attempt<50;attempt++){
      if(fs.existsSync(signal))return;
      await delay(100);
    }
    throw new Error('The launcher did not accept the restart.');
  }catch{
    throw new Error('MeowSheet could not start the Windows launcher restart.');
  }finally{fs.rmSync(signal,{force:true});}
}

async function installLauncher(packaged,request=fetch,replace=replaceWindowsLauncher){
  if(path.basename(packaged).toLowerCase()!=='app'||!fs.existsSync(path.join(packaged,'bootstrap.cjs')))
    throw new Error('Open the installed MeowSheet Windows app to update its launcher.');
  const target=path.join(path.dirname(packaged),'MeowSheet.exe');
  if(!fs.existsSync(target))throw new Error('The existing Windows launcher could not be located.');
  const capability=Buffer.from('desktopTabModeAvailable','utf16le');
  if(fs.readFileSync(target).includes(capability))return false;

  const url=releaseRoot+launcherTag+'/'+launcherName;
  const response=await request('https://api.github.com/repos/'+repository+'/releases/tags/'+launcherTag,
    {headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('GitHub could not provide the Windows launcher release.');
  const release=await response.json();
  const asset=release.assets?.find(item=>item.name===launcherName);
  if(release.tag_name!==launcherTag||release.draft||release.prerelease||!asset||asset.browser_download_url!==url||
     !Number.isSafeInteger(asset.size)||asset.size<1||asset.size>maxBytes||!/^sha256:[a-f\d]{64}$/.test(asset.digest))
    throw new Error('The release is missing a verified Windows launcher.');
  const bytes=await downloadVerified({url,size:asset.size,digest:asset.digest.slice(7)},request);
  if(bytes.subarray(0,2).toString()!=='MZ'||!bytes.includes(capability))throw new Error('Invalid MeowSheet launcher.');
  const suffix=crypto.randomUUID();
  const staged=target+'.next-'+suffix, backup=target+'.before-launcher-'+suffix;
  fs.writeFileSync(staged,bytes,{flag:'wx'});
  try{
    try{await replace(staged,target,backup);}
    catch{throw new Error('Windows could not replace the launcher. Open MeowSheet from a folder you can write to and try again.');}
    if(!fs.readFileSync(target).equals(bytes))throw new Error('The installed Windows launcher failed verification.');
    return true;
  }finally{fs.rmSync(staged,{force:true});}
}
function writeReleaseMarker(releases,name,version){
  const marker=path.join(releases,'.marker-'+crypto.randomUUID());
  try{
    fs.writeFileSync(marker,version,{flag:'wx'});
    fs.renameSync(marker,path.join(releases,name));
  }finally{fs.rmSync(marker,{force:true});}
}

function pending(directory,current){
  const marker=path.join(directory,'updates','pending');
  if(!fs.existsSync(marker))return null;
  const version=fs.readFileSync(marker,'utf8').trim();
  if(!isVersion(version)||compare(version,current)<=0)return null;
  return payloadFiles.every(name=>fs.existsSync(path.join(directory,'updates',version,name)))?version:null;
}
function activate(directory,current){
  const version=pending(directory,current);
  if(!version)throw new Error('Download the update before restarting.');
  const releases=path.join(directory,'updates');
  writeReleaseMarker(releases,'active',version);
  fs.rmSync(path.join(releases,'pending'),{force:true});
  return version;
}

module.exports={check,install,installLauncher,restartLauncher,pending,activate,payloadFiles,isVersion,compare};
