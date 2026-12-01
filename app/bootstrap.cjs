const fs = require('node:fs');
const path = require('node:path');
const { isVersion, compare, payloadFiles } = require('./update.cjs');
const bundled = require('./version.json').version;
const directory = process.env.MEOWSHEET_DATA || path.join(process.env.LOCALAPPDATA, 'MeowSheet');
const marker = path.join(directory,'updates','active');
let active = __dirname;
if (fs.existsSync(marker) && !process.env.MEOWSHEET_BOOTSTRAP_SAFE) {
  const version = fs.readFileSync(marker,'utf8').trim();
  if (isVersion(version) && compare(version,bundled)>0) {
    const candidate = path.join(directory,'updates',version);
    if (payloadFiles.every(name=>fs.existsSync(path.join(candidate,name)))) active=candidate;
  }
}
process.env.MEOWSHEET_PACKAGE_APP = __dirname;
try {
  require(path.join(active,'server.cjs'));
} catch (error) {
  if (active===__dirname) throw error;
  console.error('Could not start the downloaded update: '+error.message);
  fs.rmSync(marker,{force:true});
  require('./server.cjs');
}
