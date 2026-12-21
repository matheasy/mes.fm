package fm.mes.storage;

import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(DiskScanPlugin.class);
        super.onCreate(savedInstanceState);
        // Back: the page closes what is open or goes back a step (window.MESBack); only when it has nothing to do, leave the app
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("!!(window.MESBack && MESBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
            }
        });
    }
}
