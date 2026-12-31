package br.marcelo.compras;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * Mantém o app vivo e com internet enquanto a página lê uma foto ou busca preços, mesmo fora da tela.
 * O trabalho continua na página; aqui ficam só a notificação de andamento e a trava que não deixa o processador dormir.
 */
public class TrabalhoService extends Service {
    private static final int ANDAMENTO = 1, RESULTADO = 2;
    private static final long LIMITE = 30 * 60_000L;      // sem notícia da página por este tempo, encerra
    private static final Handler ui = new Handler(Looper.getMainLooper());
    private static String texto = "";
    private static volatile boolean pedido;                       // já pediu ao Android para começar
    static boolean trabalhando() { return pedido; }

    /** Começa ou atualiza o andamento; texto vazio encerra. Só no fio principal. */
    static void andamento(Context c, String t) {
        Context app = c.getApplicationContext();
        ui.removeCallbacksAndMessages(null);
        if (t.isEmpty()) {
            // espera um pouco: entre ler a foto e buscar os preços há um intervalo, e fora da tela não dá para recomeçar
            if (pedido) ui.postDelayed(() -> parar(app), 8_000);
            return;
        }
        texto = t;
        ui.postDelayed(() -> parar(app), LIMITE);
        if (pedido) { try { gerente(app).notify(ANDAMENTO, aviso(app)); } catch (Exception ignored) { } return; }
        try { app.startForegroundService(new Intent(app, TrabalhoService.class)); pedido = true; }
        catch (Exception ignored) { ui.removeCallbacksAndMessages(null); }   // fora da tela o Android não deixa começar: segue sem o serviço
    }
    static void parar(Context c) {
        ui.removeCallbacksAndMessages(null);
        if (pedido) { pedido = false; c.getApplicationContext().stopService(new Intent(c.getApplicationContext(), TrabalhoService.class)); }
    }
    /** O resultado, quando a pessoa está fora do app. */
    static void resultado(Context c, String t) {
        try {
            gerente(c).notify(RESULTADO, new Notification.Builder(c, "resultados").setSmallIcon(R.drawable.ic_aviso).setContentTitle("Compras do Apê").setContentText(t)
                    .setStyle(new Notification.BigTextStyle().bigText(t)).setContentIntent(abrir(c)).setAutoCancel(true).build());
        } catch (Exception ignored) { }
    }
    static void limparResultado(Context c) { try { gerente(c).cancel(RESULTADO); } catch (Exception ignored) { } }

    private static NotificationManager gerente(Context c) {
        NotificationManager g = c.getSystemService(NotificationManager.class);
        g.createNotificationChannel(new NotificationChannel("andamento", "Buscas em andamento", NotificationManager.IMPORTANCE_LOW));
        g.createNotificationChannel(new NotificationChannel("resultados", "Preços e fotos prontos", NotificationManager.IMPORTANCE_DEFAULT));
        return g;
    }
    private static PendingIntent abrir(Context c) {
        return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private static Notification aviso(Context c) {
        gerente(c);
        return new Notification.Builder(c, "andamento").setSmallIcon(R.drawable.ic_aviso).setContentTitle("Compras do Apê").setContentText(texto)
                .setContentIntent(abrir(c)).setOngoing(true).setOnlyAlertOnce(true).setProgress(0, 0, true).build();
    }

    private PowerManager.WakeLock trava;
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ANDAMENTO, aviso(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(ANDAMENTO, aviso(this));
            if (trava == null) {
                trava = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "compras:busca");
                trava.setReferenceCounted(false); trava.acquire(LIMITE);
            }
        } catch (Exception e) { pedido = false; stopSelf(); }
        return START_NOT_STICKY;
    }
    /** Fechou o app na lista de recentes: a página morreu junto, e ela continua do que faltava na próxima abertura. */
    @Override public void onTaskRemoved(Intent i) { parar(this); }
    @Override public void onDestroy() {
        if (trava != null && trava.isHeld()) trava.release();
        trava = null; pedido = false; super.onDestroy();
    }
}
