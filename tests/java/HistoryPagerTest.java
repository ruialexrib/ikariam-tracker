package pt.ruialexrib.ikariamtracker;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
final class HistoryPagerTest {
 static void check(boolean result){if(!result)throw new AssertionError();}
 static List<Integer> range(int start,int count){List<Integer> r=new ArrayList<>();for(int i=0;i<count;i++)r.add(start+i);return r;}
 public static void main(String[] args){
  HistoryPager<Integer> p=new HistoryPager<>();
  check(!p.hasPage()&&!p.canGoPrevious()&&!p.canGoNext()&&p.rows().isEmpty());
  p.accept(range(0,10),"cursor1");
  check(p.pageNumber()==1&&p.rows().size()==10&&p.canGoNext()&&!p.canGoPrevious());
  p.accept(range(10,10),"cursor2");
  check(p.pageNumber()==2&&p.rows().size()==10&&p.rows().get(0)==10);
  p.accept(range(20,5),null);
  check(p.pageNumber()==3&&p.rows().size()==5&&!p.canGoNext());
  check(p.previous()&&p.pageNumber()==2&&p.rows().equals(range(10,10))&&p.hasCachedNext());
  check(p.previous()&&p.pageNumber()==1&&!p.canGoPrevious());
  check(p.nextCached()&&p.nextCached()&&p.pageNumber()==3&&!p.canGoNext());
  p.reset();check(!p.hasPage()&&p.rows().isEmpty());
  try{p.accept(range(0,11),null);throw new AssertionError("limite não validado");}catch(IllegalArgumentException expected){}
  p.accept(Arrays.asList(),null);check(p.hasPage()&&p.rows().isEmpty()&&!p.canGoNext());
  System.out.println("Paginação Android: 10/10/5, navegação anterior/seguinte, limite e reset OK.");
 }
}
