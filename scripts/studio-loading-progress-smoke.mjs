import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStudioDemo} from '../src/lib/model-viewer/studio-demo.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.addInitScript(()=>{
    const read=Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer=async function(...args){
      if(this instanceof File && this.name==='progress-test.mdl')
        await new Promise(resolve=>{window.finishModelRead=resolve;});
      return read.apply(this,args);
    };
  });
  let releaseCatalog;
  const catalogGate=new Promise(resolve=>{releaseCatalog=resolve;});
  await page.route(/\/stock-assets\/v1\/manifest\.json$/,async route=>{
    await catalogGate;
    await route.abort();
  });
  await page.goto(url);
  const model=page.getByRole('tabpanel',{name:/^Models/});
  await model.locator('input[accept*=".mdl"]').first().setInputFiles({
    name:'progress-test.mdl',mimeType:'application/octet-stream',buffer:Buffer.from(createStudioDemo()),
  });
  const modelProgress=model.getByRole('progressbar',{name:'Reading model files…'});
  await modelProgress.waitFor();
  assert.equal(await modelProgress.getAttribute('value'),null,'unknown work must be indeterminate');
  await page.evaluate(()=>window.finishModelRead());
  await modelProgress.waitFor({state:'hidden'});
  await model.getByText('progress-test.mdl',{exact:true}).first().waitFor();
  await page.getByRole('tab',{name:/^Maps/}).click();
  const catalog=page.getByRole('progressbar',{name:'Loading the stock map list…'});
  await catalog.waitFor();
  assert.equal(await catalog.getAttribute('value'),null,'catalog transfer has no reliable denominator');
  releaseCatalog();
  await catalog.waitFor({state:'hidden'});
  await page.getByText('Stock files are unavailable. Local maps still work.').waitFor();
  console.log('Local model and stock catalog show accurate progress and clear it on completion or failure.');
}finally{await browser.close();}
