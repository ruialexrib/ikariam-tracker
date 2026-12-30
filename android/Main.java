package pt.ruialexrib.ikariamtracker;

import android.app.*;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.drawable.Drawable;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;

public final class Main extends Activity {
 static final int NAVY=0xff111b2e, NAVY2=0xff19263e, GREEN=0xff087f5b, MINT=0xffe8f8f2, INK=0xff172033, MUTED=0xff687386, BG=0xfff5f7fb, LINE=0xffe5e9f0, WHITE=Color.WHITE, RED=0xffa43a2b;
 static final ZoneId LISBON=ZoneId.of("Europe/Lisbon");
 static final String[] METRICS={"total","generals","scientists","rank","gold","trade_ships","freighters","ambrosia"}, LABELS={"Total","Generais","Cientistas","Posição","Ouro","Navios mercantes (total)","Cargueiros (total)","Ambrósia"};
 final ExecutorService executor=Executors.newSingleThreadExecutor();
 TrackerStore store;
 Updates updates=new Updates(this);
 void note(String message){Toast.makeText(this,message,Toast.LENGTH_LONG).show();}
 @Override protected void onSaveInstanceState(Bundle out){updates.save(out);super.onSaveInstanceState(out);}
 @Override protected void onPause(){updates.pause();super.onPause();}
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==Updates.PERMISSION)updates.permissionResult();
 }
 LinearLayout root,content,body,historyBody,historyCard,splash;
 FrameLayout shell;
 TextView connection,heading,launchStatus;
 ScrollView scroll;
 PullRefreshLayout pullRefresh;
 JSONArray accounts=new JSONArray();
 JSONObject selected;
 final HistoryPager<JSONObject> historyPager=new HistoryPager<>();
 ArrayList<JSONObject> chartRows=new ArrayList<>();
 int chosenMetric=0;
 boolean busy=false;
 volatile int generation=0;
 int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
 GradientDrawable bg(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;}
 GradientDrawable border(int color,int radius){GradientDrawable d=bg(color,radius);d.setStroke(dp(1),LINE);return d;}
 TextView text(String value,int size,int color){TextView v=new TextView(this);v.setText(value);v.setTextColor(color);v.setTextSize(size);return v;}
 TextView bold(String value,int size,int color){TextView v=text(value,size,color);v.setTypeface(null,Typeface.BOLD);return v;}
 LinearLayout vertical(){LinearLayout a=new LinearLayout(this);a.setOrientation(LinearLayout.VERTICAL);return a;}
 LinearLayout row(){LinearLayout a=new LinearLayout(this);a.setOrientation(LinearLayout.HORIZONTAL);a.setGravity(Gravity.CENTER_VERTICAL);return a;}
 void space(LinearLayout p,int height){View v=new View(this);p.addView(v,new LinearLayout.LayoutParams(1,dp(height)));}
 void line(LinearLayout p){View v=new View(this);v.setBackgroundColor(LINE);p.addView(v,new LinearLayout.LayoutParams(-1,dp(1)));}
 LinearLayout card(LinearLayout parent){LinearLayout c=vertical();c.setBackground(border(WHITE,14));c.setPadding(dp(16),dp(16),dp(16),dp(16));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,0,0,dp(12));parent.addView(c,p);return c;}
 void setButtonIcon(Button b,String icon,int color){
  int id=getResources().getIdentifier("ic_action_"+icon,"drawable",getPackageName());
  if(id==0)return;
  Drawable drawable=getDrawable(id);if(drawable==null)return;drawable=drawable.mutate();
  drawable.setTintList(new ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{MUTED,color}));
  drawable.setBounds(0,0,dp(19),dp(19));b.setCompoundDrawablePadding(dp(6));
  if(icon.equals("next"))b.setCompoundDrawablesRelative(null,null,drawable,null);else b.setCompoundDrawablesRelative(drawable,null,null,null);
 }
 Button button(String label,Runnable task,boolean primary,String icon){
  Button b=new Button(this);b.setText(label);b.setAllCaps(false);
  int color=primary?WHITE:GREEN;
  b.setTextColor(new ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{MUTED,color}));
  b.setBackgroundTintList(new ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{LINE,primary?GREEN:MINT}));
  setButtonIcon(b,icon,color);b.setOnClickListener(v->task.run());return b;
 }
 EditText field(LinearLayout c,String label,String hint,int type){TextView l=bold(label,13,INK);l.setPadding(0,dp(10),0,0);c.addView(l);EditText e=new EditText(this);e.setSingleLine(true);e.setTextColor(INK);e.setTextSize(15);e.setHint(hint);e.setInputType(type);c.addView(e);return e;}
 void status(String msg,boolean error){connection.setText(msg);connection.setTextColor(error?RED:MUTED);if(launchStatus!=null)launchStatus.setText(error||msg.startsWith("Atualizado")?"A abrir a aplicação.":msg);}
 void setBusy(boolean loading){busy=loading;if(pullRefresh!=null)pullRefresh.setBusy(loading);}
 @Override public void onCreate(Bundle b){
  super.onCreate(b);getWindow().setStatusBarColor(NAVY);getWindow().setNavigationBarColor(NAVY);store=new TrackerStore(this);
  // Cancel the legacy write-queue job without sending or deleting any old observations.
  try {JobScheduler scheduler=(JobScheduler)getSystemService(Context.JOB_SCHEDULER_SERVICE);if(scheduler!=null)scheduler.cancel(82);}catch(RuntimeException ignored){}
  root=vertical();root.setBackgroundColor(BG);
  LinearLayout header=row();header.setBackgroundColor(NAVY);header.setPadding(dp(16),dp(12),dp(12),dp(12));
  ImageView mark=new ImageView(this);mark.setImageResource(getApplicationInfo().icon);mark.setScaleType(ImageView.ScaleType.FIT_CENTER);header.addView(mark,new LinearLayout.LayoutParams(dp(42),dp(42)));
  TextView brand=bold("IKARIAM TRACKER",16,WHITE);brand.setPadding(dp(10),0,0,0);header.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
  Button config=button("Menu",this::menu,false,"menu");header.addView(config);root.addView(header);
  scroll=new ScrollView(this);content=vertical();content.setPadding(dp(16),dp(16),dp(16),dp(20));scroll.addView(content);pullRefresh=new PullRefreshLayout(this,scroll,()->{if(busy)return false;refresh();return busy;});root.addView(pullRefresh,new LinearLayout.LayoutParams(-1,0,1));shell=new FrameLayout(this);shell.addView(root,new FrameLayout.LayoutParams(-1,-1));setContentView(shell);
  root.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
  heading=bold("Visão geral",25,INK);content.addView(heading);
  connection=text("",12,MUTED);connection.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);content.addView(connection);space(content,12);
  body=vertical();content.addView(body);renderOverview();
  updates.restore(b);
  if(!store.address().isEmpty())updates.start();
  if(b!=null)updates.ready();
  if(b==null)showSplash();else if(store.address().isEmpty())settings();
 }
 @Override protected void onResume(){super.onResume();updates.resume();if(store!=null&&!store.address().isEmpty())refresh();}
 @Override protected void onDestroy(){updates.close();generation++;executor.shutdownNow();super.onDestroy();}
 void showSplash(){
  final int jade=0xff34d399;
  boolean small=getResources().getConfiguration().screenHeightDp<480;
  splash=vertical();splash.setGravity(Gravity.CENTER);splash.setPadding(dp(18),dp(8),dp(18),dp(8));splash.setBackgroundColor(NAVY);splash.setClickable(true);
  ImageView logo=new ImageView(this);logo.setImageResource(getApplicationInfo().icon);logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
  int size=small?82:136;splash.addView(logo,new LinearLayout.LayoutParams(dp(size),dp(size)));
  TextView brand=bold("Ikariam Tracker",32,WHITE);brand.setGravity(Gravity.CENTER);brand.setMaxLines(1);brand.setAutoSizeTextTypeUniformWithConfiguration(16,32,1,android.util.TypedValue.COMPLEX_UNIT_SP);
  android.text.SpannableString word=new android.text.SpannableString("Ikariam Tracker");
  word.setSpan(new android.text.style.ForegroundColorSpan(jade),8,word.length(),0);brand.setText(word);
  splash.addView(brand,new LinearLayout.LayoutParams(-1,dp(small?40:48)));
  TextView version=bold("Versão "+installedVersion(),15,jade);version.setGravity(Gravity.CENTER);splash.addView(version);
  space(splash,small?8:22);
  ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setIndeterminate(true);progress.setIndeterminateTintList(ColorStateList.valueOf(jade));
  splash.addView(progress,new LinearLayout.LayoutParams(dp(210),dp(10)));
  space(splash,4);launchStatus=text("A verificar configurações.",14,WHITE);launchStatus.setGravity(Gravity.CENTER);launchStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);splash.addView(launchStatus);
  space(splash,small?10:24);TextView author=bold("Desenvolvido por Rui Ribeiro",16,WHITE);author.setGravity(Gravity.CENTER);splash.addView(author);
  space(splash,5);TextView github=text("GitHub · @ruialexrib",15,0xffb8c5db);github.setGravity(Gravity.CENTER);splash.addView(github);
  root.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
  shell.addView(splash,new FrameLayout.LayoutParams(-1,-1));
  // Match the short branded introduction, then leave any slow API work to the dashboard.
  shell.postDelayed(()->{
   if(isDestroyed()||isFinishing()||splash==null)return;
   shell.removeView(splash);splash=null;updates.ready();launchStatus=null;root.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
   if(store.address().isEmpty())settings();
  },2000);
 }
 String installedVersion(){
  try{String version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;return version==null?"Desconhecida":version;}
  catch(PackageManager.NameNotFoundException e){return "Desconhecida";}
 }
 void menu(){
  LinearLayout options=vertical();options.setPadding(dp(16),dp(8),dp(16),dp(12));
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Ikariam Tracker").setView(options).create();
  options.addView(button("Configuração",()->{dialog.dismiss();settings();},false,"settings"));
  options.addView(button("Sobre",()->{dialog.dismiss();about();},false,"info"));
  dialog.show();
 }
 void about(){
  AlertDialog dialog=new AlertDialog.Builder(this)
   .setTitle("Ikariam Tracker "+installedVersion())
   .setIcon(getApplicationInfo().icon)
   .setMessage("Desenvolvido por Rui Ribeiro\nGitHub · @ruialexrib")
   .setPositiveButton("Fechar",null)
   .setNegativeButton("Verificar atualizações",(d,i)->updates.check(true))
   .setNeutralButton("GitHub",(d,i)->{try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://github.com/ruialexrib")));}catch(Exception e){Toast.makeText(this,"github.com/ruialexrib",Toast.LENGTH_LONG).show();}})
   .create();
  dialog.setOnShowListener(v->{setButtonIcon(dialog.getButton(AlertDialog.BUTTON_POSITIVE),"close",GREEN);setButtonIcon(dialog.getButton(AlertDialog.BUTTON_NEUTRAL),"link",GREEN);});
  dialog.show();
 }
 void settings(){
  LinearLayout form=vertical();form.setPadding(dp(20),dp(8),dp(20),dp(8));
  EditText address=field(form,"Endereço do Worker",BuildSettings.LOCAL_ALLOWED?TrackerStore.LOCAL:"https://…",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);address.setText(store.address().isEmpty()?(BuildSettings.LOCAL_ALLOWED?TrackerStore.LOCAL:""):store.address());
  form.addView(text("Introduz o endereço do teu Worker e a credencial de leitura desse servidor. Só será usada nesta ligação.",13,MUTED));
  EditText token=field(form,"Credencial privada","Introduzir token",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Configuração privada").setView(form).setNegativeButton("Cancelar",null).setPositiveButton("Guardar",null).create();
  dialog.setOnShowListener(v->{setButtonIcon(dialog.getButton(AlertDialog.BUTTON_POSITIVE),"check",GREEN);setButtonIcon(dialog.getButton(AlertDialog.BUTTON_NEGATIVE),"close",GREEN);dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(w->{
   String target,credential=token.getText().toString();
   try{target=TrackerStore.endpoint(address.getText().toString());}catch(IllegalArgumentException e){address.setError("Introduz um endereço HTTPS válido do Worker.");return;}
   try{EndpointPolicy.validateToken(credential);}catch(IllegalArgumentException e){token.setError("Introduz a credencial privada deste Worker.");return;}
   generation++;setBusy(false);updates.close();
   try{store.configure(target,credential);dialog.dismiss();accounts=new JSONArray();historyPager.reset();chartRows.clear();renderOverview();updates=new Updates(this);updates.ready();updates.resume();updates.start();refresh();}catch(Exception e){updates=new Updates(this);updates.ready();updates.resume();token.setError("Não foi possível guardar a configuração.");}
  });});dialog.show();
 }
 String displayDate(String utc){if(utc==null||utc.isEmpty()||utc.equals("null"))return "Desconhecido";try{return Instant.parse(utc).atZone(LISBON).format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"));}catch(Exception e){return "Desconhecido";}}
 String shortDate(long millis){return Instant.ofEpochMilli(millis).atZone(LISBON).format(DateTimeFormatter.ofPattern("dd/MM HH:mm"));}
 String number(long value){return java.text.NumberFormat.getIntegerInstance(Locale.forLanguageTag("pt-PT")).format(value);}
 String signed(long value){return (value>0?"+":"")+number(value);}
 void refresh(){
  if(store.address().isEmpty()){status("Configura a ligação privada para consultar as contas.",false);return;}
  if(busy)return;setBusy(true);status("A atualizar…",false);final int tag=++generation;final String selectedId=selected==null?null:selected.optString("id");
  executor.execute(()->{try{if(tag!=generation)return;TrackerStore.ConnectionSettings session=store.credentials();if(tag!=generation)return;JSONArray list=store.get("/accounts",session).getJSONArray("accounts");runOnUiThread(()->{if(tag!=generation||isFinishing())return;accounts=list;status("Atualizado às "+ZonedDateTime.now(LISBON).format(DateTimeFormatter.ofPattern("HH:mm")),false);JSONObject match=null;for(int i=0;i<list.length();i++){JSONObject a=list.optJSONObject(i);if(a!=null&&a.optString("id").equals(selectedId))match=a;}if(match==null){setBusy(false);selected=null;renderOverview();}else openAccount(match);});}catch(Exception e){runOnUiThread(()->{if(tag!=generation||isFinishing())return;setBusy(false);status("Não foi possível consultar a API. Verifica a ligação e a credencial.",true);});}});
 }
 void summaryCell(LinearLayout parent,String label,String value){LinearLayout c=vertical();c.setBackground(bg(BG,10));c.setPadding(dp(12),dp(10),dp(12),dp(10));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(3),0,dp(3),0);parent.addView(c,p);c.addView(text(label,12,MUTED));c.addView(bold(value,20,INK));}
 void labeled(LinearLayout c,String label,String value){LinearLayout r=row();r.setPadding(0,dp(6),0,dp(6));r.addView(text(label,12,MUTED),new LinearLayout.LayoutParams(0,-2,1));TextView v=bold(value,12,INK);v.setGravity(Gravity.END);r.addView(v);c.addView(r);}
 JSONObject metric(JSONObject account,int index){JSONObject all=account.optJSONObject("metrics");return all==null?null:all.optJSONObject(METRICS[index]);}
 void renderOverview(){
  selected=null;heading.setText("Visão geral");body.removeAllViews();
  if(accounts.length()==0){LinearLayout empty=card(body);empty.addView(bold("Sem contas registadas",17,INK));empty.addView(text("As contas surgem aqui após a primeira observação da extensão.",14,MUTED));return;}
  LinearLayout stats=card(body);LinearLayout r=row();summaryCell(r,"Contas",number(accounts.length()));int observed=0;for(int i=0;i<accounts.length();i++){JSONObject a=accounts.optJSONObject(i);if(a!=null&&!a.isNull("last_access"))observed++;}summaryCell(r,"Com acesso conhecido",number(observed));stats.addView(r);
  for(int i=0;i<accounts.length();i++){JSONObject a=accounts.optJSONObject(i);if(a==null)continue;LinearLayout c=card(body);c.addView(bold(a.optString("display_name"),21,INK));c.addView(text(a.optString("community")+" / Servidor "+a.optString("server_id")+" · Jogador "+a.optString("player_id"),12,MUTED));space(c,12);
   JSONObject m=metric(a,0),latest=m==null?null:m.optJSONObject("latest");JSONObject ref=m==null?null:m.optJSONObject("reference");
   c.addView(text("Pontuação total",12,MUTED));c.addView(bold(latest==null?"Desconhecido":number(latest.optLong("value")),31,INK));
   TextView delta=bold(m==null||m.isNull("delta")?"Sem dados suficientes":signed(m.optLong("delta"))+" / 24 h",14,m!=null&&!m.isNull("delta")&&m.optLong("delta")<0?RED:GREEN);c.addView(delta);if(latest!=null)c.addView(text("Medição: "+displayDate(latest.optString("observed_at")),12,MUTED));if(latest!=null&&ref!=null)c.addView(text("Referência: "+displayDate(ref.optString("observed_at")),12,MUTED));
   space(c,8);line(c);for(int j=4;j<METRICS.length;j++){JSONObject resource=metric(a,j);JSONObject value=resource==null?null:resource.optJSONObject("latest");labeled(c,LABELS[j],value==null?"Desconhecido":number(value.optLong("value")));}line(c);labeled(c,"Último acesso",displayDate(a.optString("last_access")));labeled(c,"Última sincronização",displayDate(a.optString("last_sync")));c.addView(button("Ver evolução",()->openAccount(a),false,"chart"));
  }
 }
 void openAccount(JSONObject account){
  // Keep the refresh indicator active while rebuilding the account and starting its history request.
  generation++;busy=false;selected=account;historyPager.reset();chartRows=new ArrayList<>();chosenMetric=0;heading.setText("Evolução da conta");body.removeAllViews();
  body.addView(button("Voltar às contas",()->{generation++;setBusy(false);renderOverview();scroll.smoothScrollTo(0,0);},false,"back"));space(body,4);
  LinearLayout c=card(body);c.addView(bold(account.optString("display_name"),23,INK));c.addView(text(account.optString("community")+" / Servidor "+account.optString("server_id")+" · Jogador "+account.optString("player_id"),13,MUTED));space(c,10);labeled(c,"Última observação",displayDate(account.optString("last_observation")));labeled(c,"Último acesso",displayDate(account.optString("last_access")));labeled(c,"Último início confirmado",displayDate(account.optString("last_login")));labeled(c,"Última sincronização",displayDate(account.optString("last_sync")));
  LinearLayout metricsCard=card(body);metricsCard.addView(bold("Métricas e evolução",18,INK));for(int i=0;i<METRICS.length;i++){JSONObject m=metric(account,i);JSONObject last=m==null?null:m.optJSONObject("latest"),reference=m==null?null:m.optJSONObject("reference");space(metricsCard,8);metricsCard.addView(bold(LABELS[i]+": "+(last==null?"Desconhecido":number(last.optLong("value"))),17,INK));if(last!=null)metricsCard.addView(text("Medição: "+displayDate(last.optString("observed_at")),12,MUTED));if(reference==null||m.isNull("delta"))metricsCard.addView(text("Sem dados suficientes",12,MUTED));else{metricsCard.addView(bold(signed(m.optLong("delta"))+" / 24 h",14,GREEN));metricsCard.addView(text("Referência: "+displayDate(reference.optString("observed_at")),12,MUTED));}if(i<METRICS.length-1){space(metricsCard,8);line(metricsCard);}}
  historyBody=vertical();body.addView(historyBody);scroll.smoothScrollTo(0,0);fetchHistory(null,false);
 }
 ArrayList<JSONObject> readRows(JSONArray rows,int max)throws JSONException{
  if(rows.length()>max)throw new JSONException("Resposta excede o limite de registos");
  ArrayList<JSONObject> result=new ArrayList<>();
  for(int i=0;i<rows.length();i++)result.add(rows.getJSONObject(i));
  return result;
 }
 void scrollToHistory(){scroll.post(()->{if(historyCard!=null&&selected!=null)scroll.smoothScrollTo(0,body.getTop()+historyBody.getTop()+historyCard.getTop());});}
 void previousHistory(){if(!busy&&historyPager.previous()){renderHistory();scrollToHistory();}}
 void nextHistory(){
  if(busy||!historyPager.canGoNext())return;
  if(historyPager.nextCached()){renderHistory();scrollToHistory();}
  else fetchHistory(historyPager.nextCursor(),true);
 }
 void fetchHistory(String cursor,boolean navigate){
  if(selected==null||busy)return;
  boolean first=!historyPager.hasPage();setBusy(true);final int tag=++generation;final String id=selected.optString("id");status("A consultar o histórico.",false);
  renderHistory();if(navigate)scrollToHistory();
  executor.execute(()->{try{
   if(tag!=generation)return;TrackerStore.ConnectionSettings session=store.credentials();if(tag!=generation)return;
   String route="/accounts/"+id+"/history";
   JSONObject page=store.get(route+"?limit="+HistoryPager.PAGE_SIZE+(cursor==null?"":"&cursor="+java.net.URLEncoder.encode(cursor,"UTF-8")),session);
   ArrayList<JSONObject> rows=readRows(page.getJSONArray("items"),HistoryPager.PAGE_SIZE);
   String next=page.isNull("next_cursor")?null:page.optString("next_cursor",null);
   ArrayList<JSONObject> graph=new ArrayList<>();
   if(first&&tag==generation){try{graph=readRows(store.get(route+"?limit=50",session).getJSONArray("items"),50);}catch(Exception unavailable){graph.addAll(rows);}}
   final ArrayList<JSONObject> graphResult=graph;
   runOnUiThread(()->{
    if(tag!=generation||isFinishing())return;
    setBusy(false);historyPager.accept(rows,next);
    if(first)chartRows=graphResult;
    status("Histórico atualizado",false);renderHistory();if(navigate)scrollToHistory();
   });
  }catch(Exception e){runOnUiThread(()->{
   if(tag!=generation||isFinishing())return;
   setBusy(false);status("Não foi possível carregar o histórico.",true);renderHistory();if(navigate)scrollToHistory();
  });}});
 }
 void renderHistory(){
  if(historyBody==null)return;historyBody.removeAllViews();LinearLayout chartCard=card(historyBody);chartCard.addView(bold("Evolução no tempo",18,INK));
  Spinner metricChoice=new Spinner(this);metricChoice.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,LABELS));metricChoice.setSelection(chosenMetric);chartCard.addView(metricChoice);
  TrendChart chart=new TrendChart(this);chartCard.addView(chart,new LinearLayout.LayoutParams(-1,dp(218)));TextView chartNote=text("",12,MUTED);chartCard.addView(chartNote);
  Runnable showChart=()->{ArrayList<long[]> points=new ArrayList<>();for(JSONObject r:chartRows){if(r.isNull(METRICS[chosenMetric]))continue;try{points.add(new long[]{Instant.parse(r.getString("observed_at")).toEpochMilli(),r.getLong(METRICS[chosenMetric])});}catch(Exception ignored){}}points.sort((a,b)->Long.compare(a[0],b[0]));chart.setPoints(points,METRICS[chosenMetric].equals("rank"));chartNote.setText(points.isEmpty()?"Ainda não existem medições desta métrica.":points.size()==1?"Uma medição disponível. São necessárias duas medições para traçar a evolução.":number(points.size())+" medições · "+shortDate(points.get(0)[0])+" a "+shortDate(points.get(points.size()-1)[0]));};showChart.run();
  metricChoice.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){public void onNothingSelected(AdapterView<?> v){}public void onItemSelected(AdapterView<?> p,View v,int i,long id){chosenMetric=i;showChart.run();}});
  LinearLayout history=card(historyBody);historyCard=history;history.addView(bold("Histórico de observações",18,INK));List<JSONObject> historyRows=historyPager.rows();if(historyRows.isEmpty())history.addView(text(busy?"A carregar observações.":"Sem observações disponíveis.",14,MUTED));
  for(JSONObject r:historyRows){space(history,8);history.addView(bold(displayDate(r.optString("observed_at")),14,INK));String kind=r.optString("kind");history.addView(text(kind.equals("login_confirmed")?"Início de sessão confirmado":kind.equals("score_only")?"Apenas pontuação":"Conta observada",12,MUTED));for(int i=0;i<METRICS.length;i++)if(!r.isNull(METRICS[i]))labeled(history,LABELS[i],number(r.optLong(METRICS[i])));line(history);}
  if(historyPager.hasPage()){
   space(history,8);
   TextView count=text("Página "+number(historyPager.pageNumber())+" · "+number(historyRows.size())+" "+(historyRows.size()==1?"registo":"registos"),13,MUTED);
   count.setGravity(Gravity.CENTER);history.addView(count);
   LinearLayout nav=row();
   Button previous=button("Anterior",this::previousHistory,false,"previous");previous.setEnabled(!busy&&historyPager.canGoPrevious());
   Button next=button("Seguinte",this::nextHistory,false,"next");next.setEnabled(!busy&&historyPager.canGoNext());
   LinearLayout.LayoutParams left=new LinearLayout.LayoutParams(0,-2,1);left.setMargins(0,0,dp(4),0);nav.addView(previous,left);
   LinearLayout.LayoutParams right=new LinearLayout.LayoutParams(0,-2,1);right.setMargins(dp(4),0,0,0);nav.addView(next,right);
   history.addView(nav);
  }else if(!busy)history.addView(button("Tentar novamente",()->fetchHistory(null,false),false,"refresh"));
 }
 @Override public void onBackPressed(){if(selected!=null){generation++;setBusy(false);renderOverview();scroll.smoothScrollTo(0,0);}else super.onBackPressed();}
 final class TrendChart extends View{
  final Paint p=new Paint(3);ArrayList<long[]> points=new ArrayList<>();boolean rank;
  TrendChart(Context ctx){super(ctx);setContentDescription("Gráfico de evolução da métrica");}
  void setPoints(ArrayList<long[]> data,boolean position){points=data;rank=position;setContentDescription(data.size()+" medições de "+LABELS[chosenMetric]);invalidate();}
  @Override protected void onDraw(Canvas canvas){super.onDraw(canvas);float left=dp(70),right=getWidth()-dp(12),top=dp(18),bottom=getHeight()-dp(30);if(right<=left||bottom<=top)return;Paint paint=p;paint.setTextSize(dp(11));paint.setColor(MUTED);if(points.isEmpty()){canvas.drawText("Sem medições",dp(12),getHeight()/2f,paint);return;}
   long min=Long.MAX_VALUE,max=Long.MIN_VALUE,start=points.get(0)[0],end=points.get(points.size()-1)[0];for(long[] pt:points){min=Math.min(min,pt[1]);max=Math.max(max,pt[1]);}
   double low=min,high=max;if(high==low){low=Math.max(rank?1:0,low-1);high+=1;}double time=Math.max(1d,end-start);
   for(int i=0;i<=3;i++){float y=top+(bottom-top)*i/3f;paint.setColor(LINE);paint.setStrokeWidth(dp(1));canvas.drawLine(left,y,right,y,paint);paint.setColor(MUTED);long value=Math.round(rank?low+(high-low)*i/3:high-(high-low)*i/3);canvas.drawText(number(value),dp(2),y+dp(4),paint);}
   Path path=new Path();for(int i=0;i<points.size();i++){long[] pt=points.get(i);float x=end==start?(left+right)/2f:left+(float)((pt[0]-start)/time*(right-left));double ratio=rank?(pt[1]-low)/(high-low):(high-pt[1])/(high-low);float y=top+(float)(ratio*(bottom-top));if(i==0)path.moveTo(x,y);else path.lineTo(x,y);}
   paint.setColor(GREEN);paint.setStrokeWidth(dp(2));paint.setStyle(Paint.Style.STROKE);canvas.drawPath(path,paint);paint.setStyle(Paint.Style.FILL);for(long[] pt:points){float x=end==start?(left+right)/2f:left+(float)((pt[0]-start)/time*(right-left));float y=top+(float)((rank?(pt[1]-low)/(high-low):(high-pt[1])/(high-low))*(bottom-top));canvas.drawCircle(x,y,dp(3),paint);}
   paint.setColor(MUTED);String first=shortDate(start),last=shortDate(end);canvas.drawText(first,left,bottom+dp(19),paint);if(start!=end)canvas.drawText(last,Math.max(left,right-paint.measureText(last)),bottom+dp(19),paint);
  }
 }
}
