package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LockStateTest {

    private static final long MINUTE = 60_000;

    private static LockState unlockedState() {
        LockState state = new LockState();
        state.unlock();
        return state;
    }

    @Test
    public void arrancaBloqueada() {
        assertTrue(new LockState().isLocked());
    }

    @Test
    public void alMomentoSePideCadaVezQueSeVuelve() {
        LockState state = unlockedState();
        state.leave(1_000);
        state.comeBack(1_000, 0);
        assertTrue(state.isLocked());
    }

    @Test
    public void conUnMinutoSoloSePideSiSePasaElMinuto() {
        LockState state = unlockedState();
        state.leave(1_000);
        state.comeBack(1_000 + MINUTE - 1, MINUTE);
        assertFalse(state.isLocked());

        state.leave(200_000);
        state.comeBack(200_000 + MINUTE, MINUTE);
        assertTrue(state.isLocked());
    }

    @Test
    public void cadaSalidaEmpiezaAContarDeNuevo() {
        LockState state = unlockedState();
        for (long now = 0; now < 10 * MINUTE; now += MINUTE) {
            state.leave(now);
            state.comeBack(now + MINUTE / 2, MINUTE);
        }
        assertFalse(state.isLocked());
    }

    @Test
    public void cuentaDesdeLaPrimeraVezQueSeSale() {
        LockState state = unlockedState();
        state.leave(0);
        state.leave(MINUTE - 1);
        state.comeBack(MINUTE, MINUTE);
        assertTrue(state.isLocked());
    }

    @Test
    public void volverSinDesbloquearNoLaAbre() {
        LockState state = new LockState();
        state.leave(0);
        state.comeBack(1, 5 * MINUTE);
        assertTrue(state.isLocked());
    }

    @Test
    public void volverSinHaberSalidoNoLaBloquea() {
        LockState state = unlockedState();
        state.comeBack(10 * MINUTE, 0);
        assertFalse(state.isLocked());
    }

    @Test
    public void cerrarLaAppLaBloqueaAunqueHayaMargen() {
        LockState state = unlockedState();
        state.leave(0);
        state.lock();
        state.comeBack(1, 5 * MINUTE);
        assertTrue(state.isLocked());
    }

    @Test
    public void soloAdmiteLosTiemposDeAjustes() {
        assertTrue(LockState.isValidDelay(0));
        assertTrue(LockState.isValidDelay(60));
        assertTrue(LockState.isValidDelay(300));
        assertFalse(LockState.isValidDelay(-1));
        assertFalse(LockState.isValidDelay(86_400));
    }
}
