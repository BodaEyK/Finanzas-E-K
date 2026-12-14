package com.finanzasek.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Android le pasa a este servicio cada notificación del celular (si el
 * usuario dio "Acceso a notificaciones"). Solo se guarda el texto de las
 * apps de pago elegidas; del resto solo se anota el nombre del paquete,
 * para poder elegirlas en la app. Nada se envía desde aquí: la app lo
 * sube al servidor cuando se abre.
 */
public class AvisosListener extends NotificationListenerService {

    private static final int MAX_TEXTO = 1000;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            String app = sbn.getPackageName();
            if (app == null || app.equals(getPackageName())) return;
            Notification n = sbn.getNotification();
            if (n == null) return;
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;   // el resumen del grupo repite los avisos
            if ((n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;   // "sincronizando", música, etc.

            AvisosAlmacen.anotarVista(this, app, sbn.getPostTime());
            if (!AvisosAlmacen.elegidas(this).contains(app)) return;

            Bundle e = n.extras;
            String titulo = texto(e, Notification.EXTRA_TITLE);
            String cuerpo = texto(e, Notification.EXTRA_BIG_TEXT);
            if (cuerpo.isEmpty()) cuerpo = texto(e, Notification.EXTRA_TEXT);
            if (titulo.isEmpty() && cuerpo.isEmpty()) return;

            // El mismo aviso a veces se vuelve a publicar (se actualiza): se guarda una vez
            String huella = app + "|" + titulo + "|" + cuerpo + "|" + (sbn.getPostTime() / 60000);

            JSONObject aviso = new JSONObject()
                .put("id", AvisosAlmacen.nuevoId())
                .put("app", app)
                .put("titulo", corto(titulo))
                .put("texto", corto(cuerpo))
                .put("recibido_en", iso(sbn.getPostTime()));
            AvisosAlmacen.agregar(this, aviso, huella);
        } catch (JSONException | RuntimeException ignorada) {
            // Un aviso raro nunca debe tumbar el servicio
        }
    }

    private static String texto(Bundle e, String clave) {
        if (e == null) return "";
        CharSequence v = e.getCharSequence(clave);
        return v == null ? "" : v.toString().trim();
    }

    private static String corto(String s) {
        return s.length() > MAX_TEXTO ? s.substring(0, MAX_TEXTO) : s;
    }

    static String iso(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(ms));
    }
}
