package fm.mes.weather;

import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** Android's Back: first closes what is open (a day, the town list, the menu: window.MESBack), then leaves the app. */
    @Override
    public void onCreate(Bundle savedInstanceState) {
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
