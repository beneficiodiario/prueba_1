package com.beneficiodiario.controldiario;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.beneficiodiario.controldiario.payments.PhonePaymentsPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Al volver desde Recientes, Android repite el enlace o el aviso con el que se abrió la app: ya está usado.
        boolean fromHistory = (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (savedInstanceState != null || fromHistory) {
            getIntent().setData(null);
            getIntent().replaceExtras((Bundle) null);
        }
        registerPlugin(PhonePaymentsPlugin.class);
        registerPlugin(DevicePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Capacitor también pasa por aquí al arrancar, así que vale con la app cerrada o ya abierta. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bridge == null || intent == null) return;
        String invite = InviteLink.resolve(bridge.getServerUrl(), intent.getDataString());
        if (invite != null) bridge.getWebView().loadUrl(invite);
    }
}
