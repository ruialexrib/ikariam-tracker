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
 static final String CLOUD=BuildSettings.CLOUD_API;
 static final String LOCAL="http://10.0.2.2:8787/api/v1";
 static final String KEY="tracker_credential";
 final SharedPreferences prefs;
 TrackerStore(Context ctx){prefs=ctx.getSharedPreferences("tracker",Context.MODE_PRIVATE);}
 static String endpoint(String value){String v=value.trim().replaceAll("/+$","");if(!v.endsWith("/api/v1"))v+="/api/v1";if(!v.equals(CLOUD)&&!(BuildSettings.LOCAL_ALLOWED&&v.equals(LOCAL)))throw new IllegalArgumentException("Endereço da API não autorizado");return v;}
 String address(){return prefs.getString("endpoint","");}
 private java.security.Key getKey() throws Exception {
  KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
  if(!ks.containsAlias(KEY)){KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");kg.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());kg.generateKey();}
  return ks.getKey(KEY,null);
 }
 String token() throws Exception {
  String stored=prefs.getString("token","");if(stored.isEmpty())return "";
  String[] p=stored.split(":");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,getKey(),new GCMParameterSpec(128,Base64.decode(p[0],Base64.NO_WRAP)));return new String(c.doFinal(Base64.decode(p[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
 }
 synchronized void configure(String endpoint,String token) throws Exception {
  String target=endpoint(endpoint);if(token.isEmpty()||token.length()>512)throw new IllegalArgumentException("Credencial inválida");
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,getKey());String encrypted=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
  if(!prefs.edit().putString("endpoint",target).putString("token",encrypted).commit())throw new IllegalStateException("Não foi possível guardar a configuração");
 }
 synchronized JSONObject get(String path)throws Exception{
  if(!path.equals("/accounts")&&!path.matches("/accounts/[0-9a-f-]{36}/history\\?limit=(?:10|50)(?:&cursor=[A-Za-z0-9%._~+|:-]+)?"))throw new IllegalArgumentException("Consulta não autorizada");
  String base=endpoint(address());String credential=token();if(credential.isEmpty())throw new IllegalStateException("Configura a credencial");
  HttpURLConnection c=(HttpURLConnection)new URL(base+path).openConnection();c.setRequestMethod("GET");c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(12000);c.setRequestProperty("Authorization","Bearer "+credential);
  try{int code=c.getResponseCode();if(code!=200)throw new IOException("Consulta falhou ("+code+")");try(InputStream in=c.getInputStream()){ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){bytes.write(b,0,n);if(bytes.size()>2000000)throw new IOException("Resposta demasiado grande");}return new JSONObject(bytes.toString("UTF-8"));}}
  finally{c.disconnect();}
 }
}
