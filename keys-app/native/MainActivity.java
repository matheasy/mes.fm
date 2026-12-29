package fm.mes.keys;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

/** MES Keys (source: keys-app/native/, copied in by build-www.py). Like office-apps/native/MainActivity.java, plus: no screenshots, no recording, no preview in the list of recent apps. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(KeysPlugin.class);
        // debug builds can be started with "--ez noshield true" to take test pictures
        boolean off = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0 && getIntent() != null && getIntent().getBooleanExtra("noshield", false);
        if (!off) getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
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
