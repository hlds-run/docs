import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {createStudioWorkshopMap} from '../src/lib/goldsrc-assets/studio-bsp-workshop.mjs'
import {BSP_SPAWN_STYLES} from '../src/lib/goldsrc-assets/studio-bsp-spawn-teams.mjs'

const url=process.env.MODEL_VIEWER_URL
assert(url,'Specify MODEL_VIEWER_URL for Asset Studio.')
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const file=Buffer.from(createStudioWorkshopMap())
const readRgb=color=>Buffer.from(color.slice(1),'hex')
async function countColors(canvas){
  const shot=await canvas.screenshot()
  const rgb=await sharp(shot).removeAlpha().raw().toBuffer()
  const count=[0,0]
  const targets=['ct','t'].map(side=>readRgb(BSP_SPAWN_STYLES[side].color))
  for(let i=0;i<rgb.length;i+=3)for(let side=0;side<2;side++){
    const [r,g,b]=targets[side]
    if(Math.abs(rgb[i]-r)+Math.abs(rgb[i+1]-g)+Math.abs(rgb[i+2]-b)<18)count[side]++
  }
  return count
}
try{
  for(const size of [390,1000]){
    const page=await browser.newPage({viewport:{width:size,height:844},isMobile:size<500,hasTouch:size<500,colorScheme:'dark'})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}))
    await page.goto(url)
    await page.getByRole('tab',{name:/^Maps/}).click()
    const maps=page.getByRole('tabpanel',{name:/^Maps/})
    const input=maps.getByLabel('Map files',{exact:true})
    async function open(name){
      await input.setInputFiles({name,mimeType:'application/octet-stream',buffer:file})
      await maps.locator('[data-map-ready="true"]').waitFor()
    }
    await open('generic_test.bsp')
    assert.equal(await maps.getByRole('list',{name:'Player spawn teams'}).count(),0,'no CS claims without CS evidence')
    await open('de_teams_test.bsp')
    const legend=maps.getByRole('list',{name:'Player spawn teams'})
    await legend.waitFor()
    assert.equal(await legend.locator('[data-spawn-team=ct]').innerText(),'CT 1\nCounter-Terrorists (CT): 1')
    assert.equal(await legend.locator('[data-spawn-team=t]').innerText(),'T 2\nTerrorists (T): 2')
    const canvas=maps.getByLabel('Interactive GoldSrc map')
    const stageColors=await countColors(canvas)
    assert.ok(stageColors.every(x=>x>4),'distinct team colors in the actual 3D render: '+stageColors)
    await maps.getByRole('tab',{name:'Orthographic outline',exact:true}).click()
    await legend.waitFor()
    const outline=maps.getByRole('img',{name:/Map wire outline/})
    const outlineColors=await countColors(outline)
    assert.ok(outlineColors.every(x=>x>12),'distinct team colors in the actual 2D plan: '+outlineColors)
    await maps.getByRole('checkbox',{name:'Player starts',exact:true}).uncheck()
    await legend.waitFor({state:'hidden'})
    assert.deepEqual(errors,[])
    console.log(`PASS ${size}px: 3D colors ${stageColors}, 2D colors ${outlineColors}, accessible legend and toggle.`)
    await page.close()
  }
}finally{await browser.close()}
