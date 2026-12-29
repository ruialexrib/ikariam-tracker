package pt.ruialexrib.ikariamtracker;

public final class EndpointPolicyTest {
 static void expect(String input,boolean localAllowed,String expected){
  if(!expected.equals(EndpointPolicy.normalize(input,localAllowed)))throw new AssertionError("Unexpected endpoint");
 }
 static void reject(String input,boolean localAllowed){
  try{EndpointPolicy.normalize(input,localAllowed);throw new AssertionError("Untrusted endpoint accepted");}catch(IllegalArgumentException expected){}
 }
 static void rejectToken(String token){
  try{EndpointPolicy.validateToken(token);throw new AssertionError("Invalid token accepted");}catch(IllegalArgumentException expected){}
 }
 public static void main(String[] args){
  expect("https://tracker.example.invalid",false,"https://tracker.example.invalid/api/v1");
  expect(" HTTPS://OTHER.EXAMPLE.INVALID:443/api/v1/ ",false,"https://other.example.invalid/api/v1");
  expect("http://10.0.2.2:8787",true,EndpointPolicy.LOCAL);
  expect(EndpointPolicy.LOCAL,true,EndpointPolicy.LOCAL);
  for(String value:new String[]{"", "http://tracker.example.invalid",EndpointPolicy.LOCAL,"https://localhost","https://127.0.0.1","https://[::1]","https://tracker.example.invalid:8443","https://user@tracker.example.invalid","https://tracker.example.invalid?token=x","https://tracker.example.invalid#fragment","https://tracker.example.invalid/other","https://tracker.example.invalid/%61pi/v1","https://gameforge.com","https://s1.ikariam.gameforge.com","https://gameforge.com.","https://ikariam.com","https://tracker.example.invalid\n"})reject(value,false);
  reject("http://tracker.example.invalid",true);
  reject("http://10.0.2.2:8788",true);
  EndpointPolicy.validateToken("fictional-read-only-token");
  rejectToken("");rejectToken("a b");rejectToken("a\r\nb");
 }
}
