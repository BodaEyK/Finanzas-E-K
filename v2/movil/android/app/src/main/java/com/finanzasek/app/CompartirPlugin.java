package com.finanzasek.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Recibe lo que se comparte con Finanzas E&K (window.Capacitor.Plugins.Compartir):
 * la imagen de una constancia de pago, o su texto. Espera en la carpeta privada de
 * la app hasta que la web la lee y la borra. Lo que nadie leyó se borra a los 7 días.
 */
@CapacitorPlugin(name = "Compartir")
public class CompartirPlugin extends Plugin {

    private static final String CARPETA = "compartido";
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private static final int MAX_LADO = 1568;       // lo que el lector aprovecha
    private static final int MAX_TEXTO = 2000;
    private static final int MAX_ESPERA = 10;
    private static final long DIAS_7 = 7L * 24 * 3600 * 1000;

    private final ExecutorService hilo = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        hilo.execute(() -> limpiar(getContext()));
        recibir(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        recibir(intent);
    }

    @Override
    protected void handleOnDestroy() {
        hilo.shutdown();
    }

    private void recibir(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return;
        // Al volver a la app desde "Recientes", Android repite el mismo pedido
        if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        final String tipo = i.getType() == null ? "" : i.getType();
        final Uri uri = extraUri(i);
        final CharSequence texto = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        i.setAction(Intent.ACTION_MAIN);             // no se procesa dos veces (ej. al girar el celular)
        i.removeExtra(Intent.EXTRA_STREAM);
        i.removeExtra(Intent.EXTRA_TEXT);

        final Context c = getContext().getApplicationContext();
        hilo.execute(() -> {
            boolean ok = false;
            try {
                if (tipo.startsWith("image/") && uri != null) ok = guardarImagen(c, uri);
                else if (tipo.equals("text/plain") && texto != null) ok = guardarTexto(c, texto.toString());
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                ok = false;                          // imagen dañada, enorme o sin permiso para leerla
            }
            if (ok) notifyListeners("compartido", new JSObject(), true);
        });
    }

    @SuppressWarnings("deprecation")
    private static Uri extraUri(Intent i) {
        try {
            return Build.VERSION.SDK_INT >= 33 ? i.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /* ---------- Guardar mientras espera ---------- */

    private static File carpeta(Context c) {
        File d = new File(c.getNoBackupFilesDir(), CARPETA);
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static File[] archivos(Context c) {
        File[] fs = carpeta(c).listFiles((d, n) -> n.matches("\\d{13}-[0-9a-f]{8}\\.(jpg|txt)"));
        if (fs == null) return new File[0];
        Arrays.sort(fs, (a, b) -> a.getName().compareTo(b.getName()));
        return fs;
    }

    private static void limpiar(Context c) {
        File[] fs = archivos(c);
        long limite = System.currentTimeMillis() - DIAS_7;
        for (int i = 0; i < fs.length; i++) {
            if (i < fs.length - MAX_ESPERA || cuando(fs[i]) < limite) fs[i].delete();
        }
    }

    private static long cuando(File f) {
        return Long.parseLong(f.getName().substring(0, 13));
    }

    private static void escribir(Context c, String extension, byte[] datos) throws IOException {
        String nombre = System.currentTimeMillis() + "-" + String.format("%08x", new java.security.SecureRandom().nextInt()) + extension;
        File parcial = new File(carpeta(c), nombre + ".tmp");
        try (FileOutputStream s = new FileOutputStream(parcial)) { s.write(datos); }
        if (!parcial.renameTo(new File(carpeta(c), nombre))) { parcial.delete(); throw new IOException("No se pudo guardar"); }
        limpiar(c);
    }

    private static boolean guardarTexto(Context c, String texto) throws IOException {
        String t = texto.trim();
        if (t.isEmpty()) return false;
        escribir(c, ".txt", t.substring(0, Math.min(t.length(), MAX_TEXTO)).getBytes(StandardCharsets.UTF_8));
        return true;
    }

    /** Solo content:// de otra app: así nadie puede pedir que se lea un archivo propio. */
    private static boolean guardarImagen(Context c, Uri uri) throws IOException {
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) return false;
        String autoridad = uri.getAuthority();
        if (autoridad == null || autoridad.contains(c.getPackageName())) return false;

        byte[] original;
        try (InputStream s = c.getContentResolver().openInputStream(uri)) {
            if (s == null) return false;
            original = leerTodo(s);
        }
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(original, 0, original.length, o);
        int lado = Math.max(o.outWidth, o.outHeight);
        if (lado <= 0) return false;
        o.inJustDecodeBounds = false;
        o.inSampleSize = 1;
        while (lado / (o.inSampleSize * 2) >= MAX_LADO) o.inSampleSize *= 2;
        Bitmap b = BitmapFactory.decodeByteArray(original, 0, original.length, o);
        if (b == null) return false;

        // JPEG sobre blanco: sin transparencias y sin los datos ocultos de la foto (lugar, modelo)
        float escala = Math.min(1f, (float) MAX_LADO / Math.max(b.getWidth(), b.getHeight()));
        int ancho = Math.max(1, Math.round(b.getWidth() * escala)), alto = Math.max(1, Math.round(b.getHeight() * escala));
        Bitmap lisa = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888);
        Canvas lienzo = new Canvas(lisa);
        lienzo.drawColor(Color.WHITE);
        lienzo.drawBitmap(b, null, new android.graphics.Rect(0, 0, ancho, alto), new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG));
        ByteArrayOutputStream sal = new ByteArrayOutputStream();
        lisa.compress(Bitmap.CompressFormat.JPEG, 88, sal);
        b.recycle();
        lisa.recycle();
        escribir(c, ".jpg", sal.toByteArray());
        return true;
    }

    private static byte[] leerTodo(InputStream s) throws IOException {
        ByteArrayOutputStream sal = new ByteArrayOutputStream();
        byte[] trozo = new byte[16384];
        int n;
        while ((n = s.read(trozo)) > 0) {
            sal.write(trozo, 0, n);
            if (sal.size() > MAX_BYTES) throw new IOException("Demasiado grande");
        }
        return sal.toByteArray();
    }

    /* ---------- Para la web ---------- */

    /** Solo nombres de la lista: un id nunca puede apuntar fuera de la carpeta. */
    private File buscar(PluginCall call) {
        String id = call.getString("id", "");
        for (File f : archivos(getContext())) if (f.getName().equals(id)) return f;
        return null;
    }

    @PluginMethod
    public void lista(PluginCall call) {
        JSArray items = new JSArray();
        for (File f : archivos(getContext())) {
            JSObject o = new JSObject();
            boolean texto = f.getName().endsWith(".txt");
            o.put("id", f.getName());
            o.put("tipo", texto ? "texto" : "imagen");
            o.put("cuando", cuando(f));
            if (texto) {
                try (FileInputStream s = new FileInputStream(f)) { o.put("texto", new String(leerTodo(s), StandardCharsets.UTF_8)); }
                catch (IOException e) { o.put("texto", ""); }
            }
            items.put(o);
        }
        JSObject r = new JSObject();
        r.put("items", items);
        call.resolve(r);
    }

    @PluginMethod
    public void leer(PluginCall call) {
        File f = buscar(call);
        if (f == null) { call.reject("Ya no está"); return; }
        try (FileInputStream s = new FileInputStream(f)) {
            JSObject r = new JSObject();
            r.put("datos", Base64.encodeToString(leerTodo(s), Base64.NO_WRAP));
            call.resolve(r);
        } catch (IOException e) {
            call.reject("No se pudo abrir");
        }
    }

    @PluginMethod
    public void borrar(PluginCall call) {
        File f = buscar(call);
        if (f != null) f.delete();
        call.resolve();
    }
}
