/* Real PHP/PDO integration tests. Runs in a fresh private directory; never sends SMTP mail. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const php=process.env.ELEPHANT_PHP||(process.platform==='win32'?path.join(process.env.LOCALAPPDATA,'ElephantPanel/tools/php/php.exe'):'php');
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
function run(file,args=[],env={}){const r=cp.spawnSync(php,[path.join(root,'panel-backend',file),...args],{cwd:root,env:{...process.env,...env},encoding:'utf8'});assert.equal(r.status,0,r.stderr||r.stdout);return r.stdout;}
function client(base){const cookies=new Map();return async(action,method='GET',body,csrf,extra={})=>{const headers={...extra};if(cookies.size)headers.Cookie=[...cookies].map(([k,v])=>k+'='+v).join('; ');if(csrf)headers['X-CSRF-Token']=csrf;const form=body instanceof FormData;if(body&&!form)headers['Content-Type']='application/json';const response=await fetch(base+'/api.php?action='+action,{method,headers,...(body?{body:form?body:JSON.stringify(body)}:{})});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],at=pair.indexOf('=');cookies.set(pair.slice(0,at),pair.slice(at+1));}const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{}return {status:response.status,data,raw,headers:response.headers};};}
(async()=>{
 const port=await freePort(),base='http://127.0.0.1:'+port,privateDir=fs.mkdtempSync(path.join(os.tmpdir(),'elephant-backend-test-'));
 run('setup-local.php',[privateDir,String(port)]);const env={ELEPHANT_CONFIG:path.join(privateDir,'config.php')};const login=fs.readFileSync(path.join(privateDir,'local-login.txt'),'utf8'),password=login.match(/Password: (.+)/)[1];
 let serverLog='';const server=cp.spawn(php,['-d','upload_max_filesize=32M','-d','post_max_size=105M','-S','127.0.0.1:'+port,'-t',root,path.join(root,'panel-backend/local-router.php')],{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);

 try {
  for(let i=0;i<100;i++){try{await fetch(base+'/api.php?action=session');break;}catch{await new Promise(r=>setTimeout(r,80));}}
  const admin=client(base),visitor=client(base);let token=(await admin('session')).data.csrf;
  token=(await admin('login','POST',{email:'admin@elephant.local',password},token)).data.csrf;
  const publicToken=(await visitor('public')).data.csrf;
  const png=cp.spawnSync(php,['-r','$i=imagecreatetruecolor(4,4); imagepng($i); imagedestroy($i);']).stdout;
  const smallPdf=Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
  const pdf=Buffer.concat([smallPdf.subarray(0,smallPdf.length-6),Buffer.alloc(12*1024*1024,32),Buffer.from('%%EOF\n')]);
  function form(files=[],message='Proszę o projekt z załącznikami.'){const f=new FormData();for(const [key,value]of Object.entries({name:'Test załączników',email:'test@example.com',message,consent:'on'}))f.append(key,value);for(const [name,bytes,type]of files)f.append('attachments[]',new Blob([bytes],{type}),name);return f;}
  const stored=()=>{const dir=path.join(privateDir,'attachments');return fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>!f.startsWith('.')):[]};
  assert.equal((await visitor('contact','POST',form([['test.png',png,'image/png']]),'invalid')).status,403);assert.equal(stored().length,0);
  assert.equal((await visitor('contact','POST',form([['bad.png',Buffer.from('<?php echo 1;'),'image/png']]),publicToken)).status,422);
  assert.equal((await visitor('contact','POST',form([['bad.php',png,'image/png']]),publicToken)).status,422);
  assert.equal((await visitor('contact','POST',form([['large.pdf',Buffer.alloc(20*1024*1024+1),'application/pdf']]),publicToken)).status,422);
  assert.equal((await visitor('contact','POST',form(Array.from({length:6},(_,i)=>[i+'.png',png,'image/png'])),publicToken)).status,422);
  assert.equal((await visitor('contact','POST',form([['rollback.png',png,'image/png']],''),publicToken)).status,422);assert.equal(stored().length,0);
  const submitted=await visitor('contact','POST',form([['zdjęcie.png',png,'image/png'],['rzut.pdf',pdf,'application/pdf'],['rzut-drugi.pdf',pdf,'application/pdf'],['zdjęcie-drugie.png',png,'image/png'],['zdjęcie-trzecie.png',png,'image/png']]),publicToken);assert.equal(submitted.status,201,submitted.raw);
  let snapshot=(await admin('state')).data;const inquiry=structuredClone(snapshot.state.inquiries[0]);assert.equal(inquiry.attachments.length,5);assert.equal(stored().length,5);
  const action='attachment&id='+inquiry.attachments[1].id;
  assert.equal((await visitor(action)).status,401);let result=await admin(action);assert.equal(result.status,200);assert.equal(result.raw,pdf.toString());assert.equal(result.headers.get('content-type'),'application/pdf');assert.match(result.headers.get('content-disposition'),/filename="rzut.pdf"/);assert.match(result.headers.get('content-disposition'),/attachment/);assert.match(result.headers.get('cache-control'),/no-store/);assert.equal(result.headers.get('x-content-type-options'),'nosniff');
  const preview=await admin('attachment&id='+inquiry.attachments[0].id+'&preview=1');assert.equal(preview.status,200);assert.equal(preview.headers.get('content-type'),'image/png');assert.match(preview.headers.get('content-disposition'),/^inline;/);assert.match(preview.headers.get('content-disposition'),/\.png"/);assert.equal((await visitor('attachment&id='+inquiry.attachments[0].id+'&preview=1')).status,401);
  assert.equal((await admin('attachment&id=missing')).status,404);assert.equal((await admin('attachment&id=../../config')).status,422);
  snapshot.state.inquiries[0].attachments=[];result=await admin('state','PUT',{state:snapshot.state,revision:snapshot.revision},token);assert.equal(result.status,200,result.raw);snapshot=result.data;assert.equal(snapshot.state.inquiries[0].attachments.length,5);
  const mail=fs.readdirSync(path.join(privateDir,'mail')).map(f=>fs.readFileSync(path.join(privateDir,'mail',f),'utf8')).join('\n');assert(mail.includes('rzut.pdf'));assert(mail.includes('/panel/#zapytania'));assert(!mail.includes(inquiry.attachments[0].file));
  for(const page of ['index.html','kontakt.html']){const html=await fetch(base+'/'+page).then(r=>r.text());assert(html.includes('każdy do 20 MB'));const forms=html.match(/data-contact-form/g)||[];const uploads=html.match(/name="attachments\[\]"/g)||[];assert(forms.length>0);assert.equal(uploads.length,forms.length,page);assert(html.includes('multipart/form-data'));}
  assert.equal((await admin('delete-inquiry','POST',{id:inquiry.id,revision:snapshot.revision-1},token)).status,409);assert.equal(stored().length,5);
  result=await admin('delete-inquiry','POST',{id:inquiry.id,revision:snapshot.revision},token);assert.equal(result.status,200);assert.equal(stored().length,0);assert.equal((await admin(action)).status,404);
  assert.equal((await visitor('contact','POST',form(),publicToken)).status,201);
  assert(!/PHP (?:Warning|Fatal|Parse)|Uncaught/.test(serverLog),serverLog);
  console.log('PASS attachments: multipart JPG/PNG/PDF including two 12 MB PDFs, 5-file/20 MB limits, spoof rejection, rollback cleanup, private authenticated download, immutable metadata, mail notification, all contact forms, deletion cleanup, optional upload. No real emails.');
 }finally{server.kill();}
})().catch(error=>{console.error(error);process.exitCode=1;});


