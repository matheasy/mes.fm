package fm.mes.music;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** JavaScript side: music-app/phone.js. The sound itself: BeatService + BeatCore. */
@CapacitorPlugin(name = "Beat", permissions = {@Permission(alias = "note", strings = {Manifest.permission.POST_NOTIFICATIONS})})
public class BeatPlugin extends Plugin {
    @Override
    public void load() {
        BeatService.onStop = why -> { JSObject o = new JSObject(); o.put("why", why); notifyListeners("stopped", o); };
    }

    private static float[][] decode(PluginCall call) throws JSONException {
        JSArray l = call.getArray("sounds");
        float[][] out = new float[l.length()][];
        for (int k = 0; k < out.length; k++) {
            byte[] b = Base64.decode(l.getString(k), Base64.DEFAULT);
            out[k] = new float[b.length / 2];
            for (int i = 0; i < out[k].length; i++) out[k][i] = (short) ((b[2 * i] & 255) | (b[2 * i + 1] << 8)) / 32768f;
        }
        return out;
    }

    @PluginMethod
    public void start(PluginCall call) {
        // Android 13+: without this the notification with the Stop button is not shown. The beat plays either way
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("note") == PermissionState.PROMPT) { requestPermissionForAlias("note", call, "begin"); return; }
        begin(call);
    }

    @PermissionCallback
    private void begin(PluginCall call) {
        try {
            BeatCore c = new BeatCore(BeatService.RATE);
            float[][] s = decode(call);
            for (int i = 0; i < s.length; i++) c.sound(i, s[i]);
            c.volume(call.getDouble("volume", 0.36));
            BeatService.core = c; BeatService.text = call.getString("text", ""); BeatService.mix = Boolean.TRUE.equals(call.getBoolean("mix", false));
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), BeatService.class));
            JSObject r = new JSObject(); r.put("rate", BeatService.RATE); call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage() == null ? e.toString() : e.getMessage()); }
    }

    @PluginMethod
    public void plan(PluginCall call) {
        try {
            JSONObject o = call.getObject("plan"); BeatCore.Plan p = new BeatCore.Plan();
            p.from = o.optDouble("from", 0); p.end = o.optDouble("end", 0);
            JSONArray segs = o.getJSONArray("segs");
            for (int i = 0; i < segs.length(); i++) {
                JSONObject s = segs.getJSONObject(i); BeatCore.Seg g = new BeatCore.Seg(); JSONArray ev = s.getJSONArray("ev");
                g.t = s.getDouble("t"); g.len = s.getDouble("len"); g.bars = s.getLong("bars"); g.bar0 = s.getLong("bar0"); g.play = s.getInt("play"); g.hush = s.getInt("hush");
                g.f = new double[ev.length()]; g.part = new int[ev.length()];
                for (int k = 0; k < g.f.length; k++) { g.f[k] = ev.getJSONArray(k).getDouble(0); g.part[k] = ev.getJSONArray(k).getInt(1); }
                p.segs.add(g);
            }
            BeatCore c = BeatService.core; if (c != null) c.add(p);
            call.resolve();
        } catch (JSONException e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void sounds(PluginCall call) {
        try { float[][] s = decode(call); BeatCore c = BeatService.core; if (c != null) for (int i = 0; i < s.length; i++) c.sound(i, s[i]); call.resolve(); }
        catch (JSONException e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void volume(PluginCall call) { BeatCore c = BeatService.core; if (c != null) c.volume(call.getDouble("volume", 0.36)); call.resolve(); }

    @PluginMethod
    public void mix(PluginCall call) { BeatService.mix = Boolean.TRUE.equals(call.getBoolean("on", false)); BeatService s = BeatService.live; if (s != null) s.mixed(BeatService.mix); call.resolve(); }

    @PluginMethod
    public void stop(PluginCall call) { BeatService.core = null; getContext().stopService(new Intent(getContext(), BeatService.class)); call.resolve(); }

    @PluginMethod
    public void state(PluginCall call) {
        double[] w = BeatService.where(); BeatCore c = BeatService.core; JSObject r = new JSObject();
        r.put("running", c != null);
        if (w != null) { r.put("pos", w[0]); r.put("ahead", w[1]); r.put("frames", c == null ? 0 : c.frames()); }
        call.resolve(r);
    }

    @PluginMethod
    public void awake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> { if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); call.resolve(); });
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }
}
