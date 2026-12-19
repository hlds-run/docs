import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseOverviewDescriptor } from '../src/lib/goldsrc-assets/studio-overview.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined});
const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
try {
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  await page.getByRole('tab',{name:'Overview editor',exact:true}).click();
  const editor=page.getByRole('region',{name:'GoldSrc spectator overview editor'});
  await editor.getByRole('button',{name:'Use the open BSP map'}).click();
  await editor.getByText('Using the BSP currently opened in Maps.').waitFor();
  await editor.getByRole('button',{name:'Fit BSP bounds'}).click();
  assert.equal(await editor.getByRole('combobox',{name:'Overview artwork'}).inputValue(),'bsp');
  const [download]=await Promise.all([page.waitForEvent('download'),editor.getByRole('button',{name:'Download overview ZIP'}).click()]);
  const zip=await readFile(await download.path());
  const files=new Map();
  for(let offset=0;zip.readUInt32LE(offset)===0x04034b50;) {
    assert.equal(zip.readUInt16LE(offset+8),0);
    const size=zip.readUInt32LE(offset+18), nameLength=zip.readUInt16LE(offset+26);
    const start=offset+30+nameLength+zip.readUInt16LE(offset+28);
    files.set(zip.toString('utf8',offset+30,offset+30+nameLength),zip.subarray(start,start+size));
    offset=start+size;
  }
  assert.equal(files.size,2);
  const [[txtName,txt],[bmpName,bmp]]=[...files];
  assert.match(txtName,/\.txt$/);
  assert.equal(bmpName,txtName.replace(/\.txt$/,'.bmp'));
  assert.ok(parseOverviewDescriptor(txt.toString('utf8')));
  assert.equal(bmp.toString('ascii',0,2),'BM');
  assert.equal(bmp.readUInt32LE(18),1024);
  assert.equal(bmp.readUInt32LE(22),768);
  assert.equal(bmp.readUInt16LE(28),8);
  assert.ok(bmp.subarray(bmp.readUInt32LE(10)).some(pixel=>pixel!==0),'the BSP outline must not be blank');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log('PASS overview reuses open BSP, frames outline, exports a valid TXT and indexed BMP ZIP, and fits mobile.');
} finally { await browser.close(); }
