package com.beneficiodiario.controldiario.payments;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Lo que guarda el móvil: el código de acceso y los pagos que aún no se han podido enviar (importe, comercio y
 * fecha; nunca el texto del aviso). Todo cifrado con una clave que vive en el almacén de claves de Android y no
 * puede salir de él: copiado a otro móvil no se puede abrir.
 */
final class PaymentStore {

    private static final String FILE = "pagos";
    private static final String STATE = "estado";
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "velora_pagos";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int TAG_BITS = 128;

    /** Con más pagos sin enviar se pierden los más antiguos. */
    private static final int MAX_QUEUE = 200;
    private static final int MAX_SEEN = 50;

    private PaymentStore() {}

    /** Null si la captura está apagada, o si la clave ya no es la que cifró lo guardado: entonces hay que activarla otra vez. */
    static synchronized JSONObject read(Context context) throws GeneralSecurityException {
        String saved = preferences(context).getString(STATE, null);
        if (saved == null) return null;
        try {
            return new JSONObject(decrypt(saved));
        } catch (AEADBadTagException | JSONException | IllegalArgumentException unreadable) {
            clear(context);
            return null;
        }
    }

    static synchronized void enable(Context context, String endpoint, String token, String deviceId, String account)
        throws GeneralSecurityException, JSONException {
        write(
            context,
            new JSONObject()
                .put("endpoint", endpoint)
                .put("token", token)
                .put("deviceId", deviceId)
                .put("account", account)
                .put("enabledAt", System.currentTimeMillis())
                .put("unread", 0)
                .put("seen", new JSONArray())
                .put("queue", new JSONArray())
        );
    }

    static synchronized void clear(Context context) {
        preferences(context).edit().clear().apply();
    }

    /**
     * Apunta un aviso ya leído. {@code payment} es lo que se enviará, o null si no se ha entendido. Devuelve false si
     * no hay nada que hacer: la captura está apagada, el aviso es de antes de activarla o ya se había tratado.
     */
    static synchronized boolean add(Context context, String fingerprint, long postedAt, JSONObject payment) throws GeneralSecurityException, JSONException {
        JSONObject state = read(context);
        if (state == null || postedAt < state.getLong("enabledAt")) return false;
        JSONArray seen = state.getJSONArray("seen");
        for (int i = 0; i < seen.length(); i++) {
            JSONObject one = seen.getJSONObject(i);
            if (one.getString("id").equals(fingerprint) && RepeatedNotice.is(one.getLong("at"), postedAt)) return false;
        }
        seen.put(new JSONObject().put("id", fingerprint).put("at", postedAt));
        trim(seen, MAX_SEEN);
        if (payment == null) state.put("unread", state.getInt("unread") + 1);
        else {
            JSONArray queue = state.getJSONArray("queue").put(payment);
            trim(queue, MAX_QUEUE);
        }
        write(context, state);
        return true;
    }

    /**
     * Quita de la cola un pago ya resuelto; si el servidor no lo ha admitido, cuenta como aviso no leído. Entretanto
     * pueden haber entrado otros, o haberse apagado la captura.
     */
    static synchronized void resolve(Context context, String id, boolean received) throws GeneralSecurityException, JSONException {
        JSONObject state = read(context);
        if (state == null) return;
        JSONArray queue = state.getJSONArray("queue");
        for (int i = queue.length() - 1; i >= 0; i--) if (queue.getJSONObject(i).getString("id").equals(id)) queue.remove(i);
        if (!received) state.put("unread", state.getInt("unread") + 1);
        write(context, state);
    }

    private static void trim(JSONArray list, int max) {
        while (list.length() > max) list.remove(0);
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    private static void write(Context context, JSONObject state) throws GeneralSecurityException {
        preferences(context).edit().putString(STATE, encrypt(state.toString())).apply();
    }

    private static String encrypt(String text) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] data = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(data, Base64.NO_WRAP);
    }

    private static String decrypt(String saved) throws GeneralSecurityException {
        String[] parts = saved.split(":", 2);
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private static SecretKey key() throws GeneralSecurityException {
        KeyStore keys = KeyStore.getInstance(KEYSTORE);
        try {
            keys.load(null);
        } catch (IOException error) {
            throw new GeneralSecurityException(error);
        }
        SecretKey saved = (SecretKey) keys.getKey(KEY_ALIAS, null);
        if (saved != null) return saved;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }
}
