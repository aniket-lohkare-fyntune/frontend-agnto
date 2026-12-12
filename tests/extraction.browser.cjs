const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const output=process.env.BROCORE_UI_OUTPUT_DIR||'/tmp/brocore-extraction-qa';fs.mkdirSync(output,{recursive:true});
// A minimal valid PDF keeps the embedded source preview usable during browser checks.
const pdfObjects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R >>','<< /Length 0 >>\nstream\n\nendstream'];
let pdfText='%PDF-1.4\n',pdfOffsets=[0];
for(const [i,obj] of pdfObjects.entries()){pdfOffsets.push(Buffer.byteLength(pdfText));pdfText+=`${i+1} 0 obj\n${obj}\nendobj\n`;}
const xref=Buffer.byteLength(pdfText);pdfText+='xref\n0 5\n0000000000 65535 f \n'+pdfOffsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
const fixturePdf=Buffer.from(pdfText);
const baseUrl=process.env.BROCORE_WEB_TEST_URL||'http://127.0.0.1:5173';
const field=(key,label)=>({key,label,valueType:'TEXT',editable:true,requiredOn:[],captureStage:'PROPOSAL'});
const section=(code,label,fields,repeatable=false)=>({code,label,ownerScope:repeatable?'INSURED_ITEM':'RECORD',repeatable,fields});
const form=stage=>({lob:'HEALTH',stage,version:'test',sections:stage==='QUICK_BOOKING'?[section('POLICY','Policy',[field('policy_number','Policy number')])]:[
section('PROPOSER','Proposer',[field('proposer_first_name','Proposer first name'),field('proposer_last_name','Proposer last name'),field('proposer_mobile','Proposer mobile')]),
section('POLICY','Policy',[field('policy_number','Policy number'),field('cover_starts_on','Cover start date')]),
section('PREMIUM','Premium',[field('gross_premium','Gross premium')]),
section('INSURED_MEMBER','Members',[field('member_first_name','Member first name')],true)]});
const version={id:'version-old',uin:'UIN-HISTORICAL',effectiveOn:'2020-01-01',withdrawnOn:'2025-01-01',current:false};
const product={id:'product',insurerId:'insurer',insurerName:'Example Insurance',insurerCategory:'GENERAL',lob:'HEALTH',name:'Historical Health',status:'WITHDRAWN',certificateUnderMaster:false,planTypes:[{code:'FAMILY_FLOATER',label:'Family floater'}],versions:[version],variants:[{id:'variant-old',name:'Retired Plus',code:'PLUS',status:'WITHDRAWN',sortOrder:1},{id:'variant-other',name:'Other',status:'ACTIVE',sortOrder:2}]};
const read=v=>({value:v,confidence:.96,page:1,evidence:String(v)});
let uploaded=0,started=0,polls=0,discards=0;
function result(id){const number=started>1?'OCR-NEW-002':'OCR-OLD-001';return {id,documentId:'document',purpose:'POLICY_COPY',status:'NEEDS_REVIEW',lob:'HEALTH',header:{uin:read(version.uin),lob:read('HEALTH'),business_type:read('NEW'),plan_type:read('FAMILY_FLOATER')},result:{sections:{PROPOSER:{values:{proposer_first_name:'Asha',proposer_last_name:'Rao',proposer_mobile:'9000000000'}},POLICY:{values:{policy_number:number,cover_starts_on:'2024-01-01'}},INSURED_MEMBER:{values:{},items:[{id:'item-key-one',values:{member_first_name:'Asha'}},{id:'item-key-two',values:{member_first_name:'Child'}}]}},fieldsExtracted:6,fieldsNeedingReview:1,missingRequired:[],warnings:[],catalogue:{uinStatus:'MATCHED',matches:[{productId:'product',insurerId:'insurer',lob:'HEALTH',variants:[{id:'variant-old'}]}]},pageCount:1},annotations:[{section:'POLICY',key:'policy_number',itemKey:'',reading:read(number),normalizedValue:number,confidence:.72,page:1,evidence:number,matchStatus:'MATCHED',needsReview:true},{section:'PROPOSER',key:'proposer_first_name',itemKey:'',reading:read('Asha'),normalizedValue:'Asha',confidence:.96,page:1,evidence:'Asha',matchStatus:'MATCHED',needsReview:false},{section:'INSURED_MEMBER',key:'member_first_name',itemKey:'item-key-one',reading:read('Asha'),normalizedValue:'Asha',confidence:.96,page:1,evidence:'Asha',matchStatus:'MATCHED',needsReview:false}]};}
async function setup(browser,feature=true,width=1440,scenario,method='ocr'){let phase='header',jobPolls=0,posts=0;const context=await browser.newContext({viewport:{width,height:1000}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/api/v1/**',async route=>{const req=route.request();const u=new URL(req.url());const path=u.pathname.replace('/api/v1','');let body={};let type='application/json';
if(path==='/auth/refresh')body={accessToken:'fixture-token',userId:'user',tenantId:'tenant',passwordChangeRequired:false};
else if(path==='/me')body={user:{id:'user',fullName:'Policy Reviewer',status:'ACTIVE',mustChangePassword:false},tenantId:'tenant',tenantCode:'example',tenantName:'Example Broker',product:'BROKER',permissions:['case:book','policy:read','document:upload','document:extract'],capabilities:[],features:{POLICY_EXTRACTION:feature}};
else if(path==='/reference-data')body={version:'test',lists:{lobs:[{code:'HEALTH',label:'Health',constraints:{group:'HEALTH',enabled:true,casesEnabled:true,insurerCategories:['GENERAL'],businessTypes:['NEW'],planTypes:[{code:'FAMILY_FLOATER',label:'Family floater'}]}},{code:'PERSONAL_ACCIDENT',label:'Personal accident',constraints:{group:'HEALTH',enabled:true,casesEnabled:true,insurerCategories:['GENERAL'],businessTypes:['NEW'],planTypes:[{code:'FAMILY_FLOATER',label:'Family floater'}]}}],lobGroups:[{code:'HEALTH',label:'Health',constraints:{}}],partyTypes:[{code:'PERSON',label:'Person',constraints:{}},{code:'ORGANISATION',label:'Organisation',constraints:{}}],businessTypes:[{code:'NEW',label:'New',constraints:{}}]}};
else if(path==='/policies')body={content:[],page:0,size:25,totalElements:0,totalPages:0};
else if(path==='/insurance-companies')body=[{id:'insurer',name:'Example Insurance',category:'GENERAL',status:'ACTIVE'}];
else if(path==='/insurance-products/booking')body=[product];
else if(path.startsWith('/forms/'))body=form(u.searchParams.get('stage'));
else if(path==='/documents'&&req.method()==='POST'){uploaded++;body={id:'document',name:'policy.pdf',contentType:'application/pdf',size:100};}
else if(path==='/documents/document/content'){body=fixturePdf;type='application/pdf';}
else if(path==='/document-extractions'&&req.method()==='GET'){await route.fulfill({status:404,contentType:'application/problem+json',body:JSON.stringify({code:'EXTRACTION_NOT_FOUND',status:404})});return;}
else if(path==='/document-extractions'&&req.method()==='POST'){started++;posts++;body={id:'extraction-'+started,status:'QUEUED',documentId:'document'};}
else if(path.endsWith('/discard')){discards++;body={status:'DISCARDED'};}
else if(path.startsWith('/document-extractions/')){polls++;jobPolls++;
if(scenario==='poll-failure'&&jobPolls===1){await route.abort('failed');return;}
body=result(path.split('/').pop());
if(scenario==='many'){body.result.catalogue.uinStatus='UNMATCHED';body.result.catalogue.matches=[];body.annotations[0]={...body.annotations[0],reading:read('???'),normalizedValue:null,matchStatus:'INVALID',needsReview:true};body.annotations.push({section:'INSURED_MEMBER',key:'member_first_name',itemKey:'item-key-two',reading:read('?'),normalizedValue:null,matchStatus:'INVALID',needsReview:true,confidence:.5,page:1,evidence:'?'});body.result.missingRequired=[{field:'POLICY.policy_number',section:'POLICY',key:'policy_number',label:'Policy number',message:'required'},{field:'INSURED_MEMBER[1].member_first_name',section:'INSURED_MEMBER',key:'member_first_name',label:'Member first name',message:'required'},...['One','Two','Three','Four','Five','Six'].map(n=>({field:'X.'+n,message:n+' missing',label:'Missing '+n}))];body.result.warnings=[{code:'UIN_UNKNOWN',message:'Unknown printed UIN.'},{code:'UIN_AMBIGUOUS',message:'More than one UIN match; select the correct catalogue entry.'},{code:'ISSUES_REMAIN',message:'Some readings still need review.'},{code:'RESOLUTION_FAILED',message:'The additional reading could not finish.'},{code:'PREMIUM_MISMATCH',message:'The printed premium parts do not add up.'},{code:'POLICY_NUMBER_MASKED',message:'The policy number is masked on the copy.'},{code:'SOMETHING_NEW',message:'Brand new warning.'},{code:'SOMETHING_NEW',message:'Brand new warning.'}];for(let i=0;i<6;i++)body.annotations.push({section:'PROPOSER',key:'proposer_last_name',itemKey:'extra-'+i,reading:read('Rao'),normalizedValue:'Rao',confidence:.5,page:1,evidence:'Rao',matchStatus:'MATCHED',needsReview:true});body.annotations.push({section:'HEADER',key:'uin',itemKey:'',reading:read('UIN'),normalizedValue:'UIN',confidence:.9,page:1,evidence:'UIN',matchStatus:'UNMATCHED',needsReview:true});}
if(scenario==='mismatch'&&posts>1){body.lob='PERSONAL_ACCIDENT';body.result.warnings=[{code:'RESOLUTION_FAILED',message:'The additional reading could not finish.'},{code:'UIN_AMBIGUOUS',message:'More than one UIN match; select the correct catalogue entry.'},{code:'PREMIUM_MISMATCH',message:'The printed premium parts do not add up.'}];}
if(scenario==='progressive'){
body.result.suggestionRevision=phase==='header'?11:phase==='sections'?12:13;
if(phase==='failed'){body.status='FAILED';body.errorCode='EXTRACTION_PROVIDER_UNAVAILABLE';}else if(phase!=='final'){body.status='RUNNING';body.result.progress=phase==='header'?'LOB_DETECTED':'SUGGESTIONS_READY';}
if(phase==='header'){body.result={progress:'LOB_DETECTED',suggestionRevision:11,detection:{lob:'HEALTH',conflictsWithHint:false}};body.header={lob:read('HEALTH'),document_type:read('POLICY')};body.annotations=[];}
else {const value=phase==='final'?'FINAL-READING':'FIRST-READING';body.result.sections.POLICY.values.policy_number=value;body.annotations[0]={...body.annotations[0],reading:read(value),normalizedValue:value,evidence:value};}
}}

else if(path==='/payment-modes')body=[{code:'UPI',label:'UPI',instrumentRequired:false,bounceable:false}];
else if(path==='/parties')body=[];
else if(path.startsWith('/options/'))body={items:[]};
else body=[];
await route.fulfill({status:200,contentType:type,body:Buffer.isBuffer(body)?body:JSON.stringify(body)});});await page.goto(baseUrl+'/policies');await page.getByRole('button',{name:'Book a policy',exact:true}).click();
if(feature && method==='ocr') await page.getByRole('button',{name:/^Upload OCR/}).click();
return {context,page,errors,setPhase:next=>{phase=next;}};}
(async()=>{const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'chrome'});try{
let {context,page,errors}=await setup(browser);
await page.getByText('Start from the policy copy',{exact:true}).waitFor();
await page.getByRole('button',{name:'Upload document',exact:true}).waitFor();
await page.getByText('No document uploaded',{exact:true}).waitFor();
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByRole('textbox',{name:'Policy number',exact:true}).waitFor();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'CHECKED-123');
await page.getByRole('button',{name:'Verify this value on page 1',exact:true}).first().waitFor();
assert.equal(await page.getByRole('complementary',{name:'Policy document'}).count(),0);
await page.getByRole('navigation',{name:'Form sections'}).waitFor();
await page.locator('#book-first').fill('Asha Updated');
assert.equal(await page.getByRole('textbox',{name:/Proposer first name/}).inputValue(),'Asha Updated');
await page.locator('#book-first').fill('Asha Updated Again');
assert.equal(await page.getByRole('textbox',{name:/Proposer first name/}).inputValue(),'Asha Updated Again');
await page.getByRole('textbox',{name:'Policy number',exact:true}).fill('MY-EDIT');
await page.getByRole('switch',{name:/Full form/}).click();
await page.getByRole('switch',{name:/Full form/}).click();
assert.equal(await page.getByRole('textbox',{name:'Member first name',exact:true}).first().inputValue(),'Asha');
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'MY-EDIT');
await page.getByRole('button',{name:'Read again',exact:true}).click();
await page.getByText('Your edited fields were preserved.',{exact:false}).waitFor();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'MY-EDIT');
await page.getByText('Edited',{exact:true}).first().waitFor();
await page.getByRole('heading',{name:'Check before booking',exact:true}).waitFor();
await page.getByRole('button',{name:'Policy number · page 1',exact:true}).click();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).evaluate(el=>el===document.activeElement),true);
await page.getByText('Read from page 1',{exact:true}).first().waitFor();
assert.equal(uploaded,1);
await page.screenshot({path:path.join(output,'desktop.png'),fullPage:false});
await page.getByRole('button',{name:'Continue manually',exact:true}).click();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'MY-EDIT');
assert.ok(await page.getByText('policy.pdf',{exact:false}).count());
assert.deepEqual(errors,[]);await context.close();
({context,page,errors}=await setup(browser,true,390));
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByRole('textbox',{name:'Policy number',exact:true}).waitFor();
await page.screenshot({path:path.join(output,'mobile.png'),fullPage:false});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);assert.deepEqual(errors,[]);await context.close();
({context,page,errors}=await setup(browser,false));assert.equal(await page.getByText('Start from the policy copy',{exact:true}).count(),0);assert.deepEqual(errors,[]);await context.close();
// The manual choice opens the booking form without starting an extraction.
({context,page,errors}=await setup(browser,true,390,undefined,'manual'));
await page.getByRole('heading',{name:'How would you like to book this policy?'}).waitFor();
const readsBeforeManual = started;
await page.getByRole('button',{name:/^Continue manually/}).click();
await page.getByRole('button',{name:'Book policy',exact:true}).waitFor();
assert.equal(await page.getByRole('heading',{name:'Start from the policy copy'}).count(),0);
assert.equal(started,readsBeforeManual);
await page.getByRole('combobox',{name:'Line of business'}).fill('Health');
await page.getByRole('option',{name:'Health',exact:true}).click();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'CHECKED-123');
await page.getByRole('button',{name:'Cancel',exact:true}).click();
await page.getByRole('heading',{name:'How would you like to book this policy?'}).waitFor();
assert.deepEqual(errors,[]);await context.close();
// One extraction ID progresses through validated header, initial sections and final checks.
const progressive=await setup(browser,true,1440,'progressive');
({context,page,errors}=progressive);
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByText('Line of business identified. Reading the policy details…',{exact:true}).waitFor();
const readingProgress = page.getByRole('list',{name:'Reading progress'});
const ocrProgress = page.getByRole('progressbar',{name:'OCR steps completed'});
await readingProgress.locator('[aria-current="step"]').getByText('Extract details',{exact:true}).waitFor();
await page.getByText('Step 2 of 3',{exact:true}).waitFor();
assert.equal(await ocrProgress.getAttribute('aria-valuenow'),'33');
await page.getByRole('textbox',{name:'Policy number',exact:true}).waitFor();
assert.equal(await page.getByRole('button',{name:'Book policy',exact:true}).isDisabled(),true);
progressive.setPhase('sections');
await page.getByText('Suggestions are available. Review them while additional checks finish.',{exact:true}).waitFor();
await readingProgress.locator('[aria-current="step"]').getByText('Check suggestions',{exact:true}).waitFor();
await page.getByText('Step 3 of 3',{exact:true}).waitFor();
assert.equal(await ocrProgress.getAttribute('aria-valuenow'),'67');
await page.getByRole('textbox',{name:'Member first name',exact:true}).first().waitFor();
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'FIRST-READING');
await page.getByRole('textbox',{name:'Policy number',exact:true}).fill('MY-PROGRESS-EDIT');
await page.getByRole('textbox',{name:'Member first name',exact:true}).first().fill('Reviewed member');
await page.getByRole('heading',{name:'Start from the policy copy',exact:true}).scrollIntoViewIfNeeded();
await page.screenshot({path:path.join(output,'progressive.png'),fullPage:false});
progressive.setPhase('final');
await page.getByText('✓ Read',{exact:true}).waitFor();
assert.equal(await ocrProgress.getAttribute('aria-valuenow'),'100');
assert.equal(await page.getByRole('textbox',{name:'Policy number',exact:true}).inputValue(),'MY-PROGRESS-EDIT');
assert.equal(await page.getByRole('textbox',{name:'Member first name',exact:true}).first().inputValue(),'Reviewed member');
assert.equal(await page.getByRole('button',{name:'Book policy',exact:true}).isDisabled(),false);
await page.getByText('Your edited fields were preserved.',{exact:false}).waitFor();
assert.deepEqual(errors,[]);await context.close();
const failedProgress=await setup(browser,true,1440,'progressive');
({context,page,errors}=failedProgress);
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByText('Line of business identified. Reading the policy details…',{exact:true}).waitFor();
failedProgress.setPhase('failed');
await page.getByText('Policy reading could not finish. Your copy and entered details are retained. Retry reading or continue manually.',{exact:true}).waitFor();
assert.equal(await page.getByRole('button',{name:'Book policy',exact:true}).isDisabled(),true);
await page.getByRole('button',{name:'Continue manually',exact:true}).click();
await page.getByRole('button',{name:'Read policy copy',exact:true}).waitFor();
assert.equal(await page.getByRole('button',{name:'Book policy',exact:true}).isDisabled(),false);
assert.deepEqual(errors,[]);await context.close();
({context,page,errors}=await setup(browser,true,390,'poll-failure'));
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByText('✓ Read',{exact:true}).waitFor();
assert.deepEqual(errors,[]);await context.close();
// The reader collapses to one line, says each thing once, and the Check panel is the single place to act.
({context,page,errors}=await setup(browser,true,375,'many'));
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByText('✓ Read',{exact:true}).waitFor();
const reader=page.locator('section[aria-labelledby="policy-copy-reader"]');
const review=page.locator('section[aria-labelledby="extraction-review"]');
await review.waitFor();
assert.equal(await reader.locator('.text-warn').count(),0);
assert.equal(await reader.getByText(/Confidence comes from the model/).count(),0);
assert.equal(await reader.getByRole('status').innerText(),'✓ Read · 8 details filled');
// A reading that failed validation (INVALID, no value) and is also not found counts once, under "to enter", and not as filled;
// the same holds for a repeated-section item (INSURED_MEMBER[1]). policy_number is both flagged and not found: counted once, under "to enter".
assert.equal(await review.getByText('6 to check · 8 to enter',{exact:true}).count(),1);
assert.equal(await review.getByText('Confidence is the model\'s own estimate — verify against the copy.',{exact:true}).count(),1);
// Hidden warnings are not repeated; the unmatched UIN is said once, in Product.
assert.equal(await page.getByText('Unknown printed UIN.').count(),0);
assert.equal(await page.getByText('Some readings still need review.').count(),0);
assert.equal(await page.getByText(/printed UIN is missing from the product catalogue/).count(),1);
// Action-needing catalogue warnings are routed to Product once; unknown and failed ones go to the panel once.
assert.equal(await page.getByText('More than one UIN match; select the correct catalogue entry.').count(),1);
assert.equal(await review.getByText('More than one UIN match; select the correct catalogue entry.').count(),0);
assert.equal(await review.getByText('The additional reading could not finish.').count(),1);
assert.equal(await review.getByText('Brand new warning.').count(),1);
await page.getByText('The printed premium parts do not add up.').waitFor();
assert.equal(await page.getByText('The printed premium parts do not add up.').count(),1);
assert.equal(await review.getByText('The policy number is masked on the copy.').count(),1);
const lists=review.locator('ul');
assert.equal(await lists.nth(0).locator('li').count(),5);
assert.equal(await lists.nth(1).locator('li').count(),5);
await review.getByRole('button',{name:'Show all 8',exact:true}).click();
await review.getByRole('button',{name:'Show all 6',exact:true}).click();
assert.equal(await lists.nth(0).locator('li').count(),8);
assert.equal(await lists.nth(1).locator('li').count(),6);
assert.equal(await review.getByRole('button',{name:'Show fewer'}).first().getAttribute('aria-expanded'),'true');
await review.getByRole('button',{name:'Show fewer'}).first().click();
assert.equal(await lists.nth(0).locator('li').count(),5);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
assert.deepEqual(errors,[]);await context.close();
// A copy identified as another line of business: no counts, no panel, only the fallback warning, until the user switches.
({context,page,errors}=await setup(browser,true,1440,'mismatch'));
await page.locator('input[type=file]').first().setInputFiles({name:'policy.pdf',mimeType:'application/pdf',buffer:fixturePdf});
await page.getByText('✓ Read',{exact:true}).waitFor();
await page.getByRole('button',{name:'Read again',exact:true}).click();
await page.getByText('✓ Read as Personal accident',{exact:true}).waitFor();
assert.equal(await page.locator('section[aria-labelledby="policy-copy-reader"]').getByRole('status').innerText(),'✓ Read as Personal accident');
assert.equal(await page.getByRole('heading',{name:'Check before booking',exact:true}).count(),0);
assert.equal(await page.getByText('The additional reading could not finish.').count(),1);
assert.equal(await page.getByText('More than one UIN match; select the correct catalogue entry.').count(),0);
assert.equal(await page.getByText('The printed premium parts do not add up.').count(),0);
await page.getByRole('button',{name:'Switch to Personal accident',exact:true}).click();
await page.getByRole('heading',{name:'Check before booking',exact:true}).waitFor();
await page.getByText(/details? filled/).waitFor();
assert.deepEqual(errors,[]);await context.close();
console.log(JSON.stringify({passed:true,uploads:uploaded,extractions:started,polls,discards,screenshots:[path.join(output,'desktop.png'),path.join(output,'mobile.png')]}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
