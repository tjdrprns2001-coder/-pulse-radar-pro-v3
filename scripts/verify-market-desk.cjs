// Run with Playwright on NODE_PATH, like verify-site-browser.cjs. No network calls.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const origin='http://pulse.test';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const width of [320,390,1440]){
   let mode='ok';
   const page=await browser.newPage({viewport:{width,height:844},locale:'ko-KR'});
   page.setDefaultTimeout(4500);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(!u.pathname.startsWith('/api/')){
     const file=path.resolve(root,'.'+u.pathname);
     if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});
     return r.fulfill({status:404,body:'missing'});
    }
    if(mode==='offline')return r.fulfill({status:503,json:{ok:false}});
    if(u.pathname!=='/api/coin-scan')return r.fulfill({json:{ok:true,results:[]}});
    const items=Array.from({length:8},(_,i)=>({
     symbol:'TEST'+i+'USDT',lastPrice:i||null,priceChange24h:null,candidateScore:8-i,
     scanClass:{key:mode==='watch'?'ANOMALY':mode==='rotation'?'SECTOR-ROTATION':'PRE-SURGE',label:'테스트'},
     tradeSignal:{level:'관찰'},dataState:'live'
    }));
    return r.fulfill({json:{items,scanCount:13,universeMeta:{spotCount:6,futuresCount:7},updatedAt:Date.now()-(mode==='old'?4000000:0),
      marketBreadth:{up:2,down:3,flat:0,median:-1,leaders:[{symbol:'TEST1USDT',change:2}]}}});
   });
   await page.goto(origin+'/pulse-unified.html');
   const f=page.frameLocator('#frame');
   await f.locator('.candidate').first().waitFor();
   assert.equal(await f.locator('.candidate').count(),5);
   assert.match(await f.locator('.candidate').first().innerText(),/—/);
   assert.equal(await f.locator('#marketState').innerText(),'하락 우위');
   assert(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await f.locator('[data-filter="leaders"]').click();
   assert.equal(await f.locator('.candidate').count(),1);
   await f.locator('[data-filter="watch"]').click();
   assert.equal(await f.locator('.candidate').count(),0);
   assert.match(await f.locator('#coverage').innerText(),/현물·선물.*13종목/);
   assert.match(await f.locator('#basis').innerText(),/요약 8종목/);
   for(const value of ['watch','rotation','old','offline']){
    mode=value;
    await f.locator('#refresh').click();
    await f.locator('#refresh:enabled').waitFor();
    assert.equal(await f.locator('.candidate').count(),['watch','rotation'].includes(value)?5:0);
    if(['old','offline'].includes(value))assert(await f.locator('#warning').isVisible());
   }
   await page.locator(width<900?'.mBtn[data-root="scan"]':'.primary[data-root="scan"]').click();
   await f.locator('#refreshBtn').waitFor();
   assert.equal(await page.locator('#scanMode option').count(),8);
   await f.locator('.fold summary').last().click();
   assert(await f.locator('#autoRefreshSelect').isVisible());
   assert(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   if(width<900)await page.locator('#more').click();
   await page.locator('details.advancedGroup:has([data-view="risk"]) summary').click();
   await page.locator('[data-view="risk"]').click();
   assert.match(await page.locator('#frame').getAttribute('src'),/risk-calculator/);
   assert.deepEqual(errors,[]);
   console.log('PASS',width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
