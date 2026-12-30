import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {metrics,metricLabels} from '../packages/shared/src/index.ts';
const read=(path:string)=>readFileSync(new URL('../android/'+path,import.meta.url),'utf8');
test('Android shell script retains Linux line endings on Windows',()=>{
 assert.ok(!read('build.sh').includes('\r'));
 const attributes=readFileSync(new URL('../.gitattributes',import.meta.url),'utf8');
 assert.match(attributes,/^\*\.sh text eol=lf$/m);
});
test('release signing is opt-in and separate from debug artifacts',()=>{
 const build=read('build.sh');
 assert.match(build,/signing=\$\{2:-debug\}/);
 assert.match(build,/\[\[ "\$mode" != cloud \|\| ! -s \/signing\/release\.p12 \|\| ! -s \/signing\/release\.pass \]\]/);
 assert.match(build,/\/output\/release\/IkariamTracker-/);
 assert.match(build,/--ks \/signing\/release\.p12 --ks-type PKCS12 --ks-key-alias ikariam-release/);
 assert.match(build,/--ks-pass env:ANDROID_SIGNING_PASSWORD --key-pass env:ANDROID_SIGNING_PASSWORD/);
 assert.match(build,/apksigner" verify "\$output"/);
});
test('public Android builds contain no configured Worker origin and use paired credentials',()=>{
 const build=read('build.sh'), main=read('Main.java'), store=read('TrackerStore.java'), updates=read('Updates.java');
 assert.doesNotMatch(build,/TRACKER_API_URL|CLOUD_API|cloud_api/);
 assert.doesNotMatch(main+store,/TrackerStore\.CLOUD|BuildSettings\.CLOUD_API/);
 assert.match(store,/synchronized ConnectionSettings credentials\(\)/);
 assert.match(store,/new ConnectionSettings\(base,credential\)/);
 assert.match(store,/setInstanceFollowRedirects\(false\)/);
 assert.match(updates,/source=app\.store\.credentials\(\)/);
 assert.match(updates,/setInstanceFollowRedirects\(false\)/);
 assert.match(main,/generation\+\+;setBusy\(false\);updates\.close\(\);\s*try\{store\.configure/);
 assert.match(main,/updates=new Updates\(this\);updates\.ready\(\);updates\.resume\(\);updates\.start\(\)/);
 assert.match(main,/store\.get\(route\+"\?limit=50",session\)/);
 const compose=readFileSync(new URL('../compose.yaml',import.meta.url),'utf8');
 assert.doesNotMatch(compose,/TRACKER_API_URL/);
});
test('Android pages refresh by pulling instead of a top refresh button',()=>{
 const main=read('Main.java'),layout=read('PullRefreshLayout.java');
 assert.doesNotMatch(main,/button\("Atualizar",this::refresh/);
 assert.match(main,/new PullRefreshLayout\(this,scroll,\(\)->\{if\(busy\)return false;refresh\(\);return busy;\}\)/);
 assert.match(main,/pullRefresh\.setBusy\(loading\)/);
 assert.match(layout,/!scroll\.canScrollVertically\(-1\)/);
 assert.match(layout,/gesture\.release\(\)/);
 assert.match(layout,/if\(busy\|\|refreshing\)return false/);
 assert.match(layout,/performAccessibilityAction/);
 assert.match(layout,/"Larga para atualizar"/);
 assert.match(read('res/values/ids.xml'),/name="pull_refresh_action"/);
});
test('ícone Android: manifesto, recursos adaptativos e pacote de atualização coerentes',()=>{
 const manifest=read('AndroidManifest.xml'), build=read('build.sh');
 assert.match(manifest,/android:icon="@mipmap\/ic_launcher"/);
 assert.match(manifest,/android:roundIcon="@mipmap\/ic_launcher"/);
 assert.match(manifest,/package="pt\.ruialexrib\.ikariamtracker"/);
 assert.match(manifest,/android:versionCode="9" android:versionName="0\.2\.6"/);
 assert.match(build,/-S android\/res/);
 assert.match(build,/IkariamTracker-0\.2\.6-/);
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
 for(const icon of ['menu','settings','chart','back','previous','next','check','close','info','link']){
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

test('Android exposes all shared account metrics in the same order',()=>{
 const main=read('Main.java');
 const declaration=/METRICS=\{([^}]+)\}, LABELS=\{([^}]+)\}/.exec(main);
 assert.ok(declaration);
 const strings=(value:string)=>[...value.matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(strings(declaration[1]),[...metrics]);
 assert.deepEqual(strings(declaration[2]),metrics.map(m=>metricLabels[m]));
 assert.match(main,/METRICS\[chosenMetric\]\.equals\("rank"\)/);
 assert.match(main,/r\.isNull\(METRICS\[i\]\)/);
});
