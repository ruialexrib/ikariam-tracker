package pt.ruialexrib.ikariamtracker;

public final class PullRefreshGestureTest {
 private static void expect(boolean expression){if(!expression)throw new AssertionError("Unexpected gesture decision");}

 public static void main(String[] args){
  PullRefreshGesture g=new PullRefreshGesture(8,72);
  g.begin(0,0,true,true);expect(!g.move(0,5,true));expect(g.move(3,79,true));expect(g.progress()<1);expect(!g.release());
  g.begin(0,0,true,true);expect(g.move(2,80,true));expect(g.progress()==1);expect(g.release());expect(!g.release());
  g.begin(0,0,false,true);expect(!g.move(0,120,true));expect(!g.release());
  g.begin(0,0,true,false);expect(!g.move(0,120,true));expect(!g.release());
  g.begin(0,0,true,true);expect(!g.move(0,-20,false));expect(!g.move(0,120,true));expect(!g.release());
  g.begin(0,0,true,true);expect(!g.move(40,20,true));expect(!g.move(40,140,true));expect(!g.release());
  g.begin(0,0,true,true);expect(g.move(0,110,true));expect(g.move(0,20,true));expect(!g.release());
  g.begin(0,0,true,true);expect(g.move(0,120,true));g.cancel();expect(!g.release());
 }
}
