package fm.mes.calendar;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

/** Source: calendar-app/native/, copied in by build-www.py; do not edit the copy. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(ReminderPlugin.class);
        super.onCreate(savedInstanceState);
        // Back closes the menu or window that is open in the page; with nothing open the app goes to the background
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() == null ? null : getBridge().getWebView();
                if (w == null) { moveTaskToBack(true); return; }
                w.evaluateJavascript("!!(window.MESAppBack && window.MESAppBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
            }
        });
        if (savedInstanceState == null) take(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        take(intent);
    }

    /** a pressed notification, a mes.fm/r/ link, or a text shared from another app */
    private void take(Intent it) {
        if (it == null) return;
        if (it.getStringExtra("item") != null) { ReminderPlugin.open("item", it.getStringExtra("item")); it.removeExtra("item"); return; }
        Uri u = Intent.ACTION_VIEW.equals(it.getAction()) ? it.getData() : null;
        if (u != null && "https".equals(u.getScheme())) { ReminderPlugin.open("link", u.toString()); it.setAction(null); it.setData(null); return; }
        AppSavePlugin.addFromIntent(this, it);
    }
}
