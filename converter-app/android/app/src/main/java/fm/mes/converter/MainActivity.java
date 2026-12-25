package fm.mes.converter;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        super.onCreate(savedInstanceState);
        // hardware back, sound and pictures all belong to the page; a tap on Play there may start sound
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        // Back closes the menu or window that is open in the page; with nothing open the app goes to the background (nothing is lost)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() == null ? null : getBridge().getWebView();
                if (w == null) { moveTaskToBack(true); return; }
                w.evaluateJavascript("!!(window.MESAppBack && window.MESAppBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
            }
        });
        AppSavePlugin.addFromIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        AppSavePlugin.addFromIntent(this, intent);
    }
}
