package fm.mes.keys;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * MES Keys only (source: keys-app/native/, copied in by build-www.py).
 *  bioInfo, bioSave({id, key}), bioGet({id}), bioHas({id}), bioRemove({id}): a random key, encrypted with a key of the Android Keystore that
 *    only works right after a strong fingerprint / face check and stops working when a new finger or face is added.
 *  clip({text, secs}): marked as sensitive (no preview), cleared after secs.   wipe(): deletes temporary copies of opened / saved / printed files.
 */
@CapacitorPlugin(name = "MESKeys")
public class KeysPlugin extends Plugin {
    private static final String STORE = "AndroidKeyStore", ALG = "AES/GCM/NoPadding";
    private final Handler main = new Handler(Looper.getMainLooper());
    private Runnable clearing;

    @Override
    public void load() {
        // left over from an earlier run; not what was opened with the app just now, which is already there on a cold start
        for (String d : new String[]{"in", "out"}) { File[] l = new File(getContext().getCacheDir(), d).listFiles(); if (l != null) for (File f : l) if (System.currentTimeMillis() - f.lastModified() > 60000) rm(f); }
    }

    private SharedPreferences prefs() { return getContext().getSharedPreferences("unlock", Context.MODE_PRIVATE); }
    private static String alias(String id) { return "mes-keys-" + id; }

    @PluginMethod
    public void bioInfo(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", BiometricManager.from(getContext()).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS);
        r.put("name", "fingerprint or face");
        call.resolve(r);
    }

    private SecretKey make(String id) throws Exception {
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(alias(id), KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256)
                .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true);
        g.init(b.build());
        return g.generateKey();
    }

    private interface Done { void go(Cipher c) throws Exception; }

    private void ask(PluginCall call, Cipher c, String title, Done done) {
        getActivity().runOnUiThread(() -> new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult res) {
                try { done.go(res.getCryptoObject().getCipher()); } catch (Exception e) { call.reject("The key could not be read: " + e.getMessage()); }
            }
            @Override public void onAuthenticationError(int code, @NonNull CharSequence msg) {
                if (code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_CANCELED) { JSObject r = new JSObject(); r.put("cancel", true); call.resolve(r); }
                else call.reject(msg.toString());
            }
        }).authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(title).setNegativeButtonText("Use the password").setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG).build(), new BiometricPrompt.CryptoObject(c)));
    }

    @PluginMethod
    public void bioSave(PluginCall call) {
        try {
            String id = call.getString("id", "");
            byte[] key = Base64.decode(call.getString("key", ""), Base64.NO_WRAP);
            if (key.length != 32) { call.reject("bad key"); return; }
            Cipher c = Cipher.getInstance(ALG);
            c.init(Cipher.ENCRYPT_MODE, make(id));
            ask(call, c, "Turn on quick unlock", x -> {
                byte[] ct = x.doFinal(key);
                prefs().edit().putString(id, Base64.encodeToString(x.getIV(), Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP)).apply();
                call.resolve(new JSObject());
            });
        } catch (Exception e) { call.reject("This phone can't store the key safely: " + e.getMessage()); }
    }

    @PluginMethod
    public void bioGet(PluginCall call) {
        String id = call.getString("id", ""), s = prefs().getString(id, null);
        try {
            KeyStore ks = KeyStore.getInstance(STORE);
            ks.load(null);
            SecretKey k = (SecretKey) ks.getKey(alias(id), null);
            if (s == null || k == null) { gone(call, id); return; }
            String[] p = s.split("\\.");
            Cipher c = Cipher.getInstance(ALG);
            c.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
            ask(call, c, "Open your vault", x -> { JSObject r = new JSObject(); r.put("key", Base64.encodeToString(x.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), Base64.NO_WRAP)); call.resolve(r); });
        } catch (KeyPermanentlyInvalidatedException e) { gone(call, id);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    private void gone(PluginCall call, String id) { forget(id); JSObject r = new JSObject(); r.put("gone", true); call.resolve(r); }
    private void forget(String id) { prefs().edit().remove(id).apply(); try { KeyStore ks = KeyStore.getInstance(STORE); ks.load(null); ks.deleteEntry(alias(id)); } catch (Exception ignored) { } }

    @PluginMethod
    public void bioHas(PluginCall call) { JSObject r = new JSObject(); r.put("has", prefs().contains(call.getString("id", ""))); call.resolve(r); }

    @PluginMethod
    public void bioRemove(PluginCall call) { forget(call.getString("id", "")); call.resolve(); }

    @PluginMethod
    public void clip(PluginCall call) {
        String t = call.getString("text", "");
        int secs = call.getInt("secs", 0);
        main.post(() -> {
            if (clearing != null) { main.removeCallbacks(clearing); clearing = null; }
            if (t.isEmpty()) clearClip();
            else {
                ClipData d = ClipData.newPlainText("", t);
                if (Build.VERSION.SDK_INT >= 24) { PersistableBundle b = new PersistableBundle(); b.putBoolean(Build.VERSION.SDK_INT >= 33 ? ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE", true); d.getDescription().setExtras(b); }
                cm().setPrimaryClip(d);
                if (secs > 0) { clearing = this::clearClip; main.postDelayed(clearing, secs * 1000L); }
            }
            call.resolve();
        });
    }

    private ClipboardManager cm() { return (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE); }
    private void clearClip() { try { if (Build.VERSION.SDK_INT >= 28) cm().clearPrimaryClip(); else cm().setPrimaryClip(ClipData.newPlainText("", "")); } catch (Exception ignored) { } }

    private void clean(String d) { rm(new File(getContext().getCacheDir(), d)); }
    private static void rm(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) rm(x); f.delete(); }

    @PluginMethod
    public void wipe(PluginCall call) { clean("in"); clean("out"); call.resolve(); }
}
