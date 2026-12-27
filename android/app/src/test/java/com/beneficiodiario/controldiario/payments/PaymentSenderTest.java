package com.beneficiodiario.controldiario.payments;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.beneficiodiario.controldiario.payments.PaymentSender.Outcome;
import java.time.ZoneId;
import org.junit.Test;

public class PaymentSenderTest {

    @Test
    public void soloSaleDeLaColaLoQueElServidorHaResuelto() {
        for (int status : new int[] { 200, 202 }) assertEquals(Outcome.DONE, PaymentSender.outcomeOf(status));
        for (int status : new int[] { 400, 403, 404, 413, 422 }) assertEquals(Outcome.REJECTED, PaymentSender.outcomeOf(status));
        for (int status : new int[] { -1, 301, 308, 408, 429, 500, 503 }) assertEquals(Outcome.RETRY, PaymentSender.outcomeOf(status));
        assertEquals(Outcome.REVOKED, PaymentSender.outcomeOf(401));
    }

    @Test
    public void cadaVezEsperaMasHastaUnaHora() {
        long[] expected = { 1, 2, 4, 8, 16, 32, 60, 60 };
        for (int i = 0; i < expected.length; i++) assertEquals(expected[i], PaymentSender.retryMinutes(i + 1));
        assertEquals(60, PaymentSender.retryMinutes(1000));
    }

    @Test
    public void unAvisoQueSeVuelveAPublicarNoEsOtroPago() {
        assertTrue(RepeatedNotice.is(1_000_000, 1_000_000));
        assertTrue(RepeatedNotice.is(1_000_000, 1_030_000));
        assertFalse(RepeatedNotice.is(1_000_000, 1_130_000));
    }

    @Test
    public void laFechaEsLaDelRelojDelMovil() {
        // 2026-12-27T23:30:00Z, con los segundos siempre escritos.
        long night = 1_798_414_200_000L;
        assertEquals("2026-12-28T00:30:00+01:00", PaymentListener.timestamp(night + 321, ZoneId.of("Europe/Madrid")));
        assertEquals("2026-12-27T20:30:05-03:00", PaymentListener.timestamp(night + 5_000, ZoneId.of("America/Sao_Paulo")));
        assertEquals("2026-12-27T23:30:00Z", PaymentListener.timestamp(night, ZoneId.of("UTC")));
    }
}
