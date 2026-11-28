import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {SignJWT} from 'jose';
import {loadEnvironment} from '../backend/lib/environment.mjs';
import {createDatabaseClient} from '../backend/lib/database-client.js';
import {UNIVERSITY_RESOURCES,LEGACY_RESOURCE_IDS} from '../shared/university-catalog.mjs';
loadEnvironment({local:true});
assert.ok(['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL).hostname));
const base=process.env.TEST_REFINEMENTS_URL||'http://127.0.0.1:3214',db=createDatabaseClient(),checks=[],errors=[];let browser,user;
const pass=label=>{checks.push(label);console.log('PASS '+label);};
try{
 await mkdir('test-results',{recursive:true});
 assert.equal(await db.resource.count({where:{id:{in:LEGACY_RESOURCE_IDS}}}),0);
 assert.equal(await db.resource.count({where:{id:{in:UNIVERSITY_RESOURCES.map(row=>row.id)},status:'published'}}),12);
 pass('university collection replaces eleven legacy seeds with twelve published degree-specific resources');
 browser=await chromium.launch({channel:'chrome',headless:true});
 const ctx=await browser.newContext();ctx.setDefaultTimeout(30000);const page=await ctx.newPage();page.on('pageerror',error=>errors.push(error.message));
 for(const theme of ['light','dark'])for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:1000});await page.goto(base,{waitUntil:'networkidle'});
  await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),theme==='dark');
  await page.locator('.hero-v2 h1').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const logos=await page.locator('.openlearn-brand-mark img').evaluateAll(images=>images.map(img=>({src:img.getAttribute('src'),loaded:img.complete&&img.naturalWidth>0,ratio:img.parentElement.getBoundingClientRect().width/img.parentElement.getBoundingClientRect().height})));
  assert.ok(logos.length>0);assert.ok(logos.every(logo=>logo.src==='/brand/openlearn-logo.png'&&logo.loaded&&Math.abs(logo.ratio-1)<.02));
  if([390,1440].includes(width))await page.screenshot({path:`test-results/university-home-${theme}-${width}.png`,fullPage:false,animations:'disabled'});
 }
 pass('new supplied logo and university homepage retain eight mobile/desktop/theme layouts without overflow');
 const preview=page.locator('.platform-demo');await preview.scrollIntoViewIfNeeded();
 await preview.getByRole('combobox',{name:'Preview file format'}).selectOption('PDF');
 assert.equal(await preview.locator('.platform-demo-resource').count(),3);
 const manifest=await (await ctx.request.get(base+'/manifest.webmanifest')).json();
 for(const icon of manifest.icons)assert.ok((await ctx.request.get(base+icon.src)).ok());
 pass('university file filters and regenerated PWA icons resolve to the current collection and artwork');
 await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize:function(c){window.__googleConfig=c;},renderButton:function(el){var b=document.createElement("button");b.textContent="Continue with Google";el.appendChild(b);},disableAutoSelect:function(){}}}};'}));
 await page.goto(base+'/student/login',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__googleConfig?.use_fedcm_for_button===true);
 await page.getByRole('button',{name:'Use the standard Google popup'}).click();
 await page.waitForFunction(()=>window.__googleConfig?.use_fedcm_for_button===false);
 assert.equal(await page.getByRole('link',{name:'continue in this tab'}).count(),1);
 pass('Google chooser uses the Multiplayer FedCM configuration and preserves standard-popup and same-tab fallbacks (SDK fixture)');
 await ctx.close();
 user=await db.user.create({data:{name:'University Browser Learner',email:`university-browser-${randomUUID()}@example.test`,role:'student'}});
 const token=await new SignJWT({version:user.sessionVersion}).setSubject(user.id).setJti(randomUUID()).setProtectedHeader({alg:'HS256'}).setIssuer('openlearn').setAudience('openlearn-web').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(process.env.AUTH_SECRET));
 const auth=await browser.newContext({viewport:{width:1440,height:1000}});auth.setDefaultTimeout(30000);await auth.addCookies([{name:'openlearn_session',value:token,url:base,httpOnly:true}]);
 const chat=await auth.newPage();chat.on('pageerror',error=>errors.push(error.message));
 const sample=UNIVERSITY_RESOURCES[0];
 const text='Hello, Learner. '+('Here is a clear starting point for your university studies. '.repeat(10))+`\n\n[${sample.title}](/dashboard/library/${sample.id})\n\n`+'You can open the document, check the worked examples and return to the library whenever you need it. '.repeat(7);
 const events=[{type:'meta',conversationId:'browser-verification'},{type:'sources',sources:[{...sample,href:'/dashboard/library/'+sample.id}]},{type:'delta',text},{type:'metrics',metrics:{totalMs:900,outputTokens:200,tokensPerSecond:100}},{type:'done',messageId:'browser-answer'}];
 await chat.route('**/api/chat',route=>route.fulfill({status:200,contentType:'application/x-ndjson',body:events.map(event=>JSON.stringify(event)).join('\n')+'\n'}));
 await chat.goto(base+'/dashboard?assistant=open',{waitUntil:'networkidle'});
 await chat.locator('.cyiper-composer textarea').fill('Show me university mathematics resources');await chat.getByRole('button',{name:'Send message',exact:true}).click();
 const body=chat.locator('.cyiper-answer-body');await body.waitFor();
 const lengths=[];let reference=false;
 for(let step=0;step<160;step++){
  if(await chat.locator('.cyiper-message-enter[aria-busy="true"]').count()===0)break;
  lengths.push((await body.innerText()).length);
  assert.equal(await chat.locator('.cyiper-sources').count(),0);
  if(await body.locator('.cyiper-inline-resource').count()){
   if(!reference){await body.locator('.cyiper-inline-resource').evaluate(el=>{window.__firstResourceNode=el;});reference=true;}
   else assert.ok(await body.locator('.cyiper-inline-resource').evaluate(el=>el===window.__firstResourceNode));
  }
  await chat.waitForTimeout(70);
 }
 await chat.getByRole('button',{name:'Stop response',exact:true}).waitFor({state:'hidden'});
 assert.ok(new Set(lengths).size>12);assert.ok(reference);assert.ok((await body.innerText()).includes(sample.title));
 await chat.screenshot({path:'test-results/cyiper-smooth-university-response.png',animations:'disabled'});
 pass('one provider burst reveals progressively with stable file-link DOM nodes and no moving duplicate source list');
 for(const row of [UNIVERSITY_RESOURCES[0],UNIVERSITY_RESOURCES[1],UNIVERSITY_RESOURCES[3],UNIVERSITY_RESOURCES[5]]){
  const result=await auth.request.get(base+`/api/resources/${row.id}/file?download=true`);assert.equal(result.status(),200);assert.ok(result.headers()['content-type'].includes(row.mimeType));
 }
 pass('real private Word, PDF, Excel and PowerPoint university attachments download successfully');
 const countBefore=await db.notification.count({where:{userId:user.id}});
 const invalid=await auth.request.post(base+'/api/feedback',{data:{message:'a'}});assert.equal(invalid.status(),400);assert.equal(await db.notification.count({where:{userId:user.id}}),countBefore);
 const feedback=await auth.request.post(base+'/api/feedback',{data:{message:'Verify a completed feedback submission creates a private confirmation.'}});assert.equal(feedback.status(),201);
 assert.ok(await db.notification.findFirst({where:{userId:user.id,dedupeKey:{startsWith:'feedback:submitted:'},href:'/dashboard/feedback'}}));
 pass('feedback completion notification is queued only for a successfully saved submission');
 assert.deepEqual(errors,[]);
 await writeFile('test-results/university-refinements-verification.json',JSON.stringify({checks,browserErrors:errors,externalEmailsSent:false,google:'configuration tested with SDK fixture; no Google account authenticated',streaming:'actual UI with deterministic provider burst'},null,2));
}finally{await browser?.close();if(user)await db.user.delete({where:{id:user.id}});await db.$disconnect();}
