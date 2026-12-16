package com.finanzasek.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Guarda en el celular los avisos de pago hasta que la app los sube al
 * servidor. También recuerda qué apps leer y qué apps enviaron avisos
 * (solo el nombre del paquete, nunca el texto de las apps no elegidas).
 */
final class AvisosAlmacen {

    /** Apps de pago que se leen por defecto (se pueden cambiar en la app). */
    static final String[] POR_DEFECTO = {
        "com.bcp.innovacxion.yapeapp",      // Yape
        "com.bcp.bank.bcp",                 // BCP
        "pe.com.interbank.mobilebanking",   // Interbank (incluye Plin)
    };

    private static final String PREFS = "avisos";
    private static final String COLA = "cola";
    private static final String ELEGIDAS = "elegidas";
    private static final String VISTAS = "vistas";
    private static final String HUELLAS = "huellas";
    private static final String AVISAR = "avisar_pago";
    private static final String HABITUALES = "habituales";
    private static final int MAX_COLA = 500;
    private static final int MAX_HUELLAS = 300;
    private static final int MAX_VISTAS = 60;
    private static final SecureRandom AZAR = new SecureRandom();
    private static final char[] LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".toCharArray();

    private AvisosAlmacen() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String nuevoId() {
        StringBuilder s = new StringBuilder("av");
        for (int i = 0; i < 20; i++) s.append(LETRAS[AZAR.nextInt(LETRAS.length)]);
        return s.toString();
    }

    /* ---------- Apps elegidas ---------- */

    static synchronized Set<String> elegidas(Context c) {
        Set<String> s = prefs(c).getStringSet(ELEGIDAS, null);
        return s == null ? new HashSet<>(Arrays.asList(POR_DEFECTO)) : new HashSet<>(s);
    }

    static synchronized void guardarElegidas(Context c, Set<String> apps) {
        prefs(c).edit().putStringSet(ELEGIDAS, new HashSet<>(apps)).apply();
    }

    /* ---------- Apps que enviaron avisos (sin contenido) ---------- */

    static synchronized void anotarVista(Context c, String app, long cuando) {
        try {
            JSONObject v = new JSONObject(prefs(c).getString(VISTAS, "{}"));
            JSONObject f = v.optJSONObject(app);
            if (f == null) {
                if (v.length() >= MAX_VISTAS) return;
                f = new JSONObject().put("veces", 0);
            }
            f.put("veces", f.optInt("veces") + 1).put("ultima", cuando);
            v.put(app, f);
            prefs(c).edit().putString(VISTAS, v.toString()).apply();
        } catch (JSONException ignorada) { /* no es crítico */ }
    }

    static synchronized JSONObject vistas(Context c) {
        try { return new JSONObject(prefs(c).getString(VISTAS, "{}")); }
        catch (JSONException e) { return new JSONObject(); }
    }

    /* ---------- Aviso propio al pagar ---------- */

    static boolean avisarPago(Context c) {
        return prefs(c).getBoolean(AVISAR, true);
    }

    static void guardarAvisarPago(Context c, boolean si) {
        prefs(c).edit().putBoolean(AVISAR, si).apply();
    }

    /** Categoría usada la última vez con cada nombre (la envía la app, queda en el celular). */
    static void guardarHabituales(Context c, JSONObject categorias) {
        prefs(c).edit().putString(HABITUALES, categorias.toString()).apply();
    }

    static String habitual(Context c, String clave) {
        try { return new JSONObject(prefs(c).getString(HABITUALES, "{}")).optString(clave, ""); }
        catch (JSONException e) { return ""; }
    }

    /* ---------- Cola de avisos ---------- */

    /** Agrega un aviso si no es repetido. Devuelve true si se guardó. */
    static synchronized boolean agregar(Context c, JSONObject aviso, String huella) {
        SharedPreferences p = prefs(c);
        try {
            JSONArray huellas = new JSONArray(p.getString(HUELLAS, "[]"));
            for (int i = 0; i < huellas.length(); i++) if (huella.equals(huellas.optString(i))) return false;
            huellas.put(huella);
            while (huellas.length() > MAX_HUELLAS) huellas.remove(0);

            JSONArray cola = new JSONArray(p.getString(COLA, "[]"));
            cola.put(aviso);
            while (cola.length() > MAX_COLA) cola.remove(0);

            p.edit().putString(COLA, cola.toString()).putString(HUELLAS, huellas.toString()).apply();
            return true;
        } catch (JSONException e) {
            return false;
        }
    }

    static synchronized JSONArray pendientes(Context c) {
        try { return new JSONArray(prefs(c).getString(COLA, "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    /** Quita de la cola los avisos que el servidor ya guardó. */
    static synchronized void confirmar(Context c, List<String> ids) {
        Set<String> listos = new HashSet<>(ids);
        JSONArray cola = pendientes(c);
        JSONArray quedan = new JSONArray();
        for (int i = 0; i < cola.length(); i++) {
            JSONObject a = cola.optJSONObject(i);
            if (a != null && !listos.contains(a.optString("id"))) quedan.put(a);
        }
        prefs(c).edit().putString(COLA, quedan.toString()).apply();
    }

    static List<String> aLista(JSONArray a) {
        List<String> l = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) l.add(a.optString(i));
        return l;
    }
}
