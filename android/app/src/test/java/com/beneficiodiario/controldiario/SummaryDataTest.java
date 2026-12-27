package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import com.beneficiodiario.controldiario.SummaryData.Figures;
import com.beneficiodiario.controldiario.SummaryData.State;
import org.junit.Test;

public class SummaryDataTest {

    private static final Figures FIGURES = Figures.of("Gastado en mayo", "120 €", "Saldo", "900 €", "Datos del 3 may");

    @Test
    public void sinCuentaNoEnsenaNada() {
        assertEquals(State.EMPTY, SummaryData.NONE.state());
        assertSame(SummaryData.NONE, SummaryData.of(null, true, FIGURES));
        assertSame(SummaryData.NONE, SummaryData.of("", true, FIGURES));
        assertSame(SummaryData.NONE, SummaryData.NONE.withAmounts(true));
    }

    @Test
    public void losImportesVienenOcultosYNiSiquieraSeGuardan() {
        SummaryData data = SummaryData.NONE.forAccount("ana").withFigures(FIGURES);
        assertEquals(State.HIDDEN, data.state());
        assertNull(data.figures);
    }

    @Test
    public void seVenSoloSiLaPersonaLoElige() {
        SummaryData data = SummaryData.NONE.forAccount("ana").withAmounts(true);
        assertEquals(State.EMPTY, data.state());
        data = data.withFigures(FIGURES);
        assertEquals(State.SHOWN, data.state());
        assertEquals("120 €", data.figures.spent);
    }

    @Test
    public void alOcultarlosSeBorranEnElMomento() {
        SummaryData data = SummaryData.of("ana", true, FIGURES).withAmounts(false);
        assertEquals(State.HIDDEN, data.state());
        assertNull(data.figures);
        assertNull(data.withAmounts(true).figures);
    }

    @Test
    public void otraCuentaNoHeredaNada() {
        SummaryData data = SummaryData.of("ana", true, FIGURES).forAccount("berta");
        assertEquals("berta", data.account);
        assertFalse(data.showAmounts);
        assertNull(data.figures);
        assertSame(SummaryData.NONE, SummaryData.of("ana", true, FIGURES).forAccount(null));
    }

    @Test
    public void laMismaCuentaConservaLoSuyo() {
        SummaryData data = SummaryData.of("ana", true, FIGURES).forAccount("ana");
        assertTrue(data.showAmounts);
        assertSame(FIGURES, data.figures);
    }

    @Test
    public void unResumenIncompletoNoVale() {
        assertNotNull(FIGURES);
        assertNull(Figures.of("Gastado", "120 €", "Saldo", "900 €", null));
        assertNull(Figures.of("Gastado", " ", "Saldo", "900 €", "Datos del 3 may"));
        assertEquals(State.EMPTY, SummaryData.of("ana", true, null).state());
    }
}
