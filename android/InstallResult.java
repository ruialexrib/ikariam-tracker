package pt.ruialexrib.ikariamtracker;

import android.content.*;
import android.content.pm.PackageInstaller;
import android.widget.Toast;

// Only the explicit PendingIntent issued to the system installer can reach this receiver externally.
public final class InstallResult extends BroadcastReceiver {
 public void onReceive(Context context,Intent result){
  int status=result.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
  if(status==PackageInstaller.STATUS_SUCCESS)return;
  if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
   Intent prompt=result.getParcelableExtra(Intent.EXTRA_INTENT);
   if(prompt!=null)try{
    context.startActivity(prompt.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    return;
   }catch(ActivityNotFoundException|SecurityException ignored){}
  }
  String message=status==PackageInstaller.STATUS_FAILURE_ABORTED?"Atualização cancelada.":
    "Não foi possível instalar a atualização. Tenta novamente em Sobre.";
  Toast.makeText(context,message,Toast.LENGTH_LONG).show();
 }
}
