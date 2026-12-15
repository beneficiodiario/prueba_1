package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class InviteLinkTest {

    private static final String SERVER = "https://app.beneficiodiario.com";
    private static final String INVITE = SERVER + "/unirse/Ab3_-xyz";

    @Test
    public void abreLaInvitacion() {
        assertEquals(INVITE, InviteLink.resolve(SERVER, INVITE));
        assertEquals(INVITE, InviteLink.resolve(SERVER, INVITE + "/"));
    }

    @Test
    public void descartaLoQueAnadenLosChats() {
        assertEquals(INVITE, InviteLink.resolve(SERVER, INVITE + "?fbclid=123&next=/app"));
        assertEquals(INVITE, InviteLink.resolve(SERVER, INVITE + "#x"));
    }

    @Test
    public void ignoraCualquierOtroEnlace() {
        String[] links = {
            null,
            "",
            SERVER,
            SERVER + "/app",
            SERVER + "/unirse/",
            SERVER + "/unirse/../app/ajustes",
            SERVER + "/unirse/abc/otra",
            SERVER + "/unirse/abc%2F..",
            SERVER + ".evil.com/unirse/abc",
            SERVER + "@evil.com/unirse/abc",
            "http://app.beneficiodiario.com/unirse/abc",
            "https://evil.com/unirse/abc",
            "javascript:alert(1)",
        };
        for (String link : links) assertNull(link, InviteLink.resolve(SERVER, link));
        assertNull(InviteLink.resolve(null, INVITE));
    }
}
