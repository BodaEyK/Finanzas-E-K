package com.finanzasek.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/** Puente entre la app web y el lector de avisos (window.Capacitor.Plugins.Avisos). */
@CapacitorPlugin(name = "Avisos")
public class AvisosPlugin extends Plugin {

    @PluginMethod
    public void estado(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("permiso", tienePermiso(c));
        r.put("bateria", sinRestriccionBateria(c));
        r.put("elegidas", new JSArray(AvisosAlmacen.elegidas(c)));
        r.put("pendientes", AvisosAlmacen.pendientes(c).length());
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
