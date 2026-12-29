package pt.ruialexrib.ikariamtracker;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/** Runtime API destination selected by the user; no installation URL is compiled into the APK. */
final class EndpointPolicy {
 static final String LOCAL="http://10.0.2.2:8787/api/v1";
 private static final String ERROR="Endereço HTTPS do Worker inválido";

 static String normalize(String value,boolean localAllowed){
  if(value==null||value.length()>512||value.matches("(?s).*\\p{Cntrl}.*"))throw new IllegalArgumentException(ERROR);
  String v=value.trim();
  if(localAllowed&&(v.equals("http://10.0.2.2:8787")||v.equals("http://10.0.2.2:8787/")||v.equals(LOCAL)||v.equals(LOCAL+"/")))return LOCAL;
  try{
   URI uri=new URI(v);
   String host=uri.getHost();
   if(!"https".equalsIgnoreCase(uri.getScheme())||host==null||uri.getRawUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null||
      (uri.getPort()!=-1&&uri.getPort()!=443)||!uri.getRawAuthority().equalsIgnoreCase(host+(uri.getPort()==443?":443":"")))throw new IllegalArgumentException(ERROR);
   host=host.toLowerCase(Locale.ROOT);
   if(host.length()>253||!host.matches("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?")||
      blocked(host,"gameforge.com")||blocked(host,"gameforge.de")||blocked(host,"ikariam.com")||blocked(host,"localhost")||host.endsWith(".local"))throw new IllegalArgumentException(ERROR);
   String path=uri.getRawPath();
   if(!"".equals(path)&&!"/".equals(path)&&!"/api/v1".equals(path)&&!"/api/v1/".equals(path))throw new IllegalArgumentException(ERROR);
   return "https://"+host+"/api/v1";
  }catch(URISyntaxException e){throw new IllegalArgumentException(ERROR);}
 }

 static void validateToken(String token){
  if(token==null||token.isEmpty()||token.length()>512||!token.matches("[\\x21-\\x7e]+"))throw new IllegalArgumentException("Credencial inválida");
 }

 private static boolean blocked(String host,String domain){return host.equals(domain)||host.endsWith("."+domain);}
}
