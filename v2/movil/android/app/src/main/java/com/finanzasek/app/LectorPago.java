package com.finanzasek.app;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reconoce si un aviso es un pago que salió, solo para la notificación propia.
 * Mismos formatos que public/js/avisos-pago.js, que es quien decide al anotar.
 */
final class LectorPago {

    private static final int F = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final Pattern MONTO = Pattern.compile("(S/\\.?|US\\$|USD|\\$)\\s*(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)", F);
    private static final Pattern ENTRA = Pattern.compile("^\\s*.+?\\s+te\\s+(?:pag[oó]|yape[oó]|pline[oó]|sipe[oó]|envi[oó]|transfiri[oó]|deposit[oó])(?=\\s|$)", F | Pattern.MULTILINE);
    private static final Pattern PLIN = Pattern.compile("(?<!\\p{L})TRAN(?!\\p{L})[^\\n]*(?:\\n\\s*)?(?<!\\p{L})A:\\s*([^\\n(]+)", F);
    private static final Pattern ENVIADO = Pattern.compile("has enviado|pago ha sido enviado", F);
    private static final Pattern PUBLICIDAD = Pattern.compile("(?<!\\p{L})T\\s*y\\s*C(?!\\p{L})|T&C|sorteo|participa|inscr[ií]bete|promoci[oó]n|descuento|oferta|cr[eé]dito en minutos|solic[ií]talo|aprovecha|g[aá]nate|regalo|abre tu cuenta|evaluaci[oó]n crediticia", F);
    private static final Pattern RECIBIDO = Pattern.compile("(?<!\\p{L})(recibiste|te abonaron|abono|dep[oó]sito recibido|devoluci[oó]n)(?!\\p{L})", F);
    private static final Pattern SALIDA = Pattern.compile("(?<!\\p{L})(compra|consumo|pagaste|retiro|retiraste|transferiste|yapeaste|plineaste|enviaste|pago realizado|cargo)(?!\\p{L})", F);
    private static final Pattern TIENDA = Pattern.compile("(?<!\\p{L})en\\s+([A-Z0-9][^\\n.,(]{2,50}?)(?=\\s+(?:por|con|el|de)(?!\\p{L})|[.,(\\n]|$)");

    /** "S/ 4.00" */
    final String monto;
    /** A quién, o '' si el aviso no lo dice. */
    final String quien;
    /** "Plin", o '' */
    final String canal;

    private LectorPago(String monto, String quien, String canal) {
        this.monto = monto;
        this.quien = quien;
        this.canal = canal;
    }

    /** El pago que salió, o null si no lo es (entró plata, publicidad, otra cosa). */
    static LectorPago leer(String titulo, String texto) {
        String t = titulo == null ? "" : titulo, x = texto == null ? "" : texto.replace("\r", "");
        String todo = t + "\n" + x;
        Matcher m = MONTO.matcher(x);
        if (!m.find()) {
            m = MONTO.matcher(t);
            if (!m.find()) return null;
        }
        double valor = Double.parseDouble(m.group(2).replace(",", ""));
        if (valor <= 0) return null;
        boolean soles = m.group(1).toUpperCase(Locale.ROOT).startsWith("S");
        String monto = (soles ? "S/ " : "US$ ") + String.format(Locale.US, "%,.2f", valor);

        if (ENTRA.matcher(x).find()) return null;
        Matcher r = PLIN.matcher(x);
        if (r.find()) return new LectorPago(monto, nombre(r.group(1)), "Plin");
        if (ENVIADO.matcher(todo).find()) return new LectorPago(monto, "", "");
        if (PUBLICIDAD.matcher(todo).find() || RECIBIDO.matcher(todo).find() || !SALIDA.matcher(todo).find()) return null;
        r = TIENDA.matcher(x);
        return new LectorPago(monto, r.find() ? nombre(r.group(1)) : "", "");
    }

    /** Título del aviso propio. medio: el nombre de la app que avisó. */
    String titulo(String medio) {
        String con = canal.isEmpty() ? medio : canal;
        return (con.isEmpty() ? "Pago" : con) + " de " + monto + (quien.isEmpty() ? "" : " a " + quien);
    }

    private static String nombre(String s) {
        String n = s.replaceAll("\\*+", "").replaceAll("\\s+", " ").trim();
        return n.length() > 60 ? n.substring(0, 60).trim() : n;
    }

    /** Sin tildes ni mayúsculas, igual que normalizar() en formato.js. */
    static String clave(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("[\\u0300-\\u036f]", "")
            .toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
    }
}
