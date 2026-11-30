package fm.mes.kids;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * MES Kids (Android): the WebView has no speechSynthesis, so native.js routes the page's speech here.
 *  speak({text, lang, rate, pitch, volume}) resolves when the sentence has been said (or was cancelled / failed);
 *  stop() cancels; available() says whether the phone's text-to-speech engine is ready.
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ready = false;
    private int seq = 0;
    private final Map<String, PluginCall> waiting = new HashMap<>();

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            ready = status == TextToSpeech.SUCCESS;
            if (!ready) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { notifyListeners("start", new JSObject().put("id", id)); }
                @Override public void onDone(String id) { finish(id, "done"); }
                @Override public void onError(String id) { finish(id, "error"); }
                @Override public void onStop(String id, boolean interrupted) { finish(id, "stopped"); }
            });
        });
    }

    private void finish(String id, String how) {
        PluginCall c;
        synchronized (waiting) { c = waiting.remove(id); }
        if (c != null) c.resolve(new JSObject().put("result", how).put("id", id));
    }

    @PluginMethod
    public void available(PluginCall call) { call.resolve(new JSObject().put("ready", ready)); }

    @PluginMethod
    public void speak(PluginCall call) {
        if (!ready || tts == null) { call.resolve(new JSObject().put("result", "unavailable")); return; }
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-US");
        float rate = call.getFloat("rate", 1f), pitch = call.getFloat("pitch", 1f), volume = call.getFloat("volume", 1f);
        try { tts.setLanguage(Locale.forLanguageTag(lang)); } catch (Exception ignored) {}
        tts.setSpeechRate(Math.max(0.1f, Math.min(4f, rate)));
        tts.setPitch(Math.max(0.1f, Math.min(4f, pitch)));
        String id = "u" + (++seq);
        android.os.Bundle p = new android.os.Bundle();
        p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));
        synchronized (waiting) { waiting.put(id, call); }
        call.setKeepAlive(false);
        int r = tts.speak(text, TextToSpeech.QUEUE_ADD, p, id);
        if (r != TextToSpeech.SUCCESS) finish(id, "error");
        else notifyListeners("queued", new JSObject().put("id", id));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) tts.stop();
        Map<String, PluginCall> all;
        synchronized (waiting) { all = new HashMap<>(waiting); waiting.clear(); }
        for (Map.Entry<String, PluginCall> e : all.entrySet()) e.getValue().resolve(new JSObject().put("result", "stopped").put("id", e.getKey()));
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() { if (tts != null) { tts.stop(); tts.shutdown(); } }
}
