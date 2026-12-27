package com.beneficiodiario.controldiario.payments;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Lo que la web puede pedir a la app sobre los pagos con el móvil (src/features/captures/phone-client.ts).
 * El código de acceso entra y no vuelve a salir hacia la web.
 */
@CapacitorPlugin(name = "PhonePayments")
public class PhonePaymentsPlugin extends Plugin {

    /** Al abrir la app se mandan los pagos que se quedaron sin conexión. */
    @Override
    public void load() {
        PaymentSender.flush(getContext());
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            JSONObject state = PaymentStore.read(getContext());
            JSObject result = new JSObject();
            result.put("deviceId", state == null ? JSONObject.NULL : state.getString("deviceId"));
            result.put("account", state == null ? JSONObject.NULL : state.getString("account"));
            result.put("access", PaymentCapture.hasAccess(getContext()));
            result.put("queued", state == null ? 0 : state.getJSONArray("queue").length());
            result.put("unread", state == null ? 0 : state.getInt("unread"));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("No se ha podido leer el estado");
        }
    }

    @PluginMethod
    public void enable(PluginCall call) {
        String token = call.getString("token", "");
        String deviceId = call.getString("deviceId", "");
        String account = call.getString("account", "");
        // La dirección sale de la configuración de la app, no de la página: el código solo viaja a su servidor.
        String server = getBridge().getServerUrl();
        if (server == null || deviceId.isEmpty() || !token.matches("[A-Za-z0-9_-]{43}")) {
            call.reject("Datos no válidos");
            return;
        }
        try {
            PaymentCapture.enable(getContext(), server + PaymentSender.PATH, token, deviceId, account);
            call.resolve();
        } catch (Exception error) {
            PaymentCapture.disable(getContext());
            call.reject("No se ha podido guardar el código");
        }
    }

    @PluginMethod
    public void disable(PluginCall call) {
        PaymentCapture.disable(getContext());
        call.resolve();
    }

    /** Android no deja pedir este permiso con un diálogo: hay que ir a sus ajustes. Desde Android 11, directamente al de Velora. */
    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Intent detail = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            detail.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, PaymentCapture.service(context).flattenToString());
            if (open(detail)) {
                call.resolve();
                return;
            }
        }
        if (open(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))) call.resolve();
        else call.reject("No se han podido abrir los ajustes");
    }

    private boolean open(Intent intent) {
        try {
            getActivity().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException missing) {
            return false;
        }
    }
}
