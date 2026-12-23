package fm.mes.avatar;

import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** Android's Back: first closes what is open in the game (window.MESBack), then leaves the app. */
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AvatarNativePlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { moveTaskToBack(true); return; }
                getBridge().getWebView().evaluateJavascript("!!(window.MESBack && window.MESBack())", (r) -> {
                    if (!"true".equals(r)) moveTaskToBack(true);
                });
            }
        });
    }
}
