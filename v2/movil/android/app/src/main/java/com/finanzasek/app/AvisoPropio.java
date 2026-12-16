package com.finanzasek.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/**
 * El aviso de Finanzas E&K al detectar un pago: "Plin de S/ 4.00 a …".
 * Al tocarlo, la app se abre con ese pago listo para anotar. Nada se anota solo.
 */
public class AvisoPropio extends BroadcastReceiver {

    static final String ANOTAR = "com.finanzasek.app.ANOTAR";
    static final String EXTRA_ID = "aviso";
    private static final String AHORA_NO = "com.finanzasek.app.AHORA_NO";
    private static final String CANAL = "pagos";
    private static final int NUMERO = 1;   // cada pago se distingue por su etiqueta (el id del aviso)

    static boolean permitido(Context c) {
        boolean ok = Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        return ok && NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    /** Muestra el aviso si el texto es un pago que salió y la persona no lo apagó. */
    static void mostrar(Context c, String id, String app, String titulo, String texto) {
        if (!AvisosAlmacen.avisarPago(c) || !permitido(c)) return;
        LectorPago p = LectorPago.leer(titulo, texto);
        if (p == null) return;

        String medio = medioDe(app), detalle;
        String categoria = p.quien.isEmpty() ? "" : AvisosAlmacen.habitual(c, LectorPago.clave(p.quien));
        if (p.quien.isEmpty() && medio.equals("Sip")) detalle = "Comparte el voucher para saber a quién, o tócalo y escríbelo tú.";
        else detalle = "Tócalo para anotarlo." + (categoria.isEmpty() ? "" : " La última vez fue " + categoria + ".");

        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel canal = new NotificationChannel(CANAL, "Pagos por anotar", NotificationManager.IMPORTANCE_HIGH);
            canal.setDescription("Te avisa cuando pagas, para anotar el gasto al momento.");
            c.getSystemService(NotificationManager.class).createNotificationChannel(canal);
        }
        int fijo = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent abrir = new Intent(c, MainActivity.class).setAction(ANOTAR).putExtra(EXTRA_ID, id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Intent no = new Intent(c, AvisoPropio.class).setAction(AHORA_NO).putExtra(EXTRA_ID, id);
        PendingIntent alAbrir = PendingIntent.getActivity(c, id.hashCode(), abrir, fijo);

        NotificationCompat.Builder n = new NotificationCompat.Builder(c, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setColor(0xFFB85C44)
            .setContentTitle(p.titulo(medio))
            .setContentText(detalle)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(detalle))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)   // con el celular bloqueado no muestra montos ni nombres
            .setAutoCancel(true)
            .setContentIntent(alAbrir)
            .addAction(0, "Anotar", alAbrir)
            .addAction(0, "Ahora no", PendingIntent.getBroadcast(c, id.hashCode(), no, fijo));
        try {
            NotificationManagerCompat.from(c).notify(id, NUMERO, n.build());
        } catch (SecurityException ignorada) {
            // Se quitó el permiso justo ahora: el pago igual queda en "Por revisar"
        }
    }

    static void quitar(Context c, String id) {
        NotificationManagerCompat.from(c).cancel(id, NUMERO);
    }

    /** "Ahora no": se quita de la barra; el pago sigue en "Por revisar". */
    @Override
    public void onReceive(Context c, Intent i) {
        String id = i.getStringExtra(EXTRA_ID);
        if (AHORA_NO.equals(i.getAction()) && id != null) quitar(c, id);
    }

    private static String medioDe(String app) {
        switch (app) {
            case "com.bcp.innovacxion.yapeapp": return "Yape";
            case "pe.solera.tarjetaoh": return "Sip";
            case "pe.com.interbank.mobilebanking": return "Interbank";
            case "com.bcp.bank.bcp": return "BCP";
            default: return "";
        }
    }
}
