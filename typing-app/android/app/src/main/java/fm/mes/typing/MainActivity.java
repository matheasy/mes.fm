package fm.mes.typing;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Shared by the MES bundle apps (source: app-bundles/native/, copied in by app-bundles/phone.py; do not edit the copy).
 * The pages fill the web view edge to edge (position: fixed; 0), so the web view stays inside the bars and the camera cutout;
 * the strip under the clock has the app's bar colour, the one under the buttons the page's colour.
 */
public class MainActivity extends BridgeActivity {
    private boolean immersive = false, dark = false, tabs = false;
    private int top = 0, foot = 0;
    private View box;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(MesShellPlugin.class);
        registerPlugin(MesSpeechPlugin.class);
        super.onCreate(savedInstanceState);
        AppSavePlugin.addFromIntent(this, getIntent());   // only apps with a share or open filter in their manifest get any
        box = (View) getBridge().getWebView().getParent();
        box.setBackground(new Strips());
        ViewCompat.setOnApplyWindowInsetsListener(box, (v, in) -> {
            Insets b = in.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()), k = in.getInsets(WindowInsetsCompat.Type.ime());
            top = b.top; foot = b.bottom;
            v.setPadding(b.left, b.top, b.right, Math.max(b.bottom, k.bottom));
            v.invalidate();
            return WindowInsetsCompat.CONSUMED;
        });
        bars();
        box.postDelayed(this::bars, 700);   // Capacitor sets the colours of the clock once more after the start and when night mode changes
        // Back leaves the filled picture, closes the menu, then goes to the list; on the list the app goes to the background
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() == null ? null : getBridge().getWebView();
                if (w == null) { moveTaskToBack(true); return; }
                w.evaluateJavascript("!!(window.MESAppBack && window.MESAppBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
            }
        });
    }

    @Override
    protected void onNewIntent(android.content.Intent it) {
        super.onNewIntent(it);
        AppSavePlugin.addFromIntent(this, it);
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        if (box != null) box.postDelayed(this::bars, 300);
    }

    void immersive(boolean on) { immersive = on; bars(); }

    void look(boolean d, boolean t) { dark = d; tabs = t; bars(); }

    private void bars() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (immersive) c.hide(WindowInsetsCompat.Type.systemBars()); else c.show(WindowInsetsCompat.Type.systemBars());
        c.setAppearanceLightStatusBars(false);
        c.setAppearanceLightNavigationBars(!dark && !immersive && !tabs);
        if (box != null) box.invalidate();
    }

    private class Strips extends Drawable {
        private final Paint p = new Paint();
        @Override public void draw(Canvas c) {
            c.drawColor(immersive ? 0xFF05070D : dark ? 0xFF16191D : 0xFFFFFFFF);
            if (!immersive) { p.setColor(dark ? 0xFF0B3A56 : 0xFF075985); c.drawRect(0, 0, getBounds().right, top, p); if (tabs) c.drawRect(0, getBounds().bottom - foot, getBounds().right, getBounds().bottom, p); }
        }
        @Override public void setAlpha(int a) { }
        @Override public void setColorFilter(ColorFilter f) { }
        @Override public int getOpacity() { return PixelFormat.OPAQUE; }
    }
}
