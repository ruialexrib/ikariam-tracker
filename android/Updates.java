package pt.ruialexrib.ikariamtracker;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import java.io.*;
import java.net.*;
import java.util.Arrays;
import java.util.concurrent.*;
import org.json.*;

final class Updates {
 static final int PERMISSION=65;
 private final Main app;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private boolean ready,active,checking,downloading,waiting,checked,manual;
 private UpdatePolicy pending;
 private AlertDialog dialog;
 private volatile HttpURLConnection connection;
 private volatile boolean cancelled;
 private TrackerStore.ConnectionSettings source;

 Updates(Main app){this.app=app;}

 void save(Bundle state){
  state.putString("updateEndpoint",app.store.address());
  state.putBoolean("checkedRelease",checked&&!checking&&!downloading&&pending==null);
  if(pending!=null&&!downloading){
   state.putString("release",pending.version);
   state.putLong("asset",pending.id);
   state.putLong("bytes",pending.size);
   state.putString("digest",pending.digest);
   state.putBoolean("waiting",waiting);
  }
 }

 void restore(Bundle state){
  if(state==null||!app.store.address().equals(state.getString("updateEndpoint")))return;
  checked=state.getBoolean("checkedRelease");
  String version=state.getString("release");
  if(version!=null)try{
   pending=new UpdatePolicy(UpdatePolicy.PREFIX+version,"IkariamTracker-"+version+"-cloud.apk",
    state.getLong("asset"),state.getLong("bytes"),state.getString("digest",""));
   waiting=state.getBoolean("waiting");checked=true;
  }catch(IOException ignored){}
 }

 void ready(){ready=true;offer();}
 void start(){if(!checked)check(false);}
 void resume(){active=true;offer();}
 void pause(){active=false;}
 void close(){
  active=false;cancelled=true;
  if(dialog!=null)dialog.dismiss();
  worker.shutdownNow();
  HttpURLConnection c=connection;
  if(c!=null)c.disconnect();
 }

 void check(boolean requested){
  if(!UpdatePolicy.APP.equals(app.getPackageName())||downloading||waiting)return;
  if(app.store.address().isEmpty()){
   if(requested)app.note("Configura primeiro a ligação privada.");
   return;
  }
  manual|=requested;
  if(requested)app.note("A verificar atualizações…");
  if(checking)return;
  checked=true;checking=true;
  worker.execute(()->{
   try{
    PackageInfo installed=app.getPackageManager().getPackageInfo(app.getPackageName(),0);
    UpdatePolicy update=latest();
    complete(update!=null&&update.newerThan(installed.versionName)?update:null,"Já tens a versão mais recente.");
   }catch(Exception e){complete(null,"Não foi possível verificar as atualizações. Tenta novamente mais tarde.");}
  });
 }

 private void complete(UpdatePolicy update,String message){
  app.runOnUiThread(()->{
   if(worker.isShutdown())return;
   checking=false;pending=update;
   if(active&&manual&&update==null)app.note(message);
   manual=false;offer();
  });
 }

 private void offer(){
  if(!ready||!active||pending==null||waiting||downloading||dialog!=null||app.isFinishing())return;
  dialog=new AlertDialog.Builder(app).setTitle("Atualização disponível")
   .setMessage("Queres descarregar e instalar o Ikariam Tracker "+pending.version+"? O Android poderá pedir confirmação.")
   .setNegativeButton("Agora não",(d,i)->pending=null)
   .setOnCancelListener(d->pending=null)
   .setPositiveButton("Atualizar",(d,i)->{
    dialog=null;
    if(app.getPackageManager().canRequestPackageInstalls()){install();return;}
    waiting=true;
    try{
     app.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
       Uri.parse("package:"+app.getPackageName())),PERMISSION);
    }catch(ActivityNotFoundException|SecurityException e){permissionResult();}
   }).create();
  dialog.setOnDismissListener(d->{if(dialog==d)dialog=null;});
  dialog.show();
 }

 void permissionResult(){
  if(!waiting||pending==null)return;
  waiting=false;
  if(app.getPackageManager().canRequestPackageInstalls())install();
  else{pending=null;app.note("Instalação não autorizada. Podes tentar novamente em Sobre.");}
 }

 // One saved endpoint/credential pair for the entire update operation. Never follow redirects.
 private HttpURLConnection open(long asset)throws Exception{
  if(cancelled||Thread.currentThread().isInterrupted())throw new InterruptedIOException();
  if(source==null)source=app.store.credentials();
  if(cancelled||Thread.currentThread().isInterrupted())throw new InterruptedIOException();
  String base=source.base,token=source.token;
  String path=asset==0?"/android/update":"/android/update/"+asset;
  HttpURLConnection c=(HttpURLConnection)new URL(base+path).openConnection();
  connection=c;
  c.setConnectTimeout(7000);c.setReadTimeout(15000);c.setInstanceFollowRedirects(false);
  c.setUseCaches(false);
  c.setRequestProperty("Authorization","Bearer "+token);
  try{
   int status=c.getResponseCode();
   if(status==200||(asset==0&&status==204))return c;
   throw new IOException();
  }catch(IOException|RuntimeException e){c.disconnect();connection=null;throw e;}
 }

 private UpdatePolicy latest()throws Exception{
  HttpURLConnection c=open(0);
  try{
   if(c.getResponseCode()==204)return null;
   try(InputStream in=c.getInputStream()){
    ByteArrayOutputStream data=new ByteArrayOutputStream();
    byte[] buf=new byte[4096];
    for(int n;(n=in.read(buf))!=-1;){
     if(data.size()+n>16384)throw new IOException();
     data.write(buf,0,n);
    }
    JSONObject a=new JSONObject(data.toString("UTF-8"));
    return new UpdatePolicy(a.getString("tag"),a.getString("name"),a.getLong("id"),a.getLong("size"),a.getString("digest"));
   }
  }finally{c.disconnect();connection=null;}
 }

 private void install(){
  UpdatePolicy release=pending;pending=null;downloading=true;cancelled=false;
  dialog=new AlertDialog.Builder(app).setTitle("A atualizar o Ikariam Tracker")
   .setMessage("A descarregar e a verificar a versão "+release.version+"…").setCancelable(false)
   .setNegativeButton("Cancelar",(d,i)->{
    cancelled=true;
    HttpURLConnection c=connection;
    if(c!=null)c.disconnect();
   }).show();
  worker.execute(()->{
   File apk=null;
   try{
    apk=File.createTempFile("update-",".apk",app.getCacheDir());
    HttpURLConnection c=open(release.id);
    try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(apk)){
     release.download(in,out);
    }finally{c.disconnect();connection=null;}
    if(cancelled)throw new InterruptedIOException();
    verify(apk,release);
    submit(apk);
    finish(null);
   }catch(Exception e){finish(cancelled?"Atualização cancelada.":"Não foi possível validar ou instalar a atualização. Tenta novamente em Sobre.");}
   finally{if(apk!=null)apk.delete();}
  });
 }

 private void finish(String message){
  app.runOnUiThread(()->{
   if(worker.isShutdown())return;
   downloading=false;cancelled=false;
   if(dialog!=null){dialog.dismiss();dialog=null;}
   if(message!=null)app.note(message);
  });
 }

 private void verify(File apk,UpdatePolicy release)throws Exception{
  PackageManager pm=app.getPackageManager();
  int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
  PackageInfo current=pm.getPackageInfo(app.getPackageName(),flags);
  PackageInfo candidate=pm.getPackageArchiveInfo(apk.getPath(),flags);
  if(candidate==null||!UpdatePolicy.APP.equals(candidate.packageName)||!release.version.equals(candidate.versionName)||
    !release.newerThan(current.versionName)||code(candidate)<=code(current))throw new IOException();
  Signature[] old=signers(current),next=signers(candidate);
  if(old==null||old.length!=1||!Arrays.equals(old,next))throw new IOException();
 }

 private static Signature[] signers(PackageInfo info){
  return Build.VERSION.SDK_INT>=28?info.signingInfo.getApkContentsSigners():info.signatures;
 }
 private static long code(PackageInfo info){
  return Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;
 }

 private void submit(File apk)throws Exception{
  PackageInstaller installer=app.getPackageManager().getPackageInstaller();
  PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
  params.setAppPackageName(app.getPackageName());
  params.setSize(apk.length());
  int id=installer.createSession(params);
  try(PackageInstaller.Session session=installer.openSession(id)){
   try(InputStream in=new FileInputStream(apk);OutputStream out=session.openWrite("base.apk",0,apk.length())){
    byte[] buf=new byte[32768];
    for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
    session.fsync(out);
   }
   Intent callback=new Intent(app,InstallResult.class);
   int flags=PendingIntent.FLAG_UPDATE_CURRENT;
   if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
   if(cancelled||Thread.currentThread().isInterrupted())throw new InterruptedIOException();
   session.commit(PendingIntent.getBroadcast(app,id,callback,flags).getIntentSender());
  }catch(Exception e){installer.abandonSession(id);throw e;}
 }
}
