package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class WidgetLayoutTest {

    @Test
    public void losAccesosSeAdaptanAlHueco() {
        assertEquals(R.layout.widget_quick_compact, WidgetLayout.QUICK.layoutFor(160, 50));
        assertEquals(R.layout.widget_quick_compact, WidgetLayout.QUICK.layoutFor(276, 60));
        assertEquals(R.layout.widget_quick, WidgetLayout.QUICK.layoutFor(276, 102));
        assertEquals(R.layout.widget_quick_tall, WidgetLayout.QUICK.layoutFor(203, 220));
        assertEquals(R.layout.widget_quick_tall, WidgetLayout.QUICK.layoutFor(160, 220));
        assertEquals(R.layout.widget_quick_compact, WidgetLayout.QUICK.layoutFor(110, 220));
    }

    @Test
    public void elResumenEnsenaLasDosCifrasSiCaben() {
        assertEquals(R.layout.widget_summary_compact, WidgetLayout.SUMMARY.layoutFor(130, 102));
        assertEquals(R.layout.widget_summary_wide, WidgetLayout.SUMMARY.layoutFor(276, 102));
        assertEquals(R.layout.widget_summary, WidgetLayout.SUMMARY.layoutFor(130, 220));
        assertEquals(R.layout.widget_summary, WidgetLayout.SUMMARY.layoutFor(276, 220));
    }

    @Test
    public void sinMedidasUsaElTamanoInicial() {
        assertEquals(R.layout.widget_quick, WidgetLayout.QUICK.layoutFor(0, 0));
        assertEquals(R.layout.widget_summary, WidgetLayout.SUMMARY.layoutFor(0, 220));
    }
}
