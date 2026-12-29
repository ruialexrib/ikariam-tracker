package pt.ruialexrib.ikariamtracker;
import java.io.*;

public class UpdatePolicyTest {
 interface Attempt {void run() throws Exception;}
 static void reject(Attempt attempt)throws Exception{
  try{attempt.run();throw new AssertionError("Expected rejection");}catch(IOException expected){}
 }
 public static void main(String[] args)throws Exception{
  String digest="sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  String tag="android-v0.2.10",name="IkariamTracker-0.2.10-cloud.apk";
  UpdatePolicy p=new UpdatePolicy(tag,name,123,3,digest);
  if(!p.newerThan("0.2.9")||p.newerThan("0.2.10")||p.newerThan("0.3.0")||p.newerThan(null))throw new AssertionError();
  reject(()->new UpdatePolicy("extensions-v0.2.10",name,123,3,digest));
  reject(()->new UpdatePolicy(tag,name.replace("cloud","local"),123,3,digest));
  reject(()->new UpdatePolicy(tag,name,123,UpdatePolicy.LIMIT+1,digest));
  reject(()->new UpdatePolicy(tag,name,123,3,""));
  p.download(new ByteArrayInputStream("abc".getBytes("UTF-8")),new ByteArrayOutputStream());
  for(String body:new String[]{"ab","abcd","bad"})
   reject(()->p.download(new ByteArrayInputStream(body.getBytes("UTF-8")),new ByteArrayOutputStream()));
 }
}
