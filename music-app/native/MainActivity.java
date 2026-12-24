package fm.mes.music;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

/** The MES document apps' activity with the metronome's plugin added (source: music-app/native/, copied in by build-www.py; do not edit the copy). */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(BeatPlugin.class);
        super.onCreate(savedInstanceState);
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
