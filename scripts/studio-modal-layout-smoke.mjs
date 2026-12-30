import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Studio');
const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const devices=[
  {width:2048,height:1066,theme:'light'},
  {width:1440,height:940,theme:'dark'},
  {width:390,height:844,theme:'light',touch:true},
  {width:320,height:568,theme:'dark',touch:true},
  {width:568,height:320,theme:'light',touch:true},
];
function inside(box,w,h,label,gutter=0){
  assert(box,label+' has a rendered bounding box');
  assert(box.x>=gutter-1&&box.y>=gutter-1&&box.x+box.width<=w-gutter+1&&box.y+box.height<=h-gutter+1,
    label+' must fit the viewport: '+JSON.stringify(box));
}
async function centered(dialog,w,h,label){
  await dialog.waitFor();
  const box=await dialog.boundingBox();
  inside(box,w,h,label,12);
  assert(Math.abs(box.x+box.width/2-w/2)<=2&&Math.abs(box.y+box.height/2-h/2)<=2,
    label+' must be centered horizontally and vertically: '+JSON.stringify(box));
  assert.equal(await dialog.evaluate(el=>el.matches(':modal')),true,'Native modal focus trap stays active');
  return box;
}
try{
  for(const {width:w,height:h,theme,touch=false} of devices){
    const page=await browser.newPage({viewport:{width:w,height:h},colorScheme:theme,hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?3:1});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}));
    await page.goto(url);
    const shell=page.locator('.studio-redesign');
    await shell.waitFor();
    assert.equal(await shell.getAttribute('data-studio-theme'),theme);
    const palette=page.getByRole('dialog',{name:'Studio command palette'});
    const search=page.getByRole('button',{name:'Search commands',exact:true});
    // The short Help list is the exact case reported by the owner; test
    // every desktop menu entry as well as the full searchable list.
    if(!touch){
      for(const name of ['Help','File','Edit','View']){
        const opener=page.getByRole('navigation',{name:'Studio menu'}).getByRole('button',{name,exact:true});
        await opener.click();
        await centered(palette,w,h,name+' palette');
        await page.keyboard.press('Escape');
        await palette.waitFor({state:'hidden'});
        assert(await opener.evaluate(el=>document.activeElement===el),'Focus returns to the menu opener');
      }
    }
    await search.click();
    await centered(palette,w,h,'Search palette');
    const field=palette.getByRole('searchbox',{name:'Find a command'});
    assert(await field.evaluate(e=>document.activeElement===e),'Search receives focus');
    const list=palette.locator('.studio-palette-list');
    for(let i=0;i<16;i++)await page.keyboard.press('ArrowDown');
    assert(await list.evaluate(e=>e.scrollHeight>e.clientHeight&&e.scrollTop>0),'Long command lists scroll inside the dialog');
    await field.fill('theme '+(theme==='dark'?'light':'dark'));
    await centered(palette,w,h,'Filtered command palette');
    await page.keyboard.press('Enter');
    await palette.waitFor({state:'hidden'});
    assert.equal(await shell.getAttribute('data-studio-theme'),theme==='dark'?'light':'dark','Command applies theme');
    await search.click();
    await centered(palette,w,h,'Palette reopened in other theme');
    assert.equal(await list.evaluate(e=>e.scrollTop),0,'Reopening starts at the top of the command list');
    const closePalette=palette.getByRole('button',{name:'Close command palette'});
    await closePalette.focus();
    await page.keyboard.press('Enter');
    await palette.waitFor({state:'hidden'});

    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.getByRole('button',{name:'Try a layout sample'}).click();
    const map=page.getByRole('tabpanel',{name:/^Maps/});
    await map.locator('[data-map-ready="true"]').waitFor();
    const settingsButton=map.getByRole('button',{name:'Map viewport settings',exact:true});
    await settingsButton.click();
    const settings=page.getByRole('region',{name:'Map viewport settings',exact:true});
    await settings.waitFor();
    await settings.getByRole('slider',{name:'Gamma',exact:true}).focus();
    await page.keyboard.press('Escape');
    await settings.waitFor({state:'hidden'});
    assert(await settingsButton.evaluate(el=>document.activeElement===el),'Escape restores focus from viewport settings, including a teleported dock');
    const launch=map.getByRole('button',{name:'Play in CS',exact:true});
    const drawer=page.locator('.asset-drawer-toggle');
    if(!touch)await drawer.click();
    await launch.click();
    const playtest=page.getByRole('dialog',{name:'Play in Counter-Strike'});
    const playtestBox=await centered(playtest,w,h,'Playtest');
    if(!touch)assert(playtestBox.height<400&&playtestBox.width<=710,'Playtest setup uses a compact dialog instead of an empty game viewport');
    if(!touch){
      for(const shortcut of ['Control+K','Meta+K','Control+Space','Shift+Z']){
        // Space on the autofocus Exit button is a native button activation,
        // not a shell shortcut. Check the drawer shortcut from a link.
        if(shortcut==='Control+Space')await playtest.getByRole('link',{name:'Setup and build instructions'}).focus();
        await page.keyboard.press(shortcut);
        assert.equal(await page.locator('dialog:modal').count(),1,'Modal owns '+shortcut);
        assert.equal(await playtest.evaluate(el=>el.matches(':modal')),true,'Playtest remains the active modal');
        assert.equal(await drawer.getAttribute('aria-expanded'),'true','Background drawer remains open');
      }
      await page.keyboard.press('Escape');
      await playtest.waitFor({state:'hidden'});
      assert.equal(await drawer.getAttribute('aria-expanded'),'true','Escape closes only the active modal');
      assert(await launch.evaluate(el=>document.activeElement===el),'Escape restores focus to Play in CS');
      await page.keyboard.press('Control+K');
      await palette.waitFor();
      await page.keyboard.press('Control+K');
      await palette.waitFor({state:'hidden'});
      assert(await launch.evaluate(el=>document.activeElement===el),'Palette shortcut restores prior focus');
      await page.keyboard.press('Escape');
      assert.equal(await drawer.getAttribute('aria-expanded'),'false','Shell Escape resumes after closing the modal');
      await launch.click();
      await centered(playtest,w,h,'Playtest reopened');
    }
    const close=playtest.getByRole('button',{name:'Exit to editor'});
    inside(await close.boundingBox(),w,h,'Playtest exit');
    const choose=playtest.getByRole('button',{name:'Choose runtime folder'});
    await choose.scrollIntoViewIfNeeded();
    inside(await choose.boundingBox(),w,h,'Runtime folder chooser');
    inside(await close.boundingBox(),w,h,'Playtest exit after scrolling');
    // A blank iframe exercises only the actual modal's layout transition.
    // The pinned local CS runtime is deliberately not distributed by Studio.
    if(!touch){
      const mount=playtest.locator('.cs-playtest__frame');
      await mount.evaluate(el=>el.append(document.createElement('iframe')));
      const expanded=await centered(playtest,w,h,'Playtest frame');
      assert(expanded.width>playtestBox.width&&expanded.height>playtestBox.height,'Mounted game frame expands the modal');
      await mount.evaluate(el=>el.replaceChildren());
      const collapsed=await centered(playtest,w,h,'Playtest returned to setup');
      assert(Math.abs(collapsed.height-playtestBox.height)<=2,'Unmounting the game frame restores the compact setup');
    }
    await close.click();
    await playtest.waitFor({state:'hidden'});
    assert(await launch.evaluate(el=>document.activeElement===el),'Playtest restores focus to launch button');
    assert.equal(await map.locator('[data-map-ready="true"]').count(),1,'Closing playtest retains map');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    assert.deepEqual(errors,[]);
    console.log(`PASS ${w}×${h} ${theme}: native modal centering, scroll, focus, theme switching and playtest bounds`);
    await page.close();
  }
}finally{await browser.close()}
