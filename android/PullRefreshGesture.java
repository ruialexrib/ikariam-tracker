package pt.ruialexrib.ikariamtracker;

/** Platform-independent decision logic for a deliberate downward pull from the top. */
final class PullRefreshGesture {
 private final float slop,threshold;
 private float startX,startY,distance;
 private boolean eligible,pulling;

 PullRefreshGesture(float slop,float threshold){this.slop=slop;this.threshold=threshold;}

 void begin(float x,float y,boolean enabled,boolean atTop){
  cancel();startX=x;startY=y;eligible=enabled&&atTop;
 }

 boolean move(float x,float y,boolean atTop){
  if(!eligible)return false;
  float dx=Math.abs(x-startX),dy=y-startY;
  if(!pulling){
   if(!atTop||dy < -slop||(dx>slop&&dx>=dy)){eligible=false;return false;}
   if(dy<=slop||dy<=dx)return false;
   pulling=true;
  }
  distance=Math.max(0,dy-slop);
  return true;
 }

 float progress(){return Math.min(1,distance/threshold);}

 boolean release(){boolean refresh=eligible&&pulling&&distance>=threshold;cancel();return refresh;}

 void cancel(){eligible=false;pulling=false;distance=0;}
}
