package com.finanzasek.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Nombres y montos inventados, con los formatos reales de cada app. */
public class LectorPagoTest {

    private static String titulo(String medio, String t, String x) {
        LectorPago p = LectorPago.leer(t, x);
        return p == null ? null : p.titulo(medio);
    }

    @Test
    public void pagosQueSalen() {
        assertEquals("Plin de S/ 4.00 a Ana Ruiz Paz", titulo("Interbank", "Interbank", "TRAN S/ 4.00 A: Ana Ruiz Paz (15/12/2026 08:01)"));
        assertEquals("Plin de S/ 4.00 a Ana Ruiz", titulo("Interbank", "Interbank", "TRAN S/ 4.00\nA: ANA** RUIZ (15/12)".replace("ANA** RUIZ", "Ana** Ruiz")));
        assertEquals("Sip de S/ 14.00", titulo("Sip", "Sip", "Has enviado el monto de S/ 14.00"));
        assertEquals("BCP de S/ 1,250.50 a PLAZA SUR", titulo("BCP", "BCP", "Realizaste una compra de S/ 1,250.50 en PLAZA SUR con tu tarjeta"));
        assertEquals("BCP de US$ 10.00 a NUBE", titulo("BCP", "BCP", "Consumo de $10 en NUBE."));
    }

    @Test
    public void loQueNoEsUnPagoMio() {
        assertNull(LectorPago.leer("Yape", "Ana Ruiz te envió un pago por S/ 1.62."));
        assertNull(LectorPago.leer("Interbank", "Ana Ruiz te plineó S/4.00"));
        assertNull(LectorPago.leer("Sip", "Ana Ruiz te pagó S/1.62"));
        assertNull(LectorPago.leer("BCP", "Recibiste un abono de S/ 20.00"));
        assertNull(LectorPago.leer("Interbank", "¡Aprovecha! Compra con S/ 50 de descuento"));
        assertNull(LectorPago.leer("Interbank", "Tu estado de cuenta ya está listo"));
        assertNull(LectorPago.leer("Sip", "Has enviado el monto de S/ 0.00"));
        assertNull(LectorPago.leer(null, null));
    }

    @Test
    public void claveIgualQueLaApp() {
        assertEquals("ana munoz leon", LectorPago.clave("  ANA  Muñoz León "));
    }
}
