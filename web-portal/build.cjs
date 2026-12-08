const fs=require('node:fs');
const path=require('node:path');

const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||'https://vlalwufschcbfvozcseb.supabase.co');
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
function publishable(value){
  if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(value))return true;
  try{
    const payload=JSON.parse(Buffer.from(value.split('.')[1],'base64url'));
    return payload.role==='anon'&&payload.ref===url.hostname.split('.')[0];
  }catch{return false;}
}
if(url.protocol!=='https:'||url.username||url.password||url.hostname.split('.').slice(1).join('.')!=='supabase.co'||!publishable(key))
  throw new Error('Set the Supabase project URL and its publishable or legacy anon key.');
const destination=path.join(__dirname,'dist');
fs.mkdirSync(destination,{recursive:true});
for(const file of ['index.html','portal.js','portal.css'])fs.copyFileSync(path.join(__dirname,file),path.join(destination,file));
const index=path.join(destination,'index.html');
fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace('PORTAL_SUPABASE_ORIGIN',url.origin));
fs.writeFileSync(path.join(destination,'config.js'),'window.portalConfig='+JSON.stringify({url:url.origin,key})+';\n');
