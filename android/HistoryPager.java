package pt.ruialexrib.ikariamtracker;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Cursor pagination independent of Android widgets. Cached pages never accumulate in the UI. */
final class HistoryPager<T> {
 static final int PAGE_SIZE=10;
 private static final class Page<T> {
  final List<T> rows;
  final String nextCursor;
  Page(List<T> rows,String nextCursor){this.rows=Collections.unmodifiableList(new ArrayList<>(rows));this.nextCursor=nextCursor;}
 }
 private final List<Page<T>> pages=new ArrayList<>();
 private int index=-1;
 void reset(){pages.clear();index=-1;}
 boolean hasPage(){return index>=0;}
 int pageNumber(){return hasPage()?index+1:1;}
 List<T> rows(){return hasPage()?pages.get(index).rows:Collections.emptyList();}
 boolean canGoPrevious(){return index>0;}
 boolean previous(){if(!canGoPrevious())return false;index--;return true;}
 boolean hasCachedNext(){return index+1<pages.size();}
 boolean nextCached(){if(!hasCachedNext())return false;index++;return true;}
 String nextCursor(){return hasPage()?pages.get(index).nextCursor:null;}
 boolean canGoNext(){return hasCachedNext()||nextCursor()!=null;}
 void accept(List<T> rows,String nextCursor){
  if(rows.size()>PAGE_SIZE)throw new IllegalArgumentException("Resposta excede o limite de registos");
  if(index!=pages.size()-1)throw new IllegalStateException("Já existe uma página seguinte");
  pages.add(new Page<>(rows,nextCursor==null||nextCursor.isEmpty()?null:nextCursor));index++;
 }
}
