package pt.ruialexrib.ikariamtracker;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

/** Pull-to-refresh without AndroidX or additional network or build dependencies. */
final class PullRefreshLayout extends FrameLayout {
 interface RefreshListener { boolean refresh(); }
 private final ScrollView scroll;
 private final RefreshListener listener;
 private final PullRefreshGesture gesture;
 private final LinearLayout indicator;
 private final TextView label;
 private final ProgressBar progress;
 private final int refreshAction;
 private boolean busy,refreshing;
 private int pointer=-1;

 PullRefreshLayout(Context context,ScrollView scroll,RefreshListener listener){
  super(context);this.scroll=scroll;this.listener=listener;
  gesture=new PullRefreshGesture(ViewConfiguration.get(context).getScaledTouchSlop(),dp(72));
  refreshAction=context.getResources().getIdentifier("pull_refresh_action","id",context.getPackageName());
  setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
  setFocusable(true);setContentDescription("Conteúdo atualizável");
  addView(scroll,new FrameLayout.LayoutParams(-1,-1));
  indicator=new LinearLayout(context);indicator.setOrientation(LinearLayout.VERTICAL);indicator.setGravity(Gravity.CENTER_HORIZONTAL);
  GradientDrawable surface=new GradientDrawable();surface.setColor(Color.WHITE);surface.setCornerRadius(dp(18));surface.setStroke(dp(1),Main.LINE);
  indicator.setBackground(surface);indicator.setElevation(dp(4));indicator.setPadding(dp(16),dp(8),dp(16),dp(8));
  indicator.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
  label=new TextView(context);label.setTextColor(Main.INK);label.setTextSize(13);indicator.addView(label);
  progress=new ProgressBar(context,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);
  progress.setProgressTintList(ColorStateList.valueOf(Main.GREEN));progress.setIndeterminateTintList(ColorStateList.valueOf(Main.GREEN));
  indicator.addView(progress,new LinearLayout.LayoutParams(dp(140),dp(5)));
  FrameLayout.LayoutParams placement=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.CENTER_HORIZONTAL);placement.topMargin=dp(8);
  addView(indicator,placement);indicator.setVisibility(GONE);
 }

 private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}

 void setBusy(boolean loading){
  busy=loading;
  if(!loading){refreshing=false;cancelPull();}
  else if(!refreshing)cancelPull();
 }

 private void renderPull(){
  float fraction=gesture.progress();scroll.animate().cancel();scroll.setTranslationY(dp(64)*fraction);
  progress.setIndeterminate(false);progress.setProgress(Math.round(fraction*100));
  label.setText(fraction>=1?"Larga para atualizar":"Puxa para atualizar");indicator.setVisibility(VISIBLE);
 }

 private void cancelPull(){
  pointer=-1;gesture.cancel();scroll.animate().cancel();scroll.setTranslationY(0);
  if(!refreshing)indicator.setVisibility(GONE);
 }

 private boolean startRefresh(){
  if(busy||refreshing)return false;
  refreshing=true;cancelPull();label.setText("A atualizar…");progress.setIndeterminate(true);indicator.setVisibility(VISIBLE);
  if(listener.refresh()){announceForAccessibility("A atualizar");return true;}
  refreshing=false;cancelPull();return false;
 }

 @Override public boolean onInterceptTouchEvent(MotionEvent event){
  switch(event.getActionMasked()){
   case MotionEvent.ACTION_DOWN:
    pointer=event.getPointerId(0);gesture.begin(event.getX(),event.getY(),!busy&&!refreshing,!scroll.canScrollVertically(-1));return false;
   case MotionEvent.ACTION_MOVE:
    int index=event.findPointerIndex(pointer);
    if(index>=0&&gesture.move(event.getX(index),event.getY(index),!scroll.canScrollVertically(-1))){renderPull();return true;}
    return false;
   case MotionEvent.ACTION_POINTER_DOWN:case MotionEvent.ACTION_POINTER_UP:case MotionEvent.ACTION_UP:case MotionEvent.ACTION_CANCEL:
    cancelPull();return false;
   default:return false;
  }
 }

 @Override public boolean onTouchEvent(MotionEvent event){
  switch(event.getActionMasked()){
   case MotionEvent.ACTION_MOVE:
    int index=event.findPointerIndex(pointer);
    if(!busy&&index>=0&&gesture.move(event.getX(index),event.getY(index),!scroll.canScrollVertically(-1)))renderPull();
    else cancelPull();return true;
   case MotionEvent.ACTION_UP:
    int up=event.findPointerIndex(pointer);
    if(up>=0)gesture.move(event.getX(up),event.getY(up),!scroll.canScrollVertically(-1));
    boolean requested=gesture.release();cancelPull();if(requested&&!busy)startRefresh();return true;
   case MotionEvent.ACTION_POINTER_DOWN:case MotionEvent.ACTION_POINTER_UP:case MotionEvent.ACTION_CANCEL:
    cancelPull();return true;
   default:return true;
  }
 }

 @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info){
  super.onInitializeAccessibilityNodeInfo(info);
  if(!busy&&!refreshing&&refreshAction!=0)info.addAction(new AccessibilityNodeInfo.AccessibilityAction(refreshAction,"Atualizar página"));
 }

 @Override public boolean performAccessibilityAction(int action,Bundle args){
  if(refreshAction!=0&&action==refreshAction)return startRefresh();
  return super.performAccessibilityAction(action,args);
 }
}
