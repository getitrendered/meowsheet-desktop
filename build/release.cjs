const fs = require('node:fs');
const path = require('node:path');
const { payloadFiles } = require('../app/update.cjs');
const root = path.resolve(__dirname,'..');
const version = require('../app/version.json').version;
if (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME!=='v'+version)
  throw new Error('Release tag and app version must match.');
const release = path.join(root,'release');
fs.mkdirSync(release,{recursive:true});
const files = Object.fromEntries(payloadFiles.map(name=>[name,fs.readFileSync(path.join(root,'app',name),'utf8')]));
fs.writeFileSync(path.join(release,'MeowSheet-Update.json'),JSON.stringify({version,files}));
console.log('Wrote verified-input update payload for v'+version);
