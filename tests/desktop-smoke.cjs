const { _electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { unzipSync, strFromU8 } = require('fflate');
(async()=>{
  await fs.mkdir(path.resolve('tmp'),{recursive:true});await fs.mkdir(path.resolve('test-results'),{recursive:true});
  const runPath=await fs.mkdtemp(path.resolve('tmp/native-smoke-'));
  const filePath=path.join(runPath,'native-smoke.factory');
  const profilePath=path.join(runPath,'profile');
  await fs.mkdir(profilePath,{recursive:true});
  const app=await _electron.launch({args:['.'],env:{...process.env,FACTORY_TEST:'1',FACTORY_TEST_DATA:profilePath},timeout:30000});
  try {
    const page=await app.firstWindow();
    page.setDefaultTimeout(10000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.getByRole('heading',{name:'Object library',exact:true}).waitFor();
    const security=await app.evaluate(({BrowserWindow})=>{
      const prefs=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
      return {sandbox:prefs.sandbox,contextIsolation:prefs.contextIsolation,nodeIntegration:prefs.nodeIntegration};
    });
    assert.deepEqual(security,{sandbox:true,contextIsolation:true,nodeIntegration:false});
    const bridge=await page.evaluate(()=>({require:typeof window.require,process:typeof window.process,desktop:typeof window.desktop,keys:Object.keys(window.desktop||{}).sort()}));
    assert.equal(bridge.require,'undefined');assert.equal(bridge.process,'undefined');assert.equal(bridge.desktop,'object');
    assert.deepEqual(bridge.keys,['autosave','dirty','discardRecovery','open','recovery','save'].sort());
    const recovery=page.getByRole('dialog');
    if(await recovery.isVisible())await recovery.getByRole('button',{name:'Discard recovery',exact:true}).click();
    await page.getByTitle('Add Lathe',{exact:true}).click();
    await page.getByRole('textbox',{name:'Machine label',exact:true}).fill('Native save machine');
    await page.getByRole('textbox',{name:'Machine label',exact:true}).press('Tab');
    await app.evaluate(({dialog},target)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:target})},filePath);
    await page.getByRole('button',{name:'Save project',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Project saved.'}).waitFor();
    const bytes=await fs.readFile(filePath),entries=unzipSync(bytes),project=JSON.parse(strFromU8(entries['project.json']));
    assert.equal(project.options[0].layouts.ground.items.length,14);
    assert(project.options[0].layouts.ground.items.some(item=>item.label==='Native save machine'));
    // A second save must retain a valid previous file as its atomic backup.
    await page.getByRole('textbox',{name:'Machine label',exact:true}).fill('Native revised machine');
    await page.getByRole('textbox',{name:'Machine label',exact:true}).press('Tab');
    await page.getByRole('button',{name:'Dismiss notification',exact:true}).click();
    await page.getByRole('button',{name:'Save project',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Project saved.'}).waitFor();
    const backup=JSON.parse(strFromU8(unzipSync(await fs.readFile(filePath+'.bak'))['project.json']));
    assert(backup.options[0].layouts.ground.items.some(item=>item.label==='Native save machine'));
    // Opening must restore the saved version rather than merely leave the
    // already-visible data unchanged. Confirm replacement of this test edit.
    await page.getByRole('textbox',{name:'Machine label',exact:true}).fill('Unsaved temporary change');
    await page.getByRole('textbox',{name:'Machine label',exact:true}).press('Tab');
    assert.equal(await page.getByRole('textbox',{name:'Machine label',exact:true}).inputValue(),'Unsaved temporary change');
    await app.evaluate(({dialog},target)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[target]})},filePath);
    await page.locator('summary').filter({hasText:'File'}).click();
    assert.equal(await page.locator('details.dropdown').getAttribute('open'),'');
    await page.screenshot({path:'test-results/desktop-menu.png'});
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:/^Open project/}).click();
    await page.getByRole('heading',{name:'Plan details',exact:true}).waitFor();
    await page.getByRole('button',{name:'Objects on this floor',exact:true}).click();
    await page.getByRole('button',{name:/Native revised machine/}).waitFor();
    assert.equal(await page.getByRole('button',{name:/Unsaved temporary change/}).count(),0);
    await page.getByRole('button',{name:'Object library',exact:true}).click();
    await page.getByRole('button',{name:'Create machine card',exact:true}).click();
    const machineDialog=page.getByRole('dialog');
    await machineDialog.getByText('Import CAD geometry',{exact:true}).click();
    await machineDialog.getByLabel('Machine CAD file').setInputFiles(path.resolve('node_modules/occt-import-js/test/testfiles/cube-units/cube-mm.step'));
    await machineDialog.getByRole('img',{name:'Imported plan footprint'}).waitFor({timeout:50000});
    assert.equal(await machineDialog.getByRole('textbox',{name:'Length',exact:true}).inputValue(),'1000');
    assert.equal(await machineDialog.getByRole('textbox',{name:'Height (optional)',exact:true}).inputValue(),'1000');
    await machineDialog.getByRole('button',{name:'Close dialog',exact:true}).click();
    const previousProject=await fs.readFile(filePath);
    const importedPath=path.join(runPath,'imported-floor.factory');
    const floorDxf=[0,'SECTION',2,'HEADER',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',8,'WALLS',90,4,70,1,10,0,20,0,10,9000,20,0,10,9000,20,6000,10,0,20,6000,0,'ENDSEC',0,'EOF'].join('\n')+'\n';
    await page.getByRole('button',{name:'LayoutLab, new or open project',exact:true}).click();
    await page.getByRole('button',{name:'Import floor plan',exact:true}).click();
    const floorDialog=page.getByRole('dialog',{name:'Import floor plan',exact:true});
    await floorDialog.getByLabel('Floor plan file',{exact:true}).setInputFiles({name:'Imported floor.dxf',mimeType:'application/dxf',buffer:Buffer.from(floorDxf)});
    await floorDialog.getByRole('button',{name:'Open imported plan',exact:true}).click();
    await page.getByRole('button',{name:'Imported floor',exact:true}).waitFor();
    await app.evaluate(({dialog},target)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:target})},importedPath);
    await page.getByRole('button',{name:'Save project',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Project saved.'}).waitFor();
    const importedProject=JSON.parse(strFromU8(unzipSync(await fs.readFile(importedPath))['project.json']));
    assert.equal(importedProject.name,'Imported floor');
    assert.equal(importedProject.buildings[0].floors[0].walls.length,4);
    assert.deepEqual(await fs.readFile(filePath),previousProject);
    assert.deepEqual(errors,[]);
    await page.screenshot({path:'test-results/desktop-native.png'});
    console.log('Desktop smoke passed: sandbox, isolated bridge, native save/open, atomic backup, offline STEP and DXF import, separate imported project save, clean renderer.');
  } catch(error) {
    try{const page=await app.firstWindow();await page.screenshot({path:'test-results/desktop-failure.png'});console.error(await page.locator('body').innerText())}catch{}
    throw error;
  } finally {
    // A failed assertion can leave a deliberately dirty test project. Avoid a
    // native unsaved-work prompt blocking CI cleanup of this isolated profile.
    try{await app.evaluate(({dialog})=>{dialog.showMessageBoxSync=()=>1})}catch{}
    await app.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
