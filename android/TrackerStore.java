package pt.ruialexrib.ikariamtracker;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

final class TrackerStore {
 static final String LOCAL=EndpointPolicy.LOCAL;
 static final String KEY="tracker_credential";
 final SharedPreferences prefs;
 TrackerStore(Context ctx){prefs=ctx.getSharedPreferences("tracker",Context.MODE_PRIVATE);}
 static String endpoint(String value){return EndpointPolicy.normalize(value,BuildSettings.LOCAL_ALLOWED);}
 String address(){return prefs.getString("endpoint","");}
 private java.security.Key getKey() throws Exception {
  KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
  if(!ks.containsAlias(KEY)){KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");kg.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());kg.generateKey();}
  return ks.getKey(KEY,null);
 }
 private String token() throws Exception {
  String stored=prefs.getString("token","");if(stored.isEmpty())return "";
  String[] p=stored.split(":");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,getKey(),new GCMParameterSpec(128,Base64.decode(p[0],Base64.NO_WRAP)));return new String(c.doFinal(Base64.decode(p[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
 }
 synchronized void configure(String endpoint,String token) throws Exception {
  String target=endpoint(endpoint);EndpointPolicy.validateToken(token);
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,getKey());String encrypted=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
  if(!prefs.edit().putString("endpoint",target).putString("token",encrypted).commit())throw new IllegalStateException("Não foi possível guardar a configuração");
 }
 static final class ConnectionSettings {
  final String base,token;
  private ConnectionSettings(String base,String token){this.base=base;this.token=token;}
 }
 synchronized ConnectionSettings credentials()throws Exception{
  String base=endpoint(address()),credential=token();EndpointPolicy.validateToken(credential);
  return new ConnectionSettings(base,credential);
 }
 JSONObject get(String path,ConnectionSettings settings)throws Exception{
  if(!path.equals("/accounts")&&!path.matches("/accounts/[0-9a-f-]{36}/history\\?limit=(?:10|50)(?:&cursor=[A-Za-z0-9%._~+|:-]+)?"))throw new IllegalArgumentException("Consulta não autorizada");
  HttpURLConnection c=(HttpURLConnection)new URL(settings.base+path).openConnection();c.setRequestMethod("GET");c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(12000);c.setRequestProperty("Authorization","Bearer "+settings.token);
  try{int code=c.getResponseCode();if(code!=200)throw new IOException("Consulta falhou ("+code+")");try(InputStream in=c.getInputStream()){ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){bytes.write(b,0,n);if(bytes.size()>2000000)throw new IOException("Resposta demasiado grande");}return new JSONObject(bytes.toString("UTF-8"));}}
  finally{c.disconnect();}
 }
}
