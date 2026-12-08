const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { check, install, installLauncher, pending, activate, payloadFiles } = require('../app/update.cjs');

const version='1.0.10';
const url='https://github.com/getitrendered/meowsheet-desktop/releases/download/v'+version+'/MeowSheet-Update.json';
const files=Object.fromEntries(payloadFiles.map(name=>[name,name==='version.json'?JSON.stringify({version}):name]));
const bytes=Buffer.from(JSON.stringify({version,files}));
const digest=crypto.createHash('sha256').update(bytes).digest('hex');
const release={tag_name:'v'+version,body:'## Changes\n- Updated Groups',assets:[{name:'MeowSheet-Update.json',browser_download_url:url,size:bytes.length,digest:'sha256:'+digest}]};
const getRelease=async()=>Response.json(release);
const getPayload=async()=>new Response(bytes);

test('finds only a newer release from the new repository',async()=>{
  const update=await check('1.0.9',async endpoint=>{
    assert.equal(endpoint,'https://api.github.com/repos/getitrendered/meowsheet-desktop/releases/latest');
    return getRelease();
  });
  assert.equal(update.version,version);
  assert.equal(update.available,true);
  assert.match(update.notes,/Updated Groups/);
  assert.equal((await check('1.0.10',getRelease)).available,false);
  assert.equal((await check('1.1.0',getRelease)).available,false);
  await assert.rejects(check('1.0.0',async()=>Response.json({...release,assets:[]})),/missing a verified update/);
});

test('verifies the download, stages only app files, and preserves local data',async(t)=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'meowsheet-test-'));
  t.after(()=>{
    for(const name of payloadFiles)fs.rmSync(path.join(directory,'updates',version,name),{force:true});
    fs.rmSync(path.join(directory,'updates','active'),{force:true});
    fs.rmSync(path.join(directory,'updates','pending'),{force:true});
    if(fs.existsSync(path.join(directory,'updates',version)))fs.rmdirSync(path.join(directory,'updates',version));
    if(fs.existsSync(path.join(directory,'updates')))fs.rmdirSync(path.join(directory,'updates'));
    fs.rmSync(path.join(directory,'studio.sqlite'),{force:true});
    fs.rmdirSync(directory);
  });
  const database=path.join(directory,'studio.sqlite');
  fs.writeFileSync(database,'local workspace');
  const update=await check('1.0.0',getRelease);
  await assert.rejects(install({...update,digest:'0'.repeat(64)},directory,getPayload),/failed verification/);
  assert.equal(fs.existsSync(path.join(directory,'updates','active')),false);
  let downloaded=0;
  await install(update,directory,getPayload,(received,total)=>{downloaded=received;assert.equal(total,bytes.length);},true);
  assert.equal(downloaded,bytes.length);
  assert.equal(pending(directory,'1.0.0'),version);
  assert.equal(fs.existsSync(path.join(directory,'updates','active')),false);
  assert.equal(activate(directory,'1.0.0'),version);
  assert.equal(pending(directory,'1.0.0'),null);
  await install(update,directory,getPayload);
  assert.equal(fs.readFileSync(path.join(directory,'updates','active'),'utf8'),version);
  assert.deepEqual(fs.readdirSync(path.join(directory,'updates',version)).sort(),[...payloadFiles].sort());
  assert.equal(fs.readFileSync(database,'utf8'),'local workspace');
});

test('verifies the launcher before replacing it and preserves the installation',async(t)=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'meowsheet-launcher-test-'));
  const app=path.join(directory,'app'), launcher=path.join(directory,'MeowSheet.exe');
  const bootstrap=path.join(app,'bootstrap.cjs');
  fs.mkdirSync(app);fs.writeFileSync(bootstrap,'existing bootstrap');fs.writeFileSync(launcher,'old launcher');
  let backup;
  t.after(()=>{
    if(backup)fs.rmSync(backup,{force:true});
    fs.rmSync(launcher,{force:true});fs.rmSync(bootstrap,{force:true});
    fs.rmdirSync(app);fs.rmdirSync(directory);
  });
  const binary=Buffer.concat([Buffer.from('MZ'),Buffer.from('desktopTabModeAvailable','utf16le')]);
  const tag='v1.0.31', name='MeowSheet-Launcher.exe';
  const binaryUrl='https://github.com/getitrendered/meowsheet-desktop/releases/download/'+tag+'/'+name;
  const hash=crypto.createHash('sha256').update(binary).digest('hex');
  const mock=checksum=>async url=>{
    if(url===binaryUrl)return new Response(binary);
    assert.equal(url,'https://api.github.com/repos/getitrendered/meowsheet-desktop/releases/tags/'+tag);
    return Response.json({tag_name:tag,assets:[{name,browser_download_url:binaryUrl,size:binary.length,digest:'sha256:'+checksum}]});
  };
  const replace=async(staged,target,old)=>{
    assert.equal(target,launcher);
    backup=old;fs.renameSync(target,backup);fs.renameSync(staged,target);
  };
  await assert.rejects(installLauncher(app,mock('0'.repeat(64)),replace),/failed verification/);
  assert.equal(fs.readFileSync(launcher,'utf8'),'old launcher');
  assert.equal(await installLauncher(app,mock(hash),replace),true);
  assert.deepEqual(fs.readFileSync(launcher),binary);
  assert.equal(fs.readFileSync(backup,'utf8'),'old launcher');
  assert.equal(fs.readFileSync(bootstrap,'utf8'),'existing bootstrap');
  assert.equal(await installLauncher(app,()=>{throw Error('Unnecessary download');},replace),false);
});
