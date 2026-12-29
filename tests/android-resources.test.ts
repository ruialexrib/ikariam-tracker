import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path:string)=>readFileSync(new URL('../android/'+path,import.meta.url),'utf8');
test('ícone Android: manifesto, recursos adaptativos e pacote de atualização coerentes',()=>{
 const manifest=read('AndroidManifest.xml'), build=read('build.sh');
 assert.match(manifest,/android:icon="@mipmap\/ic_launcher"/);
 assert.match(manifest,/android:roundIcon="@mipmap\/ic_launcher"/);
 assert.match(manifest,/package="pt\.ruialexrib\.ikariamtracker"/);
 assert.match(manifest,/android:versionCode="6" android:versionName="0\.2\.3"/);
 assert.match(build,/-S android\/res/);
 assert.match(build,/IkariamTracker-0\.2\.3-/);
 assert.match(read('res/mipmap-anydpi/ic_launcher.xml'),/<vector/);
 const adaptive=read('res/mipmap-anydpi-v26/ic_launcher.xml');
 assert.match(adaptive,/@color\/launcher_background/);
 assert.match(adaptive,/@drawable\/ic_launcher_foreground/);
 assert.match(read('res/mipmap-anydpi-v33/ic_launcher.xml'),/@drawable\/ic_launcher_monochrome/);
 assert.match(read('res/drawable/ic_launcher_foreground.xml'),/#34D399/);
 assert.match(read('res/drawable/ic_launcher_monochrome.xml'),/#FFFFFF/);
 assert.match(read('res/values/colors.xml'),/#111B2E/);
});


test('Android: ícones para ações, Splash e Sobre com versão instalada e créditos',()=>{
 const main=read('Main.java');
 for(const icon of ['menu','settings','refresh','chart','back','previous','next','check','close','info','link']){
  assert.match(read('res/drawable/ic_action_'+icon+'.xml'),/<vector/);
  assert.ok(main.includes('"'+icon+'"'),icon);
 }
 assert.match(main,/getPackageInfo\(getPackageName\(\),0\)\.versionName/);
 assert.match(main,/Desenvolvido por Rui Ribeiro/);assert.match(main,/@ruialexrib/);
 assert.match(main,/https:\/\/github\.com\/ruialexrib/);
 assert.match(main,/void showSplash\(\)/);assert.match(main,/Versão "\+installedVersion\(\)/);
 assert.match(read('res/values-v31/styles.xml'),/windowSplashScreenAnimatedIcon/);
 assert.match(read('AndroidManifest.xml'),/@style\/TrackerTheme/);
 assert.match(main,/historyPager\.rows\(\)/);
 assert.match(read('HistoryPager.java'),/PAGE_SIZE=10/);
 assert.match(read('TrackerStore.java'),/limit=\(\?:10\|50\)/);
});
