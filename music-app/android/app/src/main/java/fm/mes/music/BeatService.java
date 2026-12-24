package fm.mes.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Process;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** Foreground service (type mediaPlayback) that owns the metronome's sound, so the beat stays exact with the screen off or another app in front. */
public class BeatService extends Service {
    static final String CH = "beat", STOP = "fm.mes.music.STOP";
    static final int RATE = 48000, STEP = 480;      // 10 ms at a time
    static volatile BeatCore core;                  // set by the plugin before the service starts
    static volatile BeatService live;
    static volatile String text = "";
    static volatile boolean mix;
    interface Stopped { void now(String why); }
    static volatile Stopped onStop;

    private AudioTrack track;
    private Thread thread;
    private volatile boolean go;
    private volatile long written;
    private PowerManager.WakeLock lock;
    private AudioFocusRequest focus;
    private final AudioTimestamp ts = new AudioTimestamp();
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { end("headphones"); }
    };

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) { end("button"); return START_NOT_STICKY; }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "Metronome", NotificationManager.IMPORTANCE_LOW);
            c.setDescription("Shown while the metronome plays, with a button to stop it");
            nm.createNotificationChannel(c);
        }
        ServiceCompat.startForeground(this, 41, note(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
        BeatCore c = core;
        if (c == null) { stopSelf(); return START_NOT_STICKY; }
        live = this;
        play(c);
        return START_NOT_STICKY;
    }

    private Notification note() {
        int f = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), f);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, BeatService.class).setAction(STOP), f);
        return new NotificationCompat.Builder(this, CH).setSmallIcon(R.drawable.ic_stat_beat).setContentTitle("Metronome").setContentText(text)
                .setOngoing(true).setSilent(true).setContentIntent(open).setCategory(NotificationCompat.CATEGORY_TRANSPORT).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).addAction(0, "Stop", stop).build();
    }

    private synchronized void play(BeatCore c) {
        quiet();
        AudioAttributes at = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        int min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int bytes = Math.max(min * 2, RATE / 10 * 2);
        track = new AudioTrack(at, new AudioFormat.Builder().setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build(),
                bytes, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
        if (track.getState() != AudioTrack.STATE_INITIALIZED) { track.release(); track = null; end("error"); return; }
        askFocus();
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mes:beat");
        lock.acquire();
        ContextCompat.registerReceiver(this, noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED);
        written = 0; go = true;
        final AudioTrack t = track;
        thread = new Thread(() -> {
            Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
            float[] f = new float[STEP]; short[] s = new short[STEP];
            boolean on = false; final boolean log = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0; long next = 0;
            while (go) {
                c.fill(f, STEP);
                if (c.frames() == 0) { try { Thread.sleep(3); } catch (InterruptedException e) { break; } continue; }   // no plan yet
                if (!on) { on = true; t.play(); }
                for (int i = 0; i < STEP; i++) s[i] = (short) (f[i] * 32767);
                int n = t.write(s, 0, STEP);
                if (n < 0) { if (go) end("error"); break; }
                written += n;
                // test aid, debug builds only: seconds by the system clock, seconds heard, gaps so far
                if (log && c.frames() >= next) { next = c.frames() + RATE * 5L; double[] w = where(); if (w != null) android.util.Log.i("BeatClock", System.nanoTime() / 1e9 + "," + w[0] + "," + (Build.VERSION.SDK_INT >= 24 ? t.getUnderrunCount() : -1)); }
                if (c.over()) { try { Thread.sleep(350); } catch (InterruptedException ignored) { } if (go) end("end"); break; }
            }
        }, "beat");
        thread.start();
    }

    /** {seconds heard, seconds fixed beyond that}, or null before the sound runs */
    static double[] where() {
        BeatService s = live; BeatCore c = core;
        if (s == null || c == null || s.track == null || s.written == 0) return null;
        try {
            double heard; AudioTrack t = s.track;
            synchronized (s.ts) {
                if (t.getTimestamp(s.ts) && s.ts.framePosition > 0) heard = s.ts.framePosition / (double) RATE + (System.nanoTime() - s.ts.nanoTime) / 1e9;
                else heard = (t.getPlaybackHeadPosition() & 0xffffffffL) / (double) RATE - 0.03;
            }
            return new double[]{heard, Math.max(0, c.frames() / (double) RATE - heard) + 0.01};
        } catch (IllegalStateException e) { return null; }
    }

    private void askFocus() {
        AudioManager am = getSystemService(AudioManager.class);
        if (mix || Build.VERSION.SDK_INT < 26) return;
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setOnAudioFocusChangeListener(ch -> { if (ch == AudioManager.AUDIOFOCUS_LOSS || ch == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) end("call"); }).build();
        am.requestAudioFocus(focus);
    }

    void mixed(boolean on) {
        if (on && focus != null) { if (Build.VERSION.SDK_INT >= 26) getSystemService(AudioManager.class).abandonAudioFocusRequest(focus); focus = null; }
        else if (!on && focus == null) askFocus();
    }

    private synchronized void quiet() {
        go = false;
        AudioTrack t = track; track = null;
        if (t != null) { try { t.pause(); t.flush(); } catch (IllegalStateException ignored) { } }
        if (thread != null && thread != Thread.currentThread()) { thread.interrupt(); try { thread.join(300); } catch (InterruptedException ignored) { } }
        thread = null;
        if (t != null) t.release();
        if (lock != null && lock.isHeld()) lock.release();
        if (lock != null) try { unregisterReceiver(noisy); } catch (IllegalArgumentException ignored) { }
        lock = null;
        if (focus != null && Build.VERSION.SDK_INT >= 26) getSystemService(AudioManager.class).abandonAudioFocusRequest(focus);
        focus = null;
    }

    /** stops by itself or from the notification: the page is told why */
    void end(String why) {
        Stopped s = onStop;
        new Thread(() -> { quiet(); if (live == this) live = null; stopSelf(); if (s != null) s.now(why); }).start();
    }

    @Override public void onTaskRemoved(Intent i) { end("closed"); }
    @Override public void onDestroy() { quiet(); if (live == this) live = null; super.onDestroy(); }
}
