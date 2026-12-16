package com.finanzasek.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/** Puente entre la app web y el lector de avisos (window.Capacitor.Plugins.Avisos). */
@CapacitorPlugin(name = "Avisos", permissions = @Permission(alias = "notificaciones", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class AvisosPlugin extends Plugin {

    /* ---------- Se tocó el aviso propio de un pago ---------- */

    @Override
    public void load() {
        recibir(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        recibir(intent);
    }

    private void recibir(Intent i) {
        if (i == null || !AvisoPropio.ANOTAR.equals(i.getAction())) return;
        // Al volver desde "Recientes", Android repite el mismo pedido
        if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String id = i.getStringExtra(AvisoPropio.EXTRA_ID);
        i.setAction(Intent.ACTION_MAIN);             // no se abre dos veces
        i.removeExtra(AvisoPropio.EXTRA_ID);
        if (id == null || !id.matches("av[A-Za-z0-9]{20}")) return;
        AvisoPropio.quitar(getContext(), id);        // el botón "Anotar" no lo quita solo
        JSObject r = new JSObject();
        r.put("id", id);
        notifyListeners("anotar", r, true);          // espera a que la web esté lista
    }

    /** Prende o apaga el aviso al pagar; si falta el permiso de Android, lo pide. */
    @PluginMethod
    public void avisarPagos(PluginCall call) {
        boolean activo = Boolean.TRUE.equals(call.getBoolean("activo", false));
        AvisosAlmacen.guardarAvisarPago(getContext(), activo);
        if (activo && Build.VERSION.SDK_INT >= 33 && getPermissionState("notificaciones") != PermissionState.GRANTED) {
            requestPermissionForAlias("notificaciones", call, "trasPermiso");
        } else {
            responderAvisar(call);
        }
    }

    @PermissionCallback
    private void trasPermiso(PluginCall call) {
        responderAvisar(call);
    }

    private void responderAvisar(PluginCall call) {
        JSObject r = new JSObject();
        r.put("activo", avisaPagos(getContext()));
        call.resolve(r);
    }

    private static boolean avisaPagos(Context c) {
        return AvisosAlmacen.avisarPago(c) && AvisoPropio.permitido(c);
    }

    /** { categorias: { nombre: categoría } } */
    @PluginMethod
    public void guardarHabituales(PluginCall call) {
        JSObject m = call.getObject("categorias");
        if (m == null) { call.reject("Faltan las categorías"); return; }
        AvisosAlmacen.guardarHabituales(getContext(), m);
        call.resolve();
    }

    /** Ya se decidieron: sus avisos salen de la barra de notificaciones. */
    @PluginMethod
    public void quitarAvisos(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids == null) { call.reject("Faltan los ids"); return; }
        for (String id : AvisosAlmacen.aLista(ids)) AvisoPropio.quitar(getContext(), id);
        call.resolve();
    }

    @PluginMethod
    public void estado(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("permiso", tienePermiso(c));
        r.put("bateria", sinRestriccionBateria(c));
        r.put("elegidas", new JSArray(AvisosAlmacen.elegidas(c)));
        r.put("pendientes", AvisosAlmacen.pendientes(c).length());
        r.put("avisarPago", avisaPagos(c));
        call.resolve(r);
    }

    @PluginMethod
    public void abrirPermiso(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void abrirBateria(PluginCall call) {
        Context c = getContext();
        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + c.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
        } catch (RuntimeException e) {
            Intent ajustes = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            ajustes.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(ajustes);
        }
        call.resolve();
    }

    @PluginMethod
    public void guardarElegidas(PluginCall call) {
        JSArray apps = call.getArray("apps");
        if (apps == null) { call.reject("Faltan las apps"); return; }
        Set<String> s = new HashSet<>();
        for (String a : AvisosAlmacen.aLista(apps)) if (a.matches("[A-Za-z0-9_.]{3,120}")) s.add(a);
        AvisosAlmacen.guardarElegidas(getContext(), s);
        call.resolve();
    }

    /** Apps que enviaron avisos (nombre visible y paquete), para poder elegirlas. */
    @PluginMethod
    public void vistas(PluginCall call) {
        Context c = getContext();
        PackageManager pm = c.getPackageManager();
        JSONObject v = AvisosAlmacen.vistas(c);
        JSArray lista = new JSArray();
        for (Iterator<String> it = v.keys(); it.hasNext(); ) {
            String app = it.next();
            JSONObject f = v.optJSONObject(app);
            JSObject o = new JSObject();
            o.put("app", app);
            o.put("nombre", nombreDe(pm, app));
            o.put("veces", f == null ? 0 : f.optInt("veces"));
            o.put("ultima", f == null ? 0 : f.optLong("ultima"));
            lista.put(o);
        }
        JSObject r = new JSObject();
        r.put("apps", lista);
        call.resolve(r);
    }

    @PluginMethod
    public void pendientes(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("avisos", new JSArray(AvisosAlmacen.pendientes(getContext()).toString())); }
        catch (JSONException e) { r.put("avisos", new JSArray()); }
        call.resolve(r);
    }

    @PluginMethod
    public void confirmar(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids == null) { call.reject("Faltan los ids"); return; }
        List<String> l = AvisosAlmacen.aLista(ids);
        AvisosAlmacen.confirmar(getContext(), l);
        call.resolve();
    }

    /* ---------- Ayudas ---------- */

    private static boolean tienePermiso(Context c) {
        String activos = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (TextUtils.isEmpty(activos)) return false;
        ComponentName mio = new ComponentName(c, AvisosListener.class);
        for (String s : activos.split(":")) {
            ComponentName cn = ComponentName.unflattenFromString(s);
            if (mio.equals(cn)) return true;
        }
        return false;
    }

    private static boolean sinRestriccionBateria(Context c) {
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
    }

    private static String nombreDe(PackageManager pm, String app) {
        try {
            ApplicationInfo ai = pm.getApplicationInfo(app, 0);
            return pm.getApplicationLabel(ai).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return app;
        }
    }
}
