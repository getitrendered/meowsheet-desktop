const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const repository = 'getitrendered/meowsheet-desktop';
const assetName = 'MeowSheet-Update.json';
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

async function install(update, directory, request=fetch, onProgress=()=>{}, staged=false) {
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
  const payload=JSON.parse(Buffer.concat(parts).toString('utf8'));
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

module.exports={check,install,pending,activate,payloadFiles,isVersion,compare};
