package fm.mes.typing;

import android.Manifest;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Locale;

/**
 * MES Typing Test: Android's web view can neither speak nor listen, so the phone's own services do it (tool-extra-1-speech.js is the page's side).
 *  voices(), speak({id, text, voice, lang, rate, pitch, volume}) -> "saying" {id}, "said" {id, error}; silence()
 *  listen({lang}) -> "heard" {text, final}, "level" {v}, "ended" {error}; hush({finish}). Error names are those of the web's SpeechRecognition.
 */
@CapacitorPlugin(name = "MesSpeech", permissions = @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }))
public class MesSpeechPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean ready = false;
    private SpeechRecognizer ears;
    private volatile int run = 0;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            ready = status == TextToSpeech.SUCCESS;
            if (!ready) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { notifyListeners("saying", new JSObject().put("id", id)); }
                @Override public void onDone(String id) { said(id, ""); }
                @Override public void onError(String id) { said(id, "synthesis-failed"); }
                @Override public void onStop(String id, boolean cut) { said(id, "canceled"); }
            });
        });
    }

    private void said(String id, String error) { notifyListeners("said", new JSObject().put("id", id).put("error", error)); }

    @PluginMethod
    public void voices(PluginCall call) {
        JSArray out = new JSArray();
        try {
            Voice def = ready ? tts.getDefaultVoice() : null;
            if (ready && tts.getVoices() != null) for (Voice v : tts.getVoices()) {
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                out.put(new JSObject().put("id", v.getName()).put("name", v.getLocale().getDisplayName() + " · " + v.getName().replaceAll("^[a-z]{2,3}-[a-zA-Z]{2,3}-", "").replaceAll("-(local|network|language)$", ""))
                    .put("lang", v.getLocale().toLanguageTag()).put("online", v.isNetworkConnectionRequired()).put("def", def != null && def.getName().equals(v.getName())));
            }
        } catch (Exception ignored) { }
        call.resolve(new JSObject().put("voices", out));
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (!ready) { call.reject("no speech"); return; }
        String id = call.getString("id", "u"), want = call.getString("voice", "");
        boolean set = false;
        try { if (!want.isEmpty()) for (Voice v : tts.getVoices()) if (v.getName().equals(want)) { set = tts.setVoice(v) == TextToSpeech.SUCCESS; break; } } catch (Exception ignored) { }
        if (!set) { int r = tts.setLanguage(Locale.forLanguageTag(call.getString("lang", "en-US"))); if (r < 0) { call.reject("language"); return; } }
        tts.setSpeechRate(Math.max(0.1f, Math.min(4f, call.getFloat("rate", 1f))));
        tts.setPitch(Math.max(0.1f, Math.min(4f, call.getFloat("pitch", 1f))));
        Bundle p = new Bundle();
        p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, call.getFloat("volume", 1f))));
        if (tts.speak(call.getString("text", ""), TextToSpeech.QUEUE_ADD, p, id) == TextToSpeech.SUCCESS) call.resolve(); else call.reject("no speech");
    }

    @PluginMethod
    public void silence(PluginCall call) { if (tts != null) tts.stop(); call.resolve(); }

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) requestPermissionForAlias("mic", call, "micAnswer"); else main.post(() -> begin(call));
    }

    @PermissionCallback
    private void micAnswer(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) main.post(() -> begin(call)); else call.reject("not allowed", "not-allowed");
    }

    /* Android 13 and later: the app keeps the microphone itself and hands the sound to the speech service. The service stops after every pause and needs a moment to
       start again; from the kept sound the next session goes on where the last one stopped listening, so no words are lost. Nothing is written to a file, and the
       sound is dropped when the test ends. If a service does not take sound from an app (fails at once), it opens the microphone itself as on older phones. */
    private static final int RATE = 16000;
    private static boolean ownMic = Build.VERSION.SDK_INT >= 33;
    private volatile AudioRecord mic;
    private byte[] sound = new byte[RATE * 2 * 20];
    private int have = 0, from = 0, quick = 0;
    private long began = 0;
    private String lang = "en-US";
    private ParcelFileDescriptor pipe;

    private boolean micOn() {
        if (mic != null) return true;
        try {
            int n = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE / 2);
            final AudioRecord m = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, n * 2);
            if (m.getState() != AudioRecord.STATE_INITIALIZED) { m.release(); return false; }
            m.startRecording(); mic = m; have = from = 0;
            new Thread(() -> {
                byte[] b = new byte[RATE / 5];   // 0.1 s
                while (mic == m) {
                    int k = m.read(b, 0, b.length); if (k <= 0) break;
                    double sum = 0; for (int i = 0; i + 1 < k; i += 2) { int v = (short) ((b[i] & 255) | (b[i + 1] << 8)); sum += v * v; }
                    synchronized (this) {
                        if (have + k > sound.length) {   // drop what was used, make room for the rest
                            if (from > sound.length / 2) { System.arraycopy(sound, from, sound, 0, have - from); have -= from; gone += from; from = 0; } else sound = Arrays.copyOf(sound, sound.length * 2);
                        }
                        System.arraycopy(b, 0, sound, have, k); have += k; notifyAll();
                    }
                    notifyListeners("level", new JSObject().put("v", Math.min(1, Math.sqrt(sum / (k / 2.0)) / 9000)));
                }
                try { m.stop(); } catch (Exception ignored) { }
                m.release();
            }, "mes-mic").start();
            return true;
        } catch (Exception e) { return false; }   // SecurityException: the permission went away
    }
    private long gone = 0;   // bytes dropped from the front of the kept sound

    /** A pipe that gives the kept sound from "from" on, then what comes in, as fast as the service reads. */
    private ParcelFileDescriptor feed(final int me) throws java.io.IOException {
        ParcelFileDescriptor[] p = ParcelFileDescriptor.createPipe();
        final long start; synchronized (this) { start = gone + from; }
        new Thread(() -> {
            long at = start; byte[] b = new byte[RATE / 5];
            try (ParcelFileDescriptor.AutoCloseOutputStream o = new ParcelFileDescriptor.AutoCloseOutputStream(p[1])) {
                while (me == run) {
                    int k;
                    synchronized (this) {
                        while (me == run && mic != null && at >= gone + have) wait(300);
                        if (me != run || at >= gone + have) break;   // the end: the service gives its last result
                        if (at < gone) at = gone;
                        k = (int) Math.min(b.length, gone + have - at); System.arraycopy(sound, (int) (at - gone), b, 0, k);
                    }
                    o.write(b, 0, k); at += k;
                }
            } catch (Exception ignored) { }
        }, "mes-feed").start();
        return p[0];
    }

    private void begin(PluginCall call) {
        close();
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("no speech recognition", "service-not-allowed"); return; }
        lang = call.getString("lang", "en-US"); quick = 0;
        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (session()) call.resolve(); else { close(); call.reject("no speech recognition", "service-not-allowed"); }
    }

    private boolean session() {
        final int me = ++run; final boolean own = ownMic && micOn();
        drop();
        began = System.currentTimeMillis();
        ears = SpeechRecognizer.createSpeechRecognizer(getContext());
        ears.setRecognitionListener(new RecognitionListener() {
            private long mark = -1;
            private boolean any = false;
            private void text(Bundle b, boolean last) {
                ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (me != run || l == null || l.isEmpty() || l.get(0).trim().isEmpty()) return;
                any = true; quick = 0;
                notifyListeners("heard", new JSObject().put("text", l.get(0)).put("final", last));
            }
            /* a session is over: with the app's own microphone the next one goes on by itself */
            private void over(String error) {
                if (me != run) return;
                boolean fast = !any && System.currentTimeMillis() - began < 1200;
                if (own && mic != null && !ending && (error.isEmpty() || error.equals("no-speech"))) {
                    if (fast && ++quick > 2) { ownMic = false; micOff(); }
                    synchronized (MesSpeechPlugin.this) { from = (int) Math.max(0, Math.min(have, (mark < 0 ? (fast ? gone + from : gone + have) : mark) - gone)); }
                    notifyListeners("pause", new JSObject());
                    main.postDelayed(() -> { if (me == run && !session()) stop("service-not-allowed"); }, fast ? 250 : 0);
                    return;
                }
                stop(error);
            }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { mark = -1; }
            @Override public void onRmsChanged(float db) { if (me == run && !own) notifyListeners("level", new JSObject().put("v", Math.max(0, Math.min(1, (db + 2) / 12)))); }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { synchronized (MesSpeechPlugin.this) { mark = Math.max(gone, gone + have - RATE); } }   // the pause was noticed after it began: half a second back
            @Override public void onPartialResults(Bundle b) { text(b, false); }
            @Override public void onResults(Bundle b) { text(b, true); over(""); }
            @Override public void onSegmentResults(Bundle b) { text(b, true); }
            @Override public void onEndOfSegmentedSession() { over(""); }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onError(int e) { over(name(e)); }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName())
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4000);
        try {
            if (own) {
                pipe = feed(me);
                i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe).putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1).putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE).putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
            }
            ears.startListening(i); return true;
        } catch (Exception x) { return false; }
    }
    private boolean ending = false;

    private String name(int e) {
        switch (e) {
            case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: return "network";
            case SpeechRecognizer.ERROR_AUDIO: return "audio-capture";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "not-allowed";
            case 12: case 13: return "language-not-supported";   // ERROR_LANGUAGE_NOT_SUPPORTED, ERROR_LANGUAGE_UNAVAILABLE (Android 12)
            default: return "no-speech";                          // silence, busy, the service went away: the page starts another session
        }
    }

    @PluginMethod
    public void hush(PluginCall call) {
        boolean finish = Boolean.TRUE.equals(call.getBoolean("finish", false));
        main.post(() -> { if (ears != null) { if (finish) { ending = true; if (mic != null) micOff(); else ears.stopListening(); } else close(); } call.resolve(); });
    }

    private void stop(String error) { close(); notifyListeners("ended", new JSObject().put("error", error)); }

    private synchronized void micOff() { mic = null; notifyAll(); }   // the threads see it and end

    private void drop() {
        if (ears != null) { try { ears.cancel(); ears.destroy(); } catch (Exception ignored) { } ears = null; }
        if (pipe != null) { try { pipe.close(); } catch (Exception ignored) { } pipe = null; }
    }

    private void close() {
        run++; ending = false; micOff(); drop();
        synchronized (this) { have = from = 0; gone = 0; sound = new byte[RATE * 2 * 20]; }
        if (getActivity() != null) getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void handleOnPause() { super.handleOnPause(); if (tts != null) tts.stop(); if (ears != null) stop("aborted"); }

    @Override
    protected void handleOnDestroy() { close(); if (tts != null) { tts.stop(); tts.shutdown(); } }
}
