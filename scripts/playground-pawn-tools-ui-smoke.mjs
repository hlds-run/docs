import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PAWN_LINT_RULES } from '../public/playground-runtime/pawn-tools/manifest.mjs';
const url = process.argv[2] ?? 'http://127.0.0.1:4321/docs/tools/pawn-playground/';
const origin = new URL(url).origin;
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
  ...(process.env.CHROMIUM_SINGLE_PROCESS === '1' ? { args: ['--single-process', '--no-zygote'] } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  page.setDefaultTimeout(12_000);
  const errors = [];
  const outbound = [];
  await page.route('**/*', route => {
    const request = route.request();
    if (/unused_func|abandoned|remove%20demo|side%20file/.test(request.url()) || request.postData()) {
      outbound.push(request.url());
    }
    if (new URL(request.url()).origin !== origin) return route.abort();
    if (request.method() !== 'GET') outbound.push(request.url());
    return route.continue();
  });
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(url);
  const controls = label => page.getByRole('button', { name: label, exact: true });
  const content = page.locator('.cm-content');
  async function enterCode(text, lastToken) {
    await content.click();
    await content.press('Control+a');
    await page.keyboard.insertText(text);
    await page.waitForFunction(token => document.querySelector('.cm-content')?.textContent?.includes(token), lastToken);
  }
  async function addFile(path, source, token) {
    await controls('New file').click();
    await page.locator('#pg-file-name').fill(path);
    await page.locator('#pg-file-name').press('Enter');
    await content.filter({ visible: true }).and(page.getByRole('textbox', { name: `Edit ${path}` })).waitFor();
    await enterCode(source, token);
  }
  await page.locator('#pg-settings-compiler:not(:disabled)').waitFor({ state: 'attached' });
  const chrome = page.locator('.pg-editor-header');
  const panel = page.getByRole('region', {name:'Build and analysis',exact:true});
  const explorerRegion = page.getByRole('complementary', {name:'Explorer',exact:true});
  const compilerSettings = controls('Compiler settings');
  const compilerSelect = page.locator('#pg-settings-compiler');
  const compilerDialog = page.getByRole('dialog', { name: 'Compiler settings', exact: true });
  async function selectCompiler(value) {
    await compilerSettings.click();
    await compilerSelect.selectOption(value);
    await compilerDialog.getByRole('button', { name: 'Close settings', exact: true }).click();
    await compilerDialog.waitFor({ state: 'hidden' });
  }
  await chrome.getByRole('tab', {name:'plugin.sma',exact:true}).waitFor();
  const editorTabStyle = () => chrome.locator('.pg-tab[data-active="true"]').evaluate(el => {
    const css = getComputedStyle(el);
    return [css.borderTopLeftRadius, css.borderBottomLeftRadius, css.backgroundColor,
      getComputedStyle(el.closest('.pg-edit')).backgroundColor,
      getComputedStyle(el, '::after').backgroundImage.includes('radial-gradient')];
  });
  const selectedEditorStyle = await editorTabStyle();
  assert.ok(parseFloat(selectedEditorStyle[0]) > 0);
  assert.equal(selectedEditorStyle[1], '0px');
  assert.equal(selectedEditorStyle[2], selectedEditorStyle[3]);
  assert.equal(selectedEditorStyle[4], true);
  const outputStyle = await panel.getByRole('tab', { name: 'Compiler output', exact: true }).evaluate(el => {
    const css = getComputedStyle(el);
    return [css.borderTopLeftRadius, css.backgroundColor, getComputedStyle(el.closest('.pg-console')).backgroundColor];
  });
  assert.ok(parseFloat(outputStyle[0]) > 0);
  assert.equal(outputStyle[1], outputStyle[2]);

  assert.equal(await chrome.getByRole('button', {name:/^(Explorer|Explorer view|Lint|Copy link|Compiler settings|Hide panel)$/}).count(), 0);
  await explorerRegion.getByRole('button', {name:'Copy link',exact:true}).waitFor();
  {
    const activity = page.getByRole('group', {name:'Workspace activities'});
    const explorerView = activity.getByRole('button', {name:'Explorer view',exact:true});
    const searchView = activity.getByRole('button', {name:'Search view',exact:true});
    const quickJump = activity.getByRole('button', {name:'Go to file',exact:true});
    const searchInput = page.getByRole('searchbox', {name:'Search text in workspace'});
    const fileActions = explorerRegion.getByRole('group', {name:'Explorer actions'});
    await fileActions.getByRole('button', {name:'New file',exact:true}).waitFor();
    assert.equal(await fileActions.getByRole('button', {name:'Go to file',exact:true}).count(), 0);
    assert.equal(await explorerView.getAttribute('aria-pressed'), 'true');
    assert.notEqual(await explorerView.evaluate(el => getComputedStyle(el).color), await searchView.evaluate(el => getComputedStyle(el).color));
    await explorerView.click();
    await explorerRegion.waitFor({state:'hidden'});
    assert.equal(await explorerView.getAttribute('aria-pressed'), 'false');
    await explorerView.click();
    await explorerRegion.waitFor();
    const dragSeam = page.getByRole('separator', {name:'Resize Explorer',exact:true});
    const oldWidth = Number(await dragSeam.getAttribute('aria-valuenow'));
    const minWidth = Number(await dragSeam.getAttribute('aria-valuemin'));
    const seamBox = await dragSeam.boundingBox();
    assert.ok(seamBox);
    await page.mouse.move(seamBox.x + seamBox.width / 2, seamBox.y + seamBox.height / 3);
    await page.mouse.down();
    await page.mouse.move(seamBox.x + seamBox.width / 2 - (oldWidth - minWidth) - 24, seamBox.y + seamBox.height / 3, {steps: 4});
    await page.mouse.up();
    await explorerRegion.waitFor({state:'hidden'});
    await explorerView.and(page.locator(':focus')).waitFor();
    await explorerView.click();
    await dragSeam.waitFor();
    assert.equal(Number(await dragSeam.getAttribute('aria-valuenow')), oldWidth);
    await searchView.press('Enter');
    await searchInput.fill('plugin');
    await fileActions.waitFor({state:'hidden'});
    assert.equal(await searchView.getAttribute('aria-pressed'), 'true');
    await searchView.click();
    await explorerRegion.waitFor({state:'hidden'});
    await searchView.click();
    assert.equal(await searchInput.inputValue(), 'plugin');
    await quickJump.click();
    const jumpInput = page.getByRole('combobox', {name:'Search workspace files'});
    await jumpInput.waitFor();
    await jumpInput.press('Escape');
    await quickJump.and(page.locator(':focus')).waitFor();
    assert.equal(await searchView.getAttribute('aria-pressed'), 'true');
    await explorerView.press('Space');
    await fileActions.waitFor();
    await searchView.click();
    assert.equal(await searchInput.inputValue(), 'plugin');
    await searchInput.fill('');
    await searchInput.press('Escape');
    await explorerView.and(page.locator(':focus')).waitFor();
    const settings = activity.getByRole('button', {name:'Editor settings',exact:true});
    await settings.waitFor();
    assert.ok(await settings.evaluate(el => el.getBoundingClientRect().bottom >= el.parentElement.getBoundingClientRect().bottom - 1));
    await settings.click();
    const editorSettings = page.getByRole('dialog',{name:'Editor settings',exact:true});
    const titlebar = editorSettings.locator('.pg-settings-titlebar');
    const initial = await editorSettings.boundingBox();
    const title = await titlebar.boundingBox();
    assert.equal(await titlebar.evaluate(el => getComputedStyle(el).cursor), 'move');
    await page.mouse.move(title.x + 24, title.y + title.height / 2);
    await page.mouse.down();
    await page.mouse.move(title.x + 104, title.y + title.height / 2 + 42, { steps: 4 });
    await page.mouse.up();
    const moved = await editorSettings.boundingBox();
    assert.ok(Math.abs(moved.x - initial.x - 80) <= 1);
    assert.ok(Math.abs(moved.y - initial.y - 42) <= 1);
    // Keep the entire modal, including the close button, on screen.
    await page.mouse.move(title.x + 104, title.y + title.height / 2 + 42);
    await page.mouse.down();
    await page.mouse.move(1279, 899, { steps: 4 });
    await page.mouse.up();
    const edge = await editorSettings.boundingBox();
    assert.ok(edge.x + edge.width <= 1280 && edge.y + edge.height <= 900);
    // A window dragged to the edge still fits after the browser is resized.
    await page.setViewportSize({ width: 1024, height: 768 });
    const resized = await editorSettings.boundingBox();
    assert.ok(resized.x >= 0 && resized.y >= 0);
    assert.ok(resized.x + resized.width <= 1024 && resized.y + resized.height <= 768);
    await editorSettings.getByRole('button',{name:'Close settings',exact:true}).click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await settings.and(page.locator(':focus')).waitFor();
    await settings.click();
    assert.deepEqual(await editorSettings.boundingBox(), initial);
    await page.keyboard.press('Escape');
    await editorSettings.waitFor({ state: 'hidden' });
    await settings.and(page.locator(':focus')).waitFor();
  }
  {
    const dock = explorerRegion.locator('#pg-include-library');
    const handle = explorerRegion.getByRole('separator', { name: 'Resize API include library' });
    await dock.locator('summary').waitFor();
    assert.equal(await dock.evaluate(el => el.open), true);
    await dock.getByText('Enable packages for compilation without adding files to Explorer.', { exact: false }).waitFor();
    assert.deepEqual(await dock.evaluate(el => {
      const library = getComputedStyle(el);
      const shell = el.closest('#pg-explorer');
      const files = shell.querySelector('.pg-explorer-files');
      return [getComputedStyle(shell).borderTopWidth, getComputedStyle(files).borderTopWidth,
        getComputedStyle(el.parentElement).borderTopWidth, library.borderTopWidth,
        library.borderTopLeftRadius, library.backgroundColor, library.borderRightWidth];
    }), ['1px', '0px', '1px', '0px', '0px', 'rgba(0, 0, 0, 0)', '0px']);
    const relativeBounds = () => dock.evaluate(el => {
      const library = el.getBoundingClientRect();
      const explorer = el.closest('#pg-explorer').getBoundingClientRect();
      return [library.top - explorer.top, library.bottom - explorer.bottom, library.height];
    });
    const initial = await relativeBounds();
    assert.ok(Math.abs(initial[1]) < 2 && initial[2] === 144, JSON.stringify(initial));
    await handle.press('ArrowUp');
    await handle.and(page.locator('[aria-valuenow="160"]')).waitFor();
    assert.deepEqual(await relativeBounds(), [initial[0] - 16, initial[1], 160]);
    const point = await handle.boundingBox();
    assert.ok(point);
    await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
    await page.mouse.down();
    await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2 - 20);
    await page.mouse.up();
    await handle.and(page.locator('[aria-valuenow="180"]')).waitFor();
    await handle.dblclick();
    await handle.and(page.locator('[aria-valuenow="144"]')).waitFor();
    await dock.locator('summary').click();
    await handle.waitFor({ state: 'hidden' });
    await dock.locator('summary').click();
    await handle.waitFor();
    assert.deepEqual(await relativeBounds(), initial);
  }
  await panel.getByRole('button', {name:'Lint',exact:true}).waitFor();
  assert.equal(await panel.locator('select').count(), 0);
  const toolSpecs = [
    ['Format actions', 'Format', 'Format settings', 'Formatting preset', 'Lint scope'],
    ['Lint actions', 'Lint', 'Lint settings', 'Lint scope', 'Formatting preset'],
    ['Compile actions', 'Compile', 'Compiler settings', 'Primary compiler', 'Lint scope'],
  ];
  async function checkCentered(dialog) {
    await dialog.waitFor();
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(box && viewport);
    assert.ok(Math.abs(box.x + box.width / 2 - viewport.width / 2) <= 2, JSON.stringify(box));
    assert.ok(Math.abs(box.y + box.height / 2 - viewport.height / 2) <= 2, JSON.stringify(box));
    assert.ok(box.x >= 4 && box.y >= 4, JSON.stringify(box));
  }
  assert.equal(await controls('Pawn format and lint settings').count(), 0);
  // The formatter publishes a busy status and then a no-op result. Neither
  // should insert a row above the editor or move/shrink the editor viewport.
  const sourceEditor = page.getByRole('region', { name: 'Source editor', exact: true }).locator('.cm-scroller');
  // The pointer test above can leave the document scrolled to the bottom
  // of Explorer. Measure inside the editor, independently of page scroll.
  const sourceGeometry = () => sourceEditor.evaluate(el => {
    const scroller = el.getBoundingClientRect();
    const editor = el.closest('.pg-edit').getBoundingClientRect();
    return { y: scroller.y - editor.y, height: scroller.height };
  });
  const toolsAtRest = await sourceGeometry();
  assert.ok(toolsAtRest);
  await controls('Format').click();
  await page.getByText('plugin.sma needed no safe formatting edits.', { exact: true }).waitFor();
  const afterNoopFormat = await sourceGeometry();
  assert.ok(afterNoopFormat);
  assert.equal(afterNoopFormat.y, toolsAtRest.y);
  assert.equal(afterNoopFormat.height, toolsAtRest.height);
  assert.equal(await controls('Lint').locator('svg[aria-hidden="true"]').count(), 1);
  // The default preset removes the reported gap without rewriting text in literals.
  {
    const raw = '#include <amxmodx>\n\npublic plugin_init()\n{\n'
      + '    register_plugin("Hello Pawn", "1.0", "Playground")    ;\n'
      + '    server_print("Keep ;");\n}\n';
    await enterCode(raw, 'Keep ;');
    const lines = () => content.locator('.cm-line').allTextContents();
    assert.deepEqual(await lines(), raw.split('\n'));
    await controls('Format').click();
    await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
    assert.deepEqual(await lines(), raw.replace(')    ;', ');').split('\n'));
    await content.press('Control+z');
    assert.deepEqual(await lines(), raw.split('\n'));
    await page.reload(); // subsequent tests start from the unmodified workspace
    await page.locator('#pg-settings-compiler:not(:disabled)').waitFor({ state: 'attached' });
  }

  for (const [group, run, name, ownSelect, unrelatedSelect] of toolSpecs) {
    const split = page.getByRole('group', {name:group,exact:true});
    await split.getByRole('button', {name:run,exact:true}).waitFor();
    const options = split.getByRole('button', {name,exact:true});
    assert.equal(await options.getAttribute('aria-haspopup'), 'dialog');
    await options.press('Enter');
    const dialog = page.getByRole('dialog', {name,exact:true});
    await checkCentered(dialog);
    await dialog.getByLabel(ownSelect).waitFor();
    assert.equal(await dialog.getByLabel(unrelatedSelect, {exact:true}).count(), 0);
    if (name === 'Lint settings') {
      const descriptions = await dialog.locator('.pg-pawn-lint-rule select').evaluateAll(selects => selects.map(select =>
        document.getElementById(select.getAttribute('aria-describedby'))?.textContent?.trim()));
      assert.ok(descriptions.length > 10);
      assert.ok(descriptions.every(description => description?.length > 20));
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await options.evaluate(el => document.activeElement === el), true);
  }
  await compilerSettings.press('Enter');
  await page.getByRole('dialog', {name:'Compiler settings',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', {name:'Compiler settings',exact:true}).waitFor({state:'hidden'});
  assert.equal(await compilerSettings.evaluate(el => document.activeElement === el), true);
  await controls('Hide panel').press('Enter');
  await panel.waitFor({state:'hidden'});
  const showPanel = controls('Show panel');
  await showPanel.and(page.locator(':focus')).waitFor();
  await controls('Command Palette').press('Enter');
  const hiddenPanelPalette = page.getByRole('combobox', {name:'Search Playground commands'});
  await hiddenPanelPalette.fill('>Compiler settings');
  await hiddenPanelPalette.press('Enter');
  await page.getByRole('dialog', {name:'Compiler settings',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', {name:'Compiler settings',exact:true}).waitFor({state:'hidden'});
  assert.equal(await controls('Command Palette').evaluate(el => document.activeElement === el), true);
  await showPanel.press('Enter');
  await panel.waitFor();
  // Vue restores focus on the next tick, after the panel becomes visible.
  await panel.getByRole('tab', { selected: true }).and(page.locator(':focus')).waitFor();
  {
    // Moving the inline divider must trade height, not grow the document.
    const divider = page.getByRole('separator', { name: 'Resize bottom panel' });
    await divider.scrollIntoViewIfNeeded();
    const geometry = () => divider.evaluate(el => ({
      top: el.getBoundingClientRect().top,
      workspace: el.closest('.pg-workspace').getBoundingClientRect().height,
      console: el.nextElementSibling.getBoundingClientRect().height,
      page: document.scrollingElement.scrollHeight,
      scroll: window.scrollY,
    }));
    const start = await geometry();
    const handle = await divider.boundingBox();
    assert.ok(handle);
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 48, { steps: 4 });
    const down = await geometry();
    assert.ok(down.top > start.top + 30);
    assert.ok(down.console < start.console - 30);
    await page.mouse.move(x, y - 28, { steps: 4 });
    const up = await geometry();
    await page.mouse.up();
    assert.ok(up.top < down.top - 30);
    assert.ok(up.console > down.console + 30);
    for (const size of [down, up]) {
      assert.equal(size.workspace, start.workspace);
      assert.equal(size.page, start.page);
      assert.equal(size.scroll, start.scroll);
    }
  }
  await controls('Fullscreen').click();
  await controls('Exit fullscreen').waitFor();
  for (const [label, dimension, orientation] of [
    ['Resize Explorer', 'width', 'vertical'],
    ['Resize bottom panel', 'height', 'horizontal'],
  ]) {
    const seam = page.getByRole('separator', { name: label, exact: true });
    assert.equal(await seam.getAttribute('aria-orientation'), orientation);
    const geometry = await seam.evaluate((el, dimension) => {
      const rect = el.getBoundingClientRect();
      const x = dimension === 'width' ? rect.left - 2 : rect.left + rect.width / 2;
      const y = dimension === 'height' ? rect.top - 2 : rect.top + rect.height / 2;
      return [rect[dimension], document.elementFromPoint(x, y) === el];
    }, dimension);
    assert.deepEqual(geometry, [4, true], label);
  }
  const paneCorners = () => page.evaluate(() => {
    const radius = (el) => {
      const css = getComputedStyle(el);
      return [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius]
        .map(value => value !== '0px');
    };
    return ['#pg-explorer', '#pg-include-library', '.pg-edit', '.pg-console']
      .map(selector => radius(document.querySelector(selector)));
  });
  assert.deepEqual(await paneCorners(), [
    [false, true, true, false], [false, false, false, false],
    [true, false, true, true], [true, true, false, true],
  ]);
  const junction = page.locator('.pg-resize-junction');
  const explorerSeam = page.getByRole('separator', { name: 'Resize Explorer', exact: true });
  const outputSeam = page.getByRole('separator', { name: 'Resize bottom panel', exact: true });
  const paneSizes = async () => [Number(await explorerSeam.getAttribute('aria-valuenow')), Number(await outputSeam.getAttribute('aria-valuenow'))];
  assert.equal(await junction.evaluate(el => getComputedStyle(el).cursor), 'move');
  assert.equal(await explorerSeam.evaluate(el => getComputedStyle(el).cursor), 'col-resize');
  assert.equal(await outputSeam.evaluate(el => getComputedStyle(el).cursor), 'row-resize');
  const gripBounds = await junction.boundingBox();
  assert.ok(gripBounds);
  const x = gripBounds.x + gripBounds.width / 2;
  const y = gripBounds.y + gripBounds.height / 2;
  const beforeJunction = await paneSizes();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y - 16, { steps: 4 });
  assert.deepEqual(await paneSizes(), [beforeJunction[0] + 24, beforeJunction[1] + 16]);
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  assert.deepEqual(await paneSizes(), beforeJunction);
  await controls('Exit fullscreen').click();
  await page.setViewportSize({width:320,height:780});
  await controls('Fullscreen').click();
  await controls('Exit fullscreen').waitFor();
  const narrowActivities = page.getByRole('group', {name:'Workspace activities'});
  assert.equal(await narrowActivities.evaluate(el => getComputedStyle(el).flexDirection), 'row');
  await narrowActivities.getByRole('button', {name:'Search view',exact:true}).click();
  await page.getByRole('searchbox', {name:'Search text in workspace'}).waitFor();
  await narrowActivities.getByRole('button', {name:'Explorer view',exact:true}).click();
  await junction.waitFor({ state: 'hidden' }); // Stacked panels have no two-axis junction.
  for (const element of ['.pg-editor-header', '.pg-console-header', '.pg-workspace']) {
    assert.equal(await page.locator(element).evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, element);
  }
  for (const [, , name] of toolSpecs) {
    await controls(name).click();
    const dialog = page.getByRole('dialog', {name,exact:true});
    await checkCentered(dialog);
    await dialog.getByRole('button', {name:'Close settings',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  }
  await controls('Exit fullscreen').click();
  await page.setViewportSize({width:1280,height:900});
  await explorerRegion.waitFor();
  const examples = page.locator('#pg-example');
  const examplesDialog = page.getByRole('dialog', { name: 'Examples', exact: true });
  const examplesButton = controls('Examples');
  async function openExamples() {
    await examplesButton.click();
    await examplesDialog.waitFor();
    assert.equal(await examples.evaluate(el => document.activeElement === el), true);
  }
  assert.equal(await explorerRegion.locator('#pg-example').count(), 0);
  await openExamples();
  await page.keyboard.press('Escape');
  await examplesDialog.waitFor({ state: 'hidden' });
  await examplesButton.and(page.locator(':focus')).waitFor();
  await controls('Fullscreen').click();
  await page.setViewportSize({ width: 320, height: 640 });
  await openExamples();
  await checkCentered(examplesDialog);
  await examplesDialog.getByRole('button', { name: 'Close', exact: true }).click();
  await examplesDialog.waitFor({ state: 'hidden' });
  await controls('Exit fullscreen').click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await openExamples();
  await examples.selectOption({ label: 'Try Format · fix indentation' });
  await controls('Load example').click();
  await content.locator('.cm-line').filter({ hasText: 'Format Demo' }).waitFor();
  const misindented = await content.locator('.cm-line').allTextContents();
  assert.ok(misindented.some(line => line.startsWith('if (get_playersnum')));
  await controls('Format').click();
  await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
  const formattedSample = await content.locator('.cm-line').allTextContents();
  assert.ok(formattedSample.some(line => line.startsWith('    if (get_playersnum')));
  assert.ok(formattedSample.some(line => line.startsWith('        server_print')));
  await content.press('Control+z');
  assert.deepEqual(await content.locator('.cm-line').allTextContents(), misindented);

  await openExamples();
  await examples.selectOption({ label: 'Try Lint · find unreachable code' });
  await controls('Load example').click();
  await controls('Keep editing').click();
  await examplesDialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await content.locator('.cm-line').allTextContents(), misindented);
  await openExamples();
  await controls('Load example').click();
  await controls('Replace workspace').click();
  await examplesDialog.waitFor({ state: 'hidden' });
  await page.locator('.cm-lintRange-error').first().waitFor();
  assert.equal(await page.getByRole('tab', { name: 'Compiler output' }).getAttribute('aria-selected'), 'true');
  await controls('Lint').click();
  const sampleFinding = page.getByRole('button', { name: /flow\.unreachable-after-branch/ });
  await sampleFinding.waitFor();
  const location = (await sampleFinding.innerText()).match(/plugin\.sma:(\d+):\d+/);
  assert.ok(location, 'the unreachable return has a source location');
  await sampleFinding.click();
  await page.getByRole('button', { name: new RegExp(`^Ln ${location[1]}, Col \\d+$`) }).waitFor();
  await page.waitForFunction(() => {
    const selection = document.getSelection();
    const line = selection?.anchorNode?.parentElement?.closest('.cm-line');
    return line?.textContent?.trim() === 'return 5; // Neither branch can reach here.';
  });
  await page.reload();

  await openExamples();
  await examples.selectOption({ label: 'Format showcase · Strict AMXX' });
  await controls('Load example').click();
  await page.getByText('Demo: Format uses the Strict AMXX preset.').waitFor();
  const readEditorLines = () => content.locator('.cm-line').allTextContents();
  const unformattedDemo = await readEditorLines();
  const viewPreset = controls('View preset settings');
  await viewPreset.click();
  const presetDialog = page.getByRole('dialog', { name: 'Format settings', exact: true });
  await presetDialog.getByText('This example runs Strict AMXX without changing your preset.').waitFor();
  assert.match(await presetDialog.locator('#pg-strict-preset-help').textContent(), /four spaces.*explicit semicolons/);
  assert.equal(await presetDialog.locator('#pg-format-preset').inputValue(), 'default');
  await page.keyboard.press('Escape');
  await presetDialog.waitFor({ state: 'hidden' });
  await viewPreset.and(page.locator(':focus')).waitFor();
  assert.deepEqual(await readEditorLines(), unformattedDemo);
  const formatPreview = page.getByRole('dialog', { name: 'Preview Format Changes' });
  async function openFormatPreview() {
    await controls('Command Palette').click();
    const palette = page.getByRole('combobox', { name: 'Search Playground commands' });
    await palette.fill('>Preview Format Changes');
    await palette.press('Enter');
    await formatPreview.waitFor();
  }
  await openFormatPreview();
  assert.equal(await formatPreview.getByRole('button', { name: 'Cancel' }).evaluate(el => el === document.activeElement), true);
  assert.match(await formatPreview.locator('pre').nth(0).textContent(), /server_print +\(/);
  assert.match(await formatPreview.locator('pre').nth(1).textContent(), / {8}server_print\("Players are online."\);/);
  assert.deepEqual(await readEditorLines(), unformattedDemo);
  await page.keyboard.press('Escape');
  await formatPreview.waitFor({ state: 'hidden' });
  assert.equal(await controls('Command Palette').evaluate(el => el === document.activeElement), true);
  assert.deepEqual(await readEditorLines(), unformattedDemo);
  await openFormatPreview();
  // Chrome's modal makes other controls inert, but an asynchronous state change may still invalidate the snapshot.
  await compilerSelect.evaluate(select => {
    select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await formatPreview.getByRole('button', { name: 'Apply formatting' }).click();
  await page.getByText('Format preview expired. Preview the current file again.').waitFor();
  assert.deepEqual(await readEditorLines(), unformattedDemo);
  await selectCompiler('amxx-1.10.0.5490');
  await openFormatPreview();
  await formatPreview.getByRole('button', { name: 'Apply formatting' }).click();
  await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
  assert.ok((await readEditorLines()).includes('        server_print("Players are online.");'));
  await content.press('Control+z');
  assert.deepEqual(await readEditorLines(), unformattedDemo);
  const safeSource = '#pragma semicolon 1\n// \u044f🐱\nenum Badge:BadgeCount { FirstBadge };\npublic pick(value) { return _:Badge: Badge:value; }\n';
  const safePreview = page.getByRole('dialog', { name: 'Preview Safe Lint Fixes',exact:true });
  async function requestSafePreview() {
    await controls('Command Palette').click();
    const palette = page.getByRole('combobox', { name: 'Search Playground commands' });
    await palette.fill('>Preview Safe Lint Fixes');
    await palette.press('Enter');
  }
  await enterCode(safeSource, 'Badge: Badge:value');
  await requestSafePreview();
  await safePreview.waitFor();
  assert.match(await safePreview.locator('pre').nth(0).textContent(), /Badge: Badge:/);
  assert.match(await safePreview.locator('pre').nth(1).textContent(), /Badge: value/);
  assert.ok((await readEditorLines()).some(line => line.includes('Badge: Badge:value')));
  await safePreview.getByRole('button', { name: 'Cancel' }).click();
  await safePreview.waitFor({ state: 'hidden' });
  assert.ok((await readEditorLines()).some(line => line.includes('Badge: Badge:value')));
  await requestSafePreview();
  await safePreview.waitFor();
  await compilerSelect.evaluate(select => {
    select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await safePreview.getByRole('button', { name: 'Apply lint fixes' }).click();
  await page.getByText('Lint fix preview expired. Preview the current file again.').waitFor();
  assert.ok((await readEditorLines()).some(line => line.includes('Badge: Badge:value')));
  await selectCompiler('amxx-1.10.0.5490');
  await requestSafePreview();
  await safePreview.waitFor();
  await safePreview.getByRole('button', { name: 'Apply lint fixes' }).click();
  assert.ok((await readEditorLines()).some(line => line.includes('_:Badge: value')));
  await content.press('Control+z');
  assert.ok((await readEditorLines()).some(line => line.includes('Badge: Badge:value')));
  await enterCode('#include <amxmodx>\n' + safeSource, 'Badge: Badge:value');
  await requestSafePreview();
  await page.getByText('No safe lint fixes available.', { exact: false }).waitFor();
  assert.ok((await readEditorLines()).some(line => line.includes('Badge: Badge:value')));
  await enterCode(unformattedDemo.join('\n'), 'Players are online.');
  await page.setViewportSize({ width: 390, height: 844 });
  await openFormatPreview();
  const mobileDialog = await formatPreview.boundingBox();
  assert.ok(mobileDialog && mobileDialog.x >= 0 && mobileDialog.x + mobileDialog.width <= 390);
  const mobilePanes = await formatPreview.locator('pre').evaluateAll(panes => panes.map(pane => pane.getBoundingClientRect().top));
  assert.ok(mobilePanes[1] > mobilePanes[0], 'preview stacks the comparison on mobile');
  await formatPreview.getByRole('button', { name: 'Cancel' }).click();
  await formatPreview.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await controls('Format').click();
  await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
  assert.ok((await readEditorLines()).includes('        server_print("Players are online.");'));
  await viewPreset.click();
  const savedDemo = await readEditorLines();
  await presetDialog.getByRole('button', { name: 'Set Strict AMXX as my preset', exact: true }).click();
  assert.equal(await presetDialog.locator('#pg-format-preset').inputValue(), 'strict');
  assert.equal(await presetDialog.getByLabel('Indent width').isEnabled(), false);
  await presetDialog.getByRole('button', { name: 'Close settings', exact: true }).click();
  await viewPreset.waitFor({ state: 'hidden' });
  assert.deepEqual(await readEditorLines(), savedDemo);
  await page.reload();
  await controls('Format settings').click();
  assert.equal(await presetDialog.locator('#pg-format-preset').inputValue(), 'strict');
  await presetDialog.getByRole('button', { name: 'Reset format settings', exact: true }).click();
  await presetDialog.getByRole('button', { name: 'Close settings', exact: true }).click();

  await openExamples();
  await examples.selectOption({ label: 'Format showcase · Strict AMXX' });
  await controls('Load example').click();
  await viewPreset.waitFor();
  await openExamples();
  await examples.selectOption({ label: 'Lint showcase · all rules' });
  await controls('Load example').click();
  await controls('Replace workspace').click();
  await page.getByText('Demo: Lint runs all available rules across this workspace.').waitFor();
  await controls('Lint').click();
  const demoRows = page.getByRole('list', { name: 'Pawn lint findings' }).locator('[data-severity]');
  await page.getByRole('button', { name: /amxx\.datapack-after-destroy/ }).waitFor();
  assert.deepEqual((await demoRows.allTextContents()).map(text => text.split(' · ')[1]).sort(),
    PAWN_LINT_RULES.map(rule => rule.id).sort());
  const extraDemoParameter = page.getByRole('textbox', { name: 'Edit plugin.sma' })
    .locator('.cm-line').filter({ hasText: 'public lint_demo_too_many_args' })
    .locator('.cm-lintRange-warning').filter({ hasText: /^extra$/ });
  await extraDemoParameter.waitFor();
  await page.getByRole('button', { name: /amxx\.literal-callback-arity/ }).click();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'extra');
  const complexityRow = page.getByRole('button', { name: /flow\.cyclomatic-complexity/ });
  await complexityRow.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'lint_demo_complexity');
  await page.getByRole('button', { name: /scope\.parameter-shadows-function/ }).click();
  await page.getByRole('textbox', { name: 'Edit language_checks.sma' }).waitFor();
  await controls('Use my settings').click();
  await controls('Format settings').click();
  const formattingStyle = page.locator('#pg-format-preset');
  assert.equal(await formattingStyle.inputValue(), 'default');
  await controls('Close settings').click();
  await controls('Lint settings').click();
  assert.equal(await page.getByLabel(/TODO comments/i).inputValue(), 'warning');
  const lintSettings = page.getByRole('dialog', { name: 'Lint settings' });
  const complexitySeverity = lintSettings.getByRole('combobox', { name: /Cyclomatic complexity/ });
  const complexityMax = lintSettings.getByRole('spinbutton', { name: 'Maximum complexity' });
  const complexityMode = lintSettings.getByRole('combobox', { name: 'Switch scoring' });
  assert.equal(await complexitySeverity.inputValue(), 'warning');
  assert.equal(await complexityMax.isEnabled(), true);
  await complexityMax.fill('4');
  await complexityMode.selectOption('modified');
  await controls('Close settings').click();
  await controls('Lint').click();
  await complexityRow.waitFor();
  assert.match(await complexityRow.innerText(), /5.*4/);
  await controls('Lint settings').click();
  assert.equal(await complexityMax.inputValue(), '4');
  assert.equal(await complexityMode.inputValue(), 'modified');
  await controls('Reset lint settings').click();
  await controls('Close settings').click();
  await page.reload();
  await controls('Format settings').click();
  await formattingStyle.selectOption('strict');
  assert.equal(await page.getByLabel('Indent width').isEnabled(), false);
  await controls('Close settings').click();
  const messy = `#include <amxmodx>
#pragma semicolon 1

public     plugin_init     (       )


{
	register_plugin("Format Demo", "1.0", "Playground");
	if (      get_playersnum(   )>0)        {
		server_print       ("Players are online.");


${'        '}
	}
}
`;
  await enterCode(messy, 'Players are online.');
  await controls('Format').click();
  await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
  const strictLines = await content.locator('.cm-line').allTextContents();
  assert.ok(strictLines.includes('public plugin_init()'));
  assert.ok(strictLines.includes('    if (get_playersnum() > 0)'));
  assert.ok(strictLines.includes('        server_print("Players are online.");'));
  assert.equal(strictLines[strictLines.indexOf('    if (get_playersnum() > 0)') + 1], '    {');
  await enterCode('public main() {\n  return 7\n}\n', 'return 7');
  await controls('Format').click();
  await page.getByText('Formatted plugin.sma.', { exact: false }).waitFor();
  assert.ok((await content.locator('.cm-line').allTextContents()).includes('    return 7;'));
  await controls('Format settings').click();
  await formattingStyle.selectOption('default');
  await controls('Close settings').click();
  await page.reload();

  const code = [
    'public plugin_init(){',
    'server_print("\u041f\u0440\u0438\u0432\u0435\u0442 🐱"); // TODO: remove demo',
    '}',
    'stock unused_func(){return 1;}',
  ].join('\n') + '\n';
  const warningRule = page.getByLabel(/TODO comments/i);
  const scope = page.getByLabel('Lint scope');
  await controls('Lint settings').click();
  const liveLint = page.getByRole('checkbox', { name: 'Lint while typing' });
  assert.equal(await liveLint.isChecked(), true);
  const ruleControls = page.locator('.pg-pawn-lint-rule select[aria-describedby^="pg-lint-rule-help-"]');
  assert.equal(await ruleControls.count(), PAWN_LINT_RULES.length);
  for (const { id, defaultSeverity } of PAWN_LINT_RULES) {
    const ruleControl = ruleControls.and(page.locator(`[aria-describedby="pg-lint-rule-help-${id}"]`));
    assert.ok(defaultSeverity === 'warning' || defaultSeverity === 'error', id);
    assert.equal(await ruleControl.inputValue(), defaultSeverity, id);
  }
  assert.equal(await warningRule.inputValue(), 'warning');
  await controls('Close settings').click();
  const liveSource = ['#include <amxmodx>', '#pragma semicolon 1', 'public plugin_init() {',
    '  set_task(1.0, "MissingLiveCallback");', '  new flag = 1;', '  if (flag) { return 1; } else { exit 2; }', '  return 0;', '}',
    '// TODO: live strict lint check'].join('\n') + '\n';
  await enterCode(liveSource, 'live strict lint check');
  await page.locator('.cm-lintRange-error').first().waitFor();
  assert.equal(await page.getByRole('tab', { name: 'Compiler output' }).getAttribute('aria-selected'), 'true');
  await page.getByRole('tab', { name: /^Pawn lint/ }).click();
  await page.getByRole('button', { name: /flow\.unreachable-after-branch/ }).waitFor();
  await page.getByRole('button', { name: /amxx\.missing-literal-callback.*MissingLiveCallback/ }).waitFor();
  await enterCode('// TODO: live strict lint check\n', 'live strict lint check');
  await page.getByRole('button', { name: /style\.todo-comment/ }).waitFor();
  await enterCode('public plugin_init() { return 0; } // clean_live_demo\n', 'clean_live_demo');
  await page.locator('.cm-lintRange-warning, .cm-lintRange-error').first().waitFor({ state: 'hidden' });
  await controls('Lint settings').click();
  await liveLint.uncheck();
  await controls('Close settings').click();
  await page.reload();
  await controls('Lint settings').click();
  assert.equal(await liveLint.isChecked(), false);
  await warningRule.selectOption('warning');
  await scope.selectOption('workspace');
  await controls('Close settings').click();
  await controls('Format settings').click();
  await page.getByLabel('Indent width').selectOption('2');
  await page.getByLabel('Space before an inline opening brace').selectOption('space');
  await controls('Close settings').click();
  await enterCode(code, 'unused_func');
  const before = await content.locator('.cm-line').allTextContents();
  assert.match(before.join("\n"),/unused_func/);
  // Mac Option+Shift+F reports a printable character, not "F".
  const shortcuts = await content.evaluate(editor => {
    const press = overrides => {
      const event = new KeyboardEvent('keydown', {
        key: 'Ï', code: 'KeyF', altKey: true, shiftKey: true,
        bubbles: true, cancelable: true, ...overrides,
      });
      editor.dispatchEvent(event);
      return event.defaultPrevented;
    };
    return [
      press({ code: 'KeyI' }),
      press({ shiftKey: false }),
      press({ modifierAltGraph: true }),
      press({}),
    ];
  });
  assert.deepEqual(shortcuts, [false, false, false, true]);
  await page.getByText('Formatted plugin.sma.', {exact: false}).waitFor();
  const after = await content.locator('.cm-line').allTextContents();
  assert.match(after[0], /\) \{/);
  assert.match(after[1], /^ {2}server_print/);
  await content.press('Control+z');
  assert.deepEqual(await content.locator('.cm-line').allTextContents(), before);
  const stockSource = ['#include <amxmodx>', '#pragma semicolon 1', 'public plugin_init(){',
    'new flag = 1;', 'if (flag) { return 1; } else { exit 2; }', 'return 0;', '}'].join('\n') + '\n';
  await enterCode(stockSource, 'new flag');
  await controls('Format').click();
  await page.getByText('Formatted plugin.sma.', {exact: false}).waitFor();
  assert.match((await content.locator('.cm-line').allTextContents())[3], /^ {2}new flag/);
  await controls('Lint').click();
  const stockFlow = page.getByRole('button', { name: /flow\.unreachable-after-branch/ });
  await stockFlow.waitFor();
  await stockFlow.click();
  await page.getByRole('button', { name: /Ln 6, Col/ }).waitFor();
  const lintTab = page.getByRole('tab', { name: /^Pawn lint/ });
  const outputTab = page.getByRole('tab', { name: 'Compiler output', exact: true });
  assert.equal(await lintTab.getAttribute('aria-selected'), 'true');
  await lintTab.press('Home');
  await stockFlow.waitFor({state: 'hidden'});
  assert.equal(await outputTab.getAttribute('aria-selected'), 'true');
  await outputTab.press('ArrowRight');
  await stockFlow.waitFor();
  assert.equal(await lintTab.getAttribute('aria-selected'), 'true');
  const buildAction = panel.locator('.pg-build-action');
  const buildSpinner = buildAction.locator('.pg-build-spinner');
  const compileWorkerRoute = '**/playground-runtime/compile-worker.mjs';
  const buildActionSize = () => buildAction.evaluate(el => [el.offsetWidth, el.offsetHeight]);
  async function checkBusyBuild({ reducedMotion = false } = {}) {
    const initialSize = await buildActionSize();
    let releaseWorker;
    let resumeWorker;
    let continuingWorker;
    let gateTimeout;
    const workerGate = new Promise(resolve => { releaseWorker = resolve; });
    const workerIntercepted = new Promise(resolve => { resumeWorker = resolve; });
    const pauseWorker = route => {
      continuingWorker = workerGate.then(() => route.continue());
      resumeWorker();
      return continuingWorker;
    };
    await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    await page.route(compileWorkerRoute, pauseWorker, { times: 1 });
    try {
      await controls('Compile').click();
      await Promise.all([buildSpinner.waitFor(), Promise.race([
        workerIntercepted,
        new Promise((_, reject) => {
          gateTimeout = setTimeout(() => reject(new Error('Compile worker request was not intercepted')), 8_000);
        }),
      ])]);
      assert.equal(await buildAction.getAttribute('aria-busy'), 'true');
      assert.equal(await buildAction.getAttribute('aria-label'), 'Compiling…');
      assert.equal(await buildAction.isDisabled(), true);
      assert.equal(await buildAction.locator('.pg-build-label').isVisible(), false);
      assert.equal(await panel.getByRole('button', { name: 'Cancel', exact: true }).count(), 0);
      assert.deepEqual(await buildActionSize(), initialSize);
      assert.equal(await buildSpinner.evaluate(el => getComputedStyle(el).animationName === 'none'), reducedMotion);
    } finally {
      clearTimeout(gateTimeout);
      releaseWorker();
      await continuingWorker;
      await page.unroute(compileWorkerRoute, pauseWorker);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
  }
  await checkBusyBuild();
  assert.equal(await outputTab.getAttribute('aria-selected'), 'true');
  await page.locator('.pg-log-block').waitFor();
  await panel.getByText('Build succeeded. Your .amxx file is ready.', { exact: true }).waitFor();
  await buildSpinner.waitFor({ state: 'detached' });
  assert.equal(await buildAction.getAttribute('aria-busy'), 'false');
  assert.equal(await controls('Compile').isEnabled(), true);
  await stockFlow.waitFor({state: 'hidden'});
  await lintTab.click();
  await stockFlow.waitFor();
  await page.locator('.pg-log-block').waitFor({state: 'hidden'});
  const selectedStock = await compilerSelect.inputValue();
  const alternate = await compilerSelect.locator('option').evaluateAll(options =>
    options.find(option => option.value !== '' && !option.selected)?.value);
  assert.ok(alternate);
  await selectCompiler(alternate);
  await stockFlow.waitFor({state: 'hidden'});
  await controls('Lint').click();
  await page.getByText('Lint found no issues', {exact: false}).waitFor();
  await selectCompiler(selectedStock);
  await enterCode('#include <amxmodx>\npublic plugin_init() {\n  no_such_demo();\n}\n', 'no_such_demo');
  await checkBusyBuild({ reducedMotion: true });
  await page.locator('.pg-log-block').getByRole('button', { name: /no_such_demo/ }).first().waitFor();
  await panel.getByText('Build failed. See compiler output below.', { exact: true }).waitFor();
  await buildSpinner.waitFor({ state: 'detached' });
  assert.equal(await buildAction.getAttribute('aria-busy'), 'false');
  assert.equal(await controls('Compile').isEnabled(), true);
  await content.press('Control+Home');
  await content.press('F8');
  await page.getByRole('button', { name: 'Ln 3, Col 1', exact: true }).waitFor();

  const callbackRule = page.getByLabel('Missing callback in verified stock AMXX SDK');
  const callbackFinding = page.getByRole('button', { name: /amxx\.missing-literal-callback.*RoundTimre/ });
  await controls('Lint settings').click();
  assert.equal(await callbackRule.inputValue(), 'error');
  await callbackRule.selectOption('off');
  await controls('Close settings').click();
  await enterCode('#include <amxmodx>\npublic plugin_init() {\n    set_task(1.0, "RoundTimre");\n}\n', 'RoundTimre');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await controls('Lint settings').click();
  assert.equal(await callbackRule.inputValue(), 'off');
  await callbackRule.selectOption('warning');
  await controls('Close settings').click();
  await controls('Lint').click();
  await callbackFinding.waitFor();
  await callbackFinding.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), '"RoundTimre"');
  await controls('Lint settings').click();
  await callbackRule.selectOption('off');
  await controls('Close settings').click();
  const formatArgumentsRule = page.getByLabel('Missing format arguments');
  const arityFinding = page.getByRole('button', { name: /amxx\.literal-format.*only 0 supplied/ });
  const printCode = '#include <amxmodx>\npublic plugin_init() {\n    server_print("%s");\n    server_print("100%%");\n}\n';
  await enterCode(printCode, '100%%');
  await controls('Lint settings').click();
  assert.equal(await formatArgumentsRule.inputValue(), 'error');
  await controls('Close settings').click();
  await controls('Lint').click();
  await arityFinding.waitFor();
  assert.equal(await arityFinding.count(), 1);
  const ruleLink = page.getByRole('link', { name: /Documentation for amxx\.literal-format/ });
  assert.equal(await ruleLink.getAttribute('href'), '/docs/reference/pawn-lint/#amxx.literal-format');
  await arityFinding.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), '"%s"');
  await enterCode(printCode.replace('server_print("%s");', 'server_print("%s", "text");'), '100%%');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await enterCode('// pawnlint-disable-file amxx.literal-format -- test fixture\n' + printCode, 'test fixture');
  const suppressionLine = content.locator('.cm-line').filter({ hasText: 'pawnlint-disable-file' });
  await suppressionLine.hover({ position: { x: 80, y: 7 } });
  const suppressionLink = page.getByRole('link', { name: 'Read suppression examples (opens in a new tab)' });
  await suppressionLink.waitFor();
  assert.equal(await suppressionLink.getAttribute('href'), '/docs/reference/pawn-lint/#pawnlint-disable-file');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await enterCode(printCode.replace('    server_print("%s");', '    // pawnlint-disable-next-line amxx.literal-format -- test fixture\n    server_print("%s");'), 'pawnlint-disable-next-line');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await controls('Lint settings').click();
  await formatArgumentsRule.selectOption('off');
  await controls('Close settings').click();
  const stockRules = page.getByRole('group', { name: 'AMX Mod X SDK rules', exact: true });

  const formatType = stockRules.getByLabel('Literal type does not match the format specifier');
  const callbackArity = stockRules.getByLabel('Callback requires more parameters than AMXX passes');
  const badType = page.getByRole('button', { name: /amxx\.literal-format-type.*scalar value/ });
  const badCallback = page.getByRole('button', { name: /amxx\.literal-callback-arity.*FrameHook.*only 0/ });
  const signatures = [
    '#include <amxmodx>', '#include <fakemeta>',
    'public FrameHook(extra) {}', 'public GoodCommand(id) {}',
    'public plugin_init() {', '    fmt("Temperature %d", "warm");',
    '    register_forward(FM_GetGameDescription, "FrameHook");',
    '    register_clcmd("demo", "GoodCommand");', '}',
  ].join('\n') + '\n';
  await controls('Lint settings').click();
  assert.equal(await formatType.inputValue(), 'error');
  assert.equal(await callbackArity.inputValue(), 'error');
  await formatType.selectOption('off');
  await callbackArity.selectOption('off');
  await controls('Close settings').click();
  await enterCode(signatures, 'GoodCommand');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await controls('Lint settings').click();
  assert.equal(await formatType.inputValue(), 'off');
  assert.equal(await callbackArity.inputValue(), 'off');
  await formatType.selectOption('warning');
  await callbackArity.selectOption('warning');
  await controls('Close settings').click();
  await controls('Lint').click();
  await badType.waitFor();
  await badCallback.waitFor();
  assert.equal(await page.getByRole('button', { name: /amxx\.literal-callback-arity/ }).count(), 1);
  await badType.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), '"warm"');
  const badCallbackParameter = content.locator('.cm-line').filter({ hasText: 'public FrameHook' })
    .locator('.cm-lintRange-warning').filter({ hasText: /^extra$/ });
  await badCallbackParameter.waitFor();
  await badCallback.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'extra');
  const hamSignatures = [
    '#include <amxmodx>', '#include <hamsandwich>',
    'public WrongJump(id, extra) {}', 'public GoodJump(id) {}',
    'public plugin_init() {',
    '    RegisterHam(Ham_Player_Jump, "player", "WrongJump");',
    '    RegisterHam(Ham_Player_Jump, "player", "GoodJump");', '}',
  ].join('\n') + '\n';
  await enterCode(hamSignatures, 'GoodJump');
  await controls('Lint').click();
  const badHam = page.getByRole('button', { name: /amxx\.literal-callback-arity.*WrongJump.*only 1/ });
  await badHam.waitFor();
  assert.equal(await page.getByRole('button', { name: /amxx\.literal-callback-arity/ }).count(), 1);
  const badHamParameter = content.locator('.cm-line').filter({ hasText: 'public WrongJump' })
    .locator('.cm-lintRange-warning').filter({ hasText: /^extra$/ });
  await badHamParameter.waitFor();
  await badHam.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'extra');
  await controls('Lint settings').click();
  await formatType.selectOption('off');
  await callbackArity.selectOption('off');
  await controls('Close settings').click();
  const emptyArrayRule = stockRules.getByLabel('Read from a known-empty Array');
  const emptyArrayFinding = page.getByRole('button', { name: /amxx\.empty-array-read.*empty array/ });
  await controls('Lint settings').click();
  assert.equal(await emptyArrayRule.inputValue(), 'error');
  await emptyArrayRule.selectOption('off');
  await controls('Close settings').click();
  await enterCode('#include <amxmodx>\npublic plugin_init() {\n    new Array:items = ArrayCreate(1, 16);\n    return ArrayGetCell(items, 0);\n}\n', 'ArrayGetCell(items, 0)');
  await controls('Lint').click();
  await page.getByText('Lint found no issues', { exact: false }).waitFor();
  await controls('Lint settings').click();
  assert.equal(await emptyArrayRule.inputValue(), 'off');
  await emptyArrayRule.selectOption('warning');
  assert.equal(await stockRules.getByLabel(/ArraySize after ArrayDestroy/).inputValue(), 'error');
  assert.equal(await stockRules.getByLabel(/TrieGetSize after TrieDestroy/).inputValue(), 'error');
  assert.equal(await stockRules.getByLabel(/GetPackPosition after DestroyDataPack/).inputValue(), 'error');
  await controls('Close settings').click();
  await controls('Lint').click();
  await emptyArrayFinding.waitFor();
  await emptyArrayFinding.click();
  assert.equal(await page.evaluate(() => getSelection().toString()), '0');
  await controls('Lint settings').click();
  await emptyArrayRule.selectOption('off');
  await controls('Close settings').click();

  await enterCode(code, 'unused_func');
  await addFile('lib/test.inc', '// TODO: side file · Player player_id @player', '@player');
  const breadcrumbs = page.getByRole('navigation', { name: 'Active file path' });
  assert.equal(await breadcrumbs.getByRole('button', { name: 'Reveal lib/test.inc in Explorer' }).getAttribute('aria-current'), 'location');
  await controls('Explorer view').click();
  await page.locator('#pg-explorer').waitFor({ state: 'hidden' });
  await breadcrumbs.getByRole('button', { name: 'Reveal lib in Explorer', exact: true }).press('Enter');
  const folderRow = page.locator('.pg-tree-file[data-path="lib"]');
  await folderRow.click({button: 'right'});
  await page.getByRole('menuitem', { name: 'Find in Folder…', exact: true }).click();
  const workspaceSearch = page.getByRole('searchbox', { name: 'Search text in workspace' });
  await workspaceSearch.fill('TODO');
  const workspaceResults = page.getByRole('list', { name: 'Workspace search results' });
  await workspaceResults.getByRole('button', { name: /^lib\/test\.inc,/ }).waitFor();
  assert.equal(await workspaceResults.getByRole('button').count(), 1);
  await controls('Search all files').click();
  await workspaceResults.getByRole('button', { name: /^plugin\.sma,/ }).waitFor();
  assert.equal(await workspaceResults.getByRole('button').count(), 2);
  assert.equal(await workspaceSearch.evaluate(el => el === document.activeElement), true);
  await workspaceSearch.fill('player');
  assert.equal(await workspaceResults.getByRole('button').count(), 3);
  const wholeWord = controls('Match whole word');
  assert.equal(await wholeWord.getAttribute('aria-pressed'), 'false');
  await wholeWord.press('Space');
  assert.equal(await wholeWord.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await workspaceResults.locator('mark').allTextContents(), ['Player']);
  await controls('Match case').press('Space');
  await workspaceResults.waitFor({state: 'hidden'});
  await controls('Match case').press('Space');
  await workspaceResults.waitFor();
  await workspaceSearch.press('Enter');
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Player');
  await workspaceSearch.press('Escape');
  await folderRow.click({button: 'right'});
  await page.getByRole('menuitem', { name: 'Find in Folder…', exact: true }).click();
  assert.equal(await wholeWord.getAttribute('aria-pressed'), 'true');
  await wholeWord.press('Space');
  await workspaceSearch.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-path') === 'lib');
  assert.equal(await folderRow.getAttribute('aria-expanded'), 'true');
  await breadcrumbs.getByRole('button', { name: 'Reveal lib/test.inc in Explorer' }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-path') === 'lib/test.inc');
  assert.equal(await content.getAttribute('aria-label'), 'Edit lib/test.inc');
  const analysis = `#pragma semicolon 1
enum Badge:BadgeCount { FirstBadge };
static stock abandoned() { return 7; }
score() { return 1; }
stock adjust(score) { return score; }
public pick(flag) {
    if (flag) {
        return 2;
    } else {
        exit 3;
    }
    return 4;
}
public main() {
    new Badge:tagged = Badge:1;
    return score() + adjust(_:Badge:Badge:tagged) + pick(1);
}
`;
  await addFile('analysis.sma', analysis, 'abandoned');
  await controls('Lint').click();
  const result = page.locator('.pg-pawn-lint button').filter({ hasText: 'style.todo-comment' }).filter({ hasText: 'plugin.sma' });
  await page.locator('.pg-pawn-lint button').filter({ hasText: 'lib/test.inc' }).waitFor();
  for (const [rule, severity, line, selected] of [
    ['scope.unused-private-stock', 'warning', 3, 'abandoned'],
    ['scope.parameter-shadows-function', 'warning', 5, 'score'],
    ['flow.unreachable-after-branch', 'error', 12, 'return'],
    ['tags.repeated-cast', 'warning', 16, 'Badge:'],
  ]) {
    const finding = page.locator('.pg-pawn-lint button').filter({ hasText: rule });
    await finding.waitFor();
    assert.match(await finding.textContent(), new RegExp(`analysis\\.sma:${line}:\\d+`));
    assert.match(await finding.textContent(), new RegExp(`${severity} · `));
    await finding.click();
    assert.equal(await content.getAttribute('aria-label'), 'Edit analysis.sma');
    assert.equal(await page.evaluate(() => getSelection().toString()), selected);
  }
  await page.getByRole('tab', { name: 'plugin.sma', exact: true }).click();
  await content.press('Control+Home');
  await content.press('F8');
  assert.match(await page.evaluate(() => getSelection().toString()), /TODO/);
  await content.press('F8');
  assert.equal(await content.getAttribute('aria-label'), 'Edit lib/test.inc');
  await content.press('Shift+F8');
  assert.equal(await content.getAttribute('aria-label'), 'Edit plugin.sma');

  const findingsFilter = page.getByRole('searchbox', { name: 'Filter lint findings' });
  await findingsFilter.fill('LIB/TEST.INC TODO');
  const visibleFindings = page.getByRole('list', { name: 'Pawn lint findings' }).getByRole('button');
  assert.equal(await visibleFindings.count(), 1);
  assert.match(await visibleFindings.first().textContent(), /lib\/test\.inc/);
  const copyFindings = controls('Copy findings');
  await copyFindings.click();
  await page.getByText('Shown lint findings copied.', { exact: true }).waitFor();
  const copiedFiltered = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copiedFiltered, /^lib\/test\.inc:\d+:\d+: warning \[style\.todo-comment\] /);
  assert.equal(copiedFiltered.split('\n').length, 1);
  assert.doesNotMatch(copiedFiltered, /plugin\.sma|analysis\.sma/);
  assert.ok(await page.locator('.cm-lint-marker-warning').count(), 'Filtering must leave editor marks intact');
  await content.press('F8');
  assert.equal(await content.getAttribute('aria-label'), 'Edit lib/test.inc');
  await findingsFilter.fill('no-matching-finding');
  await page.getByText('No lint findings match this filter.', { exact: true }).waitFor();
  assert.equal(await copyFindings.isEnabled(), false);
  assert.equal(await page.getByText('Shown lint findings copied.', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), copiedFiltered);
  await controls('Clear filter').click();
  assert.equal(await findingsFilter.inputValue(), '');
  assert.equal(await findingsFilter.evaluate(element => element === document.activeElement), true);
  await copyFindings.click();
  await page.getByText('Shown lint findings copied.', { exact: true }).waitFor();
  const copiedAll = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copiedAll, /^plugin\.sma:\d+:\d+:/m);
  assert.match(copiedAll, /^analysis\.sma:\d+:\d+:/m);
  assert.match(copiedAll, /^lib\/test\.inc:\d+:\d+:/m);
  await result.click();
  const match = /plugin\.sma:(\d+):(\d+)/.exec(await result.textContent());
  assert.equal(Number(match[1]), 2);
  const line = before[1];
  const byteCol = Number(match[2]) - 1;
  const offset = Buffer.from(line).subarray(0, byteCol).toString().length;
  const selectionStart = await content.evaluate(element => {
    const selection = window.getSelection();
    const line = selection.anchorNode?.parentElement?.closest('.cm-line');
    const range = document.createRange();
    range.selectNodeContents(line);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString().length;
  });
  assert.equal(selectionStart, offset);
  assert.deepEqual(await content.locator('.cm-line').allTextContents(), before);
  await content.press('End');
  await page.keyboard.type('x');
  assert.equal(await page.locator('.pg-pawn-lint').count(), 0);
  await controls('Lint').click();
  await page.locator('.pg-pawn-lint button').filter({ hasText: 'lib/test.inc' }).waitFor();
  await page.getByRole('tab', { name: 'test.inc', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Rename/ }).click();
  await page.locator('#pg-file-name').fill('lib/renamed.inc');
  await page.locator('#pg-file-name').press('Enter');
  await page.waitForFunction(() => !document.querySelector('.pg-pawn-lint'));
  await controls('Lint').click();
  const renamedFinding = page.locator('.pg-pawn-lint button').filter({ hasText: 'lib/renamed.inc' });
  await renamedFinding.waitFor();
  assert.equal(await page.locator('.pg-pawn-lint button').filter({ hasText: 'lib/test.inc' }).count(), 0);

  // Hold the real WASM fetch, then edit the source before it could return.
  let markStarted;
  let release;
  const started = new Promise(resolve => { markStarted = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  await page.route(/\/pawn-tools-[a-f0-9]+-r\d+\.wasm$/, async route => {
    markStarted();
    await held;
    await route.continue().catch(() => undefined);
  }, { times: 1 });
  await page.getByRole('tab', { name: 'plugin.sma', exact: true }).click();
  await enterCode(code, 'unused_func');
  await controls('Format').click();
  await Promise.race([started, page.waitForTimeout(8000).then(() => { throw new Error('Pending WASM request did not start'); })]);
  try {
    await content.press('Control+End');
    await page.keyboard.insertText('// edit during formatting');
    await page.getByText('Source changed. Run lint again to refresh findings.').waitFor();
    assert.match(await content.textContent(), /edit during formatting/);
    assert.deepEqual((await content.locator('.cm-line').allTextContents()).slice(0, 4), before.slice(0, 4));
    assert.equal(await controls('Cancel Pawn tools').count(), 0);
  } finally { release(); }

  await page.reload();
  await controls('Lint settings').click();
  assert.equal(await scope.inputValue(), 'workspace');
  assert.equal(await warningRule.inputValue(), 'warning');
  await controls('Close settings').click();
  await controls('Format settings').click();
  assert.equal(await page.getByLabel('Indent width').inputValue(), '2');
  await controls('Close settings').click();
  assert.doesNotMatch(await content.textContent(), /unused_func/);
  // Both panes share the real compiler/linter but keep independent file and undo state.
  await enterCode(stockSource, 'new flag');
  const sideSource = 'stock side(){\nreturn 1; // TODO: side file\n}\n';
  await addFile('lib/test.inc', sideSource, 'side file');
  const side = page.getByRole('textbox', { name: 'Edit lib/test.inc' });
  const primary = page.getByRole('textbox', { name: 'Edit plugin.sma' });
  const pane = editor => page.locator('.pg-editor-pane').filter({ has: editor });
  await controls('Split editor').click();
  await primary.waitFor();
  assert.equal(await page.locator('.pg-editor-pane').count(), 2);
  const primaryBefore = await primary.locator('.cm-line').allTextContents();
  const sideBefore = await side.locator('.cm-line').allTextContents();

  const sideFind = pane(side).getByRole('textbox', { name: 'Find', exact: true });
  const primaryFind = pane(primary).getByRole('textbox', { name: 'Find', exact: true });
  await side.press('Control+f');
  await sideFind.waitFor();
  assert.equal(await primaryFind.count(), 0);
  await sideFind.fill('');
  await sideFind.pressSequentially('side file');
  await sideFind.press('Enter');
  assert.equal(await page.evaluate(() => getSelection().toString()), 'side file');
  const sideReplace = pane(side).getByRole('textbox', { name: 'Replace', exact: true });
  await sideReplace.pressSequentially('side note');
  await pane(side).getByRole('button', { name: 'replace all', exact: true }).click();
  assert.match(await side.textContent(), /side note/);
  assert.deepEqual(await primary.locator('.cm-line').allTextContents(), primaryBefore);
  await sideFind.press('Escape');
  await sideFind.waitFor({state: 'hidden'});
  assert.equal(await side.evaluate(el => el === document.activeElement), true);
  await side.press('Control+z');
  assert.deepEqual(await side.locator('.cm-line').allTextContents(), sideBefore);

  await primary.focus();
  await controls('Command Palette').click();
  const searchFileCommand = page.getByRole('combobox', { name: 'Search Playground commands' });
  await searchFileCommand.fill('>Find in Current File');
  await searchFileCommand.press('Enter');
  await primaryFind.waitFor();
  assert.equal(await sideFind.count(), 0);
  await primaryFind.press('Escape');
  await primaryFind.waitFor({state: 'hidden'});
  await side.click({button: 'right'});
  await page.getByRole('menuitem', { name: /Find in Current File/ }).click();
  await sideFind.waitFor();
  await sideFind.press('Escape');
  await sideFind.waitFor({state: 'hidden'});

  await side.focus();
  await controls('Format').click();
  await page.getByText('Formatted lib/test.inc.', {exact: false}).waitFor();
  assert.match((await side.locator('.cm-line').allTextContents())[1], /^ {2}return/);
  assert.deepEqual(await primary.locator('.cm-line').allTextContents(), primaryBefore);
  await primary.focus();
  await primary.press('Alt+Shift+f');
  await page.getByText('Formatted plugin.sma.', {exact: false}).waitFor();
  assert.match((await primary.locator('.cm-line').allTextContents())[3], /^ {2}new flag/);
  await side.press('Control+z');
  assert.deepEqual(await side.locator('.cm-line').allTextContents(), sideBefore);
  assert.notDeepEqual(await primary.locator('.cm-line').allTextContents(), primaryBefore);
  await primary.press('Control+z');
  assert.deepEqual(await primary.locator('.cm-line').allTextContents(), primaryBefore);

  await controls('Lint').click();
  await stockFlow.waitFor();
  await pane(primary).locator('.cm-lint-marker-error').first().waitFor();
  await pane(side).locator('.cm-lint-marker-warning').first().waitFor();
  await page.locator('.pg-pawn-lint button').filter({ hasText: 'lib/test.inc' }).click();
  assert.equal(await pane(side).getAttribute('data-active'), 'true');
  await stockFlow.click();
  assert.equal(await pane(primary).getAttribute('data-active'), 'true');
  const divider = page.getByRole('separator', { name: 'Resize split editors' });
  assert.equal(await divider.evaluate(el => el.getBoundingClientRect().width), 4);
  await divider.press('ArrowRight');
  assert.equal(await divider.getAttribute('aria-valuenow'), '55');
  const boundary = await divider.boundingBox();
  assert.ok(boundary);
  await page.mouse.move(boundary.x + boundary.width / 2, boundary.y + 20);
  await page.mouse.down();
  await page.mouse.move(boundary.x + 45, boundary.y + 20);
  await page.mouse.up();
  assert.ok(Number(await divider.getAttribute('aria-valuenow')) > 55);
  await divider.press('Home');
  assert.equal(await divider.getAttribute('aria-valuenow'), '25');
  await divider.press('End');
  assert.equal(await divider.getAttribute('aria-valuenow'), '75');
  await divider.dblclick();
  assert.equal(await divider.getAttribute('aria-valuenow'), '50');
  await divider.press('Shift+ArrowRight');
  assert.equal(await divider.getAttribute('aria-valuenow'), '60');
  const paletteForSplit = page.getByRole('combobox', { name: 'Search Playground commands' });
  const switchPane = page.getByRole('option', { name: 'Focus Other Editor', exact: true });
  const cursorLabel = page.getByRole('button', { name: /^Ln \d+, Col \d+$/ });
  // Leave each pane at a different cursor before switching using only keys.
  await side.press('Control+Home');
  await side.press('ArrowRight');
  const sideCursor = await cursorLabel.innerText();
  await primary.press('Control+End');
  const mainCursor = await cursorLabel.innerText();
  assert.notEqual(sideCursor, mainCursor);
  await primary.press('F1');
  await paletteForSplit.fill('>Focus Other Editor');
  await switchPane.waitFor();
  await paletteForSplit.press('Enter');
  assert.equal(await side.evaluate(el => document.activeElement === el), true);
  assert.equal(await cursorLabel.innerText(), sideCursor);
  assert.equal(await pane(side).getAttribute('data-active'), 'true');
  await side.press('F1');
  await paletteForSplit.fill('>Focus Other Editor');
  await paletteForSplit.press('Enter');
  assert.equal(await primary.evaluate(el => document.activeElement === el), true);
  assert.equal(await cursorLabel.innerText(), mainCursor);
  assert.deepEqual(await primary.locator('.cm-line').allTextContents(), primaryBefore);
  assert.deepEqual(await side.locator('.cm-line').allTextContents(), sideBefore);
  assert.equal(await divider.getAttribute('aria-valuenow'), '60');
  await stockFlow.waitFor();
  await controls('Fullscreen').click();
  await controls('Exit fullscreen').waitFor();
  assert.equal(await page.locator('.pg-editor-pane').count(), 2);
  assert.equal(await page.locator('.pg-editor-group').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  await page.keyboard.press('Escape');
  await controls('Fullscreen').waitFor();
  await controls('Join editors').click();
  assert.equal(await page.locator('.pg-editor-pane').count(), 1);
  assert.equal(await primary.isVisible(), true);
  await primary.press('F1');
  await paletteForSplit.fill('>Focus Other Editor');
  assert.equal(await switchPane.count(), 0);
  await paletteForSplit.press('Escape');
  assert.equal(await primary.evaluate(el => document.activeElement === el), true);
  await addFile('sibling.inc', '// separate pane choice', 'separate pane choice');
  const third = page.getByRole('textbox', { name: 'Edit sibling.inc' });
  await page.getByRole('tab', { name: 'plugin.sma', exact: true }).click();
  await page.locator('.pg-tree-file[data-path="lib/test.inc"]').click({button: 'right'});
  await page.getByRole('menuitem', { name: 'Open to the Side' }).click();
  await side.waitFor();
  assert.equal(await pane(side).getAttribute('data-active'), 'true');
  assert.equal(await primary.isVisible(), true);
  assert.equal(await third.isVisible(), false);
  await controls('Join editors').click();
  assert.equal(await side.isVisible(), true);
  await side.press('Control+p');
  const choose = page.getByRole('combobox', { name: 'Search workspace files' });
  await choose.fill('sibling.inc:1:4');
  await choose.press('Control+Enter');
  await third.waitFor();
  assert.equal(await pane(third).getAttribute('data-active'), 'true');
  assert.equal(await side.isVisible(), true);
  await page.getByRole('button', { name: 'Ln 1, Col 4', exact: true }).waitFor();
  await controls('Join editors').click();
  await page.locator('.pg-tree-file[data-path="lib/test.inc"]').click({modifiers: ['Alt']});
  await side.waitFor();
  assert.equal(await third.isVisible(), true);
  assert.equal(await pane(side).getAttribute('data-active'), 'true');
  await page.setViewportSize({width: 425,height: 800});
  await controls('Join editors').waitFor({state: 'hidden'});
  assert.equal(await page.locator('.pg-editor-pane').count(), 1);
  assert.equal(await side.isVisible(), true);
  assert.deepEqual(await side.locator('.cm-line').allTextContents(), sideBefore);
  await controls('Format').click();
  await page.locator('.pg-tool-feedback [role=status]').filter({hasText: /format/i}).waitFor();
  await page.setViewportSize({width: 1280,height: 900});
  await page.reload();
  await content.waitFor();
  assert.equal(await page.locator('.pg-editor-pane').count(), 1);
  assert.doesNotMatch(await content.textContent(), /new flag/);
  await addFile('layout-test.inc', '// layout only', 'layout only');
  await controls('Split editor').click();
  await divider.waitFor();
  assert.equal(await divider.getAttribute('aria-valuenow'), '60');
  await controls('Editor settings').click();
  await controls('Reset panel layout').click();
  await controls('Close settings').click();
  assert.equal(await divider.getAttribute('aria-valuenow'), '50');
  const layoutFile = page.getByRole('textbox', { name: 'Edit layout-test.inc' });
  await page.getByRole('tab', { name: 'layout-test.inc', exact: true }).click();
  const longLine = '// ' + 'word wrap preserves source '.repeat(60).trimEnd();
  await layoutFile.press('Control+a');
  await page.keyboard.insertText(longLine);
  const wrappedLine = layoutFile.locator('.cm-line');
  const unwrappedHeight = await wrappedLine.evaluate(el => el.getBoundingClientRect().height);
  assert.equal(await layoutFile.evaluate(el => getComputedStyle(el).whiteSpace), 'pre');
  await layoutFile.press('Alt+z');
  await page.waitForFunction(() => [...document.querySelectorAll('.pg-editor-pane .cm-content')]
    .every(el => getComputedStyle(el).whiteSpace === 'break-spaces'));
  assert.ok(await wrappedLine.evaluate(el => el.getBoundingClientRect().height) > unwrappedHeight * 2);
  assert.deepEqual(await wrappedLine.allTextContents(), [longLine]);
  await controls('Command Palette').click();
  const commandInput = page.getByRole('combobox', { name: 'Search Playground commands' });
  await commandInput.fill('>Toggle Word Wrap');
  await commandInput.press('Enter');
  assert.equal(await layoutFile.evaluate(el => getComputedStyle(el).whiteSpace), 'pre');
  await controls('Editor settings').click();
  await page.getByRole('checkbox', { name: 'Word wrap' }).check();
  await controls('Close settings').click();
  await page.reload();
  await content.waitFor();
  assert.equal(await content.evaluate(el => getComputedStyle(el).whiteSpace), 'break-spaces');
  assert.doesNotMatch(await content.textContent(), /word wrap preserves source/);
  await addFile('restore-tab.inc', '// closed editor\n// keep this line\n', 'keep this line');
  const restoreFile = page.getByRole('textbox', { name: 'Edit restore-tab.inc', exact: true });
  const restoreTab = page.getByRole('tab', { name: 'restore-tab.inc', exact: true });
  await restoreFile.press('Control+Home');
  await restoreFile.press('ArrowDown');
  await restoreFile.press('ArrowRight');
  await page.getByRole('button', { name: 'Ln 2, Col 2', exact: true }).waitFor();
  await controls('Close restore-tab.inc').click();
  await restoreTab.waitFor({state: 'hidden'});
  await controls('Command Palette').click();
  await commandInput.fill('>Reopen Closed Editor');
  await page.getByRole('option', { name: 'Reopen Closed Editor', exact: true }).waitFor();
  await commandInput.press('Enter');
  await restoreTab.waitFor();
  await page.getByRole('button', { name: 'Ln 2, Col 2', exact: true }).waitFor();
  assert.match(await restoreFile.innerText(), /keep this line/);
  await controls('Command Palette').click();
  await commandInput.fill('>Reopen Closed Editor');
  await page.getByText('No matching commands.', {exact: true}).waitFor();
  await commandInput.press('Escape');
  await page.setViewportSize({width: 425,height: 800});
  const explorerActivity = page.getByRole('group', {name:'Workspace activities'}).getByRole('button', {name:'Explorer view',exact:true});
  assert.equal(await chrome.getByRole('button', {name:/^Explorer(?: view)?$/}).count(), 0);
  const tree = page.getByRole('list', {name:'Workspace files and folders',exact:true});
  await tree.waitFor();
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  await tree.waitFor({state:'hidden'});
  assert.equal(await explorerActivity.getAttribute('aria-pressed'), 'false');
  await page.getByRole('textbox',{name:'Edit plugin.sma',exact:true}).waitFor();
  await explorerActivity.click();
  await tree.waitFor();
  await tree.locator('.pg-tree-file[data-path="restore-tab.inc"]').press('Enter');
  await tree.waitFor({state:'hidden'});
  await restoreFile.waitFor();
  assert.match(await restoreFile.innerText(), /keep this line/);
  await page.setViewportSize({width: 1280,height: 900});
  await tree.waitFor();
  assert.equal(await explorerActivity.getAttribute('aria-pressed'), 'true');
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  await controls('New folder').click();
  await page.locator('#pg-file-name').fill('zip-empty/deep');
  await page.locator('#pg-file-name').press('Enter');
  await tree.locator('.pg-tree-file[data-path="zip-empty"]').waitFor();
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  await addFile('zip-sources/helper.inc', '// unsaved zip 🐱\n', 'unsaved zip');
  const pendingZip = page.waitForEvent('download');
  await controls('Download workspace ZIP').click();
  const zipDownload = await pendingZip;
  assert.equal(zipDownload.suggestedFilename(), 'plugin-workspace.zip');
  const zip = await readFile(await zipDownload.path());
  const end = zip.length - 22;
  const central = zip.readUInt32LE(end + 16);
  const exported = new Map();
  for (let cursor = central; cursor < end;) {
    assert.equal(zip.readUInt32LE(cursor), 0x02014b50);
    const length = zip.readUInt16LE(cursor + 28);
    const offset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + length);
    const size = zip.readUInt32LE(cursor + 24);
    exported.set(name, zip.toString('utf8', offset + 30 + length, offset + 30 + length + size));
    cursor += 46 + length;
  }
  assert.deepEqual([...exported.keys()], [
    'plugin.sma', 'restore-tab.inc', 'zip-empty/', 'zip-empty/deep/', 'zip-sources/', 'zip-sources/helper.inc',
  ]);
  assert.equal(exported.get('zip-sources/helper.inc'), '// unsaved zip 🐱\n');
  assert.match(exported.get('restore-tab.inc'), /keep this line/);
  assert.equal(exported.get('zip-empty/deep/'), '');
  await controls('Lint settings').click();
  await scope.selectOption('file');
  await formatArgumentsRule.selectOption('error');
  await liveLint.setChecked(true);
  await controls('Close settings').click();
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  await addFile('fmt-contract.inc', '// pawnlint-format 2 4\nnative notify(id, const text[], flags, any:...);\n', 'native notify');
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  const projectCall = '#include "fmt-contract.inc"\npublic example() { notify(0, "%d", 0); }\n';
  await enterCode(projectCall, 'notify(0,');
  await page.locator('.cm-lintRange-error').first().waitFor();
  await controls('Lint').click();
  await arityFinding.waitFor();
  assert.match(await arityFinding.innerText(), /notify format describes 1 variadic arguments; only 0 supplied/);
  await enterCode(projectCall.replace('"%d", 0);', '"%d", 0, 7);'), '0, 7');
  await arityFinding.waitFor({ state: 'hidden' });
  await addFile('api/fmt-contract.inc', '// pawnlint-format 2 4\nnative notify(id, const text[], flags, any:...);\n', 'native notify');
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  const mixedCall = '#include <amxmodx>\n' + projectCall.replace('fmt-contract.inc', 'api/fmt-contract.inc')
    .replace('notify(0, "%d", 0);', 'notify(0, "%d", 0); server_print("%s");');
  await enterCode(mixedCall, 'server_print');
  const mixedCustom = arityFinding.filter({ hasText: 'notify format' });
  const mixedStock = arityFinding.filter({ hasText: 'server_print format' });
  await Promise.all([mixedCustom.waitFor(), mixedStock.waitFor()]);
  await enterCode(mixedCall.replace('"%d", 0);', '"%d", 0, 7);')
    .replace('server_print("%s");', 'server_print("%s", "ok");'), '"ok"');
  await Promise.all([mixedCustom.waitFor({ state: 'hidden' }), mixedStock.waitFor({ state: 'hidden' })]);
  await addFile('ordinary.inc', 'native custom_notify(const text[], any:...);\n', 'native custom_notify');
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  const ordinaryCall = '#include <amxmodx>\n#include "ordinary.inc"\npublic plugin_init() { custom_notify("%s"); show_hudmessage(0, "Score: %d"); }\n';
  const ordinaryHud = arityFinding.filter({ hasText: 'show_hudmessage format' });
  await enterCode(ordinaryCall, 'Score: %d');
  await ordinaryHud.waitFor();
  assert.equal(await arityFinding.count(), 1, 'Do not assume the unrelated native formats text');
  await enterCode(ordinaryCall.replace('"Score: %d");', '"Score: %d", 7);'), '7);');
  await ordinaryHud.waitFor({ state: 'hidden' });
  await controls('Lint').click();
  await page.getByText('Lint found no issues in plugin.sma with the current rules.', { exact: true }).waitFor();
  await addFile('guarded.inc', '// Ordinary header\n#if defined _notify_included\n#endinput\n#endif\n#define _notify_included\nnative custom_notify(const text[], any:...);\n', 'native custom_notify');
  await tree.locator('.pg-tree-file[data-path="plugin.sma"]').click();
  const guardedCall = ordinaryCall.replace('#include <amxmodx>\n#include "ordinary.inc"', '#include "guarded.inc"\n#include <amxmodx>');
  await enterCode(guardedCall, 'Score: %d');
  await ordinaryHud.waitFor();
  assert.equal(await arityFinding.count(), 1, 'Guarded headers do not turn an ordinary native into a formatter');
  await enterCode(guardedCall.replace('"Score: %d");', '"Score: %d", 7);'), '7);');
  await ordinaryHud.waitFor({ state: 'hidden' });
  await controls('Lint').click();
  await page.getByText('Lint found no issues in plugin.sma with the current rules.', { exact: true }).waitFor();
  const wrapCall = '#include <amxmodx>\nstock make_text(out[], cap, const msg[], any:...) { return vformat(out, cap, msg, 4); }\n'
    + 'public plugin_init() { new b[64]; make_text(b, 63, "Score: %d"); }\n';
  const wrapFinding = arityFinding.filter({ hasText: 'make_text format' });
  await enterCode(wrapCall, 'Score: %d');
  await wrapFinding.waitFor();
  assert.equal(await arityFinding.count(), 1);
  await enterCode(wrapCall.replace('"Score: %d");', '"Score: %d", 7);'), '7);');
  await wrapFinding.waitFor({ state: 'hidden' });
  const logCall = '#include <amxmodx>\n'
    + 'stock audit(const msg[], any:...) { new buf[128]; vformat(buf, charsmax(buf), msg, 2); server_print("%s", buf); }\n'
    + 'public plugin_init() { audit("Score: %d"); }\n';
  const logFinding = arityFinding.filter({ hasText: 'audit format' });
  await enterCode(logCall, 'Score: %d');
  await logFinding.waitFor();
  assert.equal(await arityFinding.count(), 1);
  await enterCode(logCall.replace('"Score: %d");', '"Score: %d", 7);'), '7);');
  await logFinding.waitFor({ state: 'hidden' });
  const implicitLogCall = ['#include <amxmodx>', '#pragma semicolon 0',
    'stock audit(const msg[], any:...) {', 'new buf[128]',
    'vformat(buf, charsmax(buf), msg, 2)', 'server_print("%s", buf)', '}',
    'public plugin_init() {', 'audit("Score: %d")', '}', ''].join('\n');
  await enterCode(implicitLogCall, 'Score: %d');
  await logFinding.waitFor();
  assert.equal(await arityFinding.count(), 1);
  await enterCode(implicitLogCall.replace('"Score: %d")', '"Score: %d", 7)'), '7)');
  await logFinding.waitFor({ state: 'hidden' });
  await controls('Lint').click();
  await page.getByText('Lint found no issues in plugin.sma with the current rules.', { exact: true }).waitFor();
  assert.deepEqual(outbound, []);
  assert.deepEqual(errors, []);
  console.log('Real browser Pawn format/lint workflow passed');
} finally { await browser.close(); }
