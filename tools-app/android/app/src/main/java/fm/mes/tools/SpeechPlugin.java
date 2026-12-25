package fm.mes.tools;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Android's web view has no speechSynthesis, so the app gives its pages the phone's own voices (copied in by app-bundles/phone.py for a
 * bundle with "phone": {"speak": true}; the page side is in tools/tool-extra-2.js).
 *  voices() lists them; speak({text, lang, voice, rate, pitch, volume}) resolves when it has been said (or was cancelled / failed);
 *  events "start" and "range" (the word being said); stop() cancels.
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
                @Override public void onRangeStart(String id, int start, int end, int frame) { notifyListeners("range", new JSObject().put("id", id).put("start", start).put("end", end)); }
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
    public void voices(PluginCall call) {
        JSArray l = new JSArray();
        if (ready) try {
            Voice d = tts.getDefaultVoice();
            for (Voice v : tts.getVoices()) {
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                l.put(new JSObject().put("name", v.getName()).put("lang", v.getLocale().toLanguageTag()).put("net", v.isNetworkConnectionRequired()).put("def", d != null && d.getName().equals(v.getName())));
            }
        } catch (Exception ignored) { }   // some engines answer with null
        call.resolve(new JSObject().put("voices", l));
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (!ready || tts == null) { call.resolve(new JSObject().put("result", "unavailable")); return; }
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-US");
        float rate = call.getFloat("rate", 1f), pitch = call.getFloat("pitch", 1f), volume = call.getFloat("volume", 1f);
        try { tts.setLanguage(Locale.forLanguageTag(lang)); } catch (Exception ignored) {}
        String want = call.getString("voice", "");
        if (!want.isEmpty()) try { for (Voice v : tts.getVoices()) if (v.getName().equals(want)) { tts.setVoice(v); break; } } catch (Exception ignored) { }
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
