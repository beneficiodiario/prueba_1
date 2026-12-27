package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class QuickActionTest {

    private static final String SERVER = "https://app.example.com";

    @Test
    public void cadaBotonAbreSuPantalla() {
        assertEquals(SERVER + "/app/movimientos?nuevo=gasto", QuickAction.resolve(SERVER, "expense"));
        assertEquals(SERVER + "/app/movimientos?nuevo=ingreso", QuickAction.resolve(SERVER, "income"));
        assertEquals(SERVER + "/app/escanear", QuickAction.resolve(SERVER, "scan"));
    }

    @Test
    public void noDuplicaLaBarraDelServidor() {
        assertEquals(SERVER + "/app/escanear", QuickAction.resolve(SERVER + "/", "scan"));
    }

    @Test
    public void noAbreNadaQueNoSeaUnBoton() {
        assertNull(QuickAction.resolve(SERVER, null));
        assertNull(QuickAction.resolve(SERVER, ""));
        assertNull(QuickAction.resolve(SERVER, "SCAN"));
        assertNull(QuickAction.resolve(SERVER, "https://malo.example/"));
        assertNull(QuickAction.resolve(SERVER, "/app/ajustes"));
    }

    @Test
    public void sinServidorNoAbreNada() {
        assertNull(QuickAction.resolve(null, "scan"));
    }
}
