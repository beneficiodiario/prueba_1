package com.beneficiodiario.controldiario;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class DeviceStoreTest {

    @Test
    public void elIdiomaDeSerieEsElMismoQueElDeLaWeb() {
        for (String lang : new String[] { "es", "ca", "gl", "eu" }) assertEquals("es", DeviceStore.defaultLang(lang));
        for (String lang : new String[] { "en", "fr", "de", "pt" }) assertEquals("en", DeviceStore.defaultLang(lang));
    }
}
