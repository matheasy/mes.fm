package fm.mes.music;

import java.util.ArrayList;

/** Plays beat plans (see beat-plan.js) sample by sample. No Android classes, so tests/ can run it on a computer.
 *  All calls are synchronized: plans come from the page's thread, fill() from the sound thread. */
public class BeatCore {
    public static class Seg { public double t, len; public long bars, bar0; public int play, hush; public double[] f; public int[] part; }
    public static class Plan { public double from, end; public final ArrayList<Seg> segs = new ArrayList<>(); }

    private static class Voice { float[] s; int at; int wait; }

    public final int rate;
    private final float[][] sounds = new float[5][];
    private final ArrayList<Plan> queue = new ArrayList<>();
    private final ArrayList<Voice> voices = new ArrayList<>();
    private Plan plan;
    private int si, ei, part;
    private long bar;
    private double next = -1;          // time of the next click, -1 = none
    private long frame;                // frames given out so far
    private float gain = 0.36f, now = 0.36f;
    private boolean over;

    public BeatCore(int rate) { this.rate = rate; }

    public synchronized void sound(int part, float[] s) { if (part >= 0 && part < 5) sounds[part] = s; }
    public synchronized void volume(double g) { gain = (float) Math.max(0, Math.min(1, g)); }
    public synchronized long frames() { return frame; }
    public synchronized boolean over() { return over; }

    public synchronized void add(Plan p) {
        while (!queue.isEmpty() && queue.get(queue.size() - 1).from >= p.from) queue.remove(queue.size() - 1);
        queue.add(p); over = false;
        if (plan == null) take();
    }

    private void take() { plan = queue.remove(0); si = 0; ei = 0; bar = 0; seek(); }

    /** finds the next click of the plan */
    private void seek() {
        double low = Math.max(plan.from + 1e-6, frame / (double) rate - 0.004);   // what is already too late is left out
        next = -1;
        for (long guard = 0; guard < 4000000L; guard++) {
            if (si >= plan.segs.size()) return;
            Seg g = plan.segs.get(si);
            if (g.f.length == 0 && g.bars == 0) return;
            if (g.bars > 0 && bar >= g.bars) { si++; bar = 0; ei = 0; continue; }
            if (bar == 0 && ei == 0 && g.bars == 0 && g.t + g.len < low) {   // far behind: jump, don't count bar by bar
                long skip = (long) Math.floor((low - g.t) / g.len) - 1; if (skip > 0) bar = skip;
            }
            if (ei >= g.f.length || (g.hush > 0 && (g.bar0 + bar) % (g.play + g.hush) >= g.play)) { bar++; ei = 0; continue; }
            double t = g.t + (bar + g.f[ei]) * g.len; int p = g.part[ei]; ei++;
            if (t < low) continue;
            next = t; part = p; return;
        }
    }

    /** writes n frames of one channel */
    public synchronized void fill(float[] out, int n) {
        for (int i = 0; i < n; i++) out[i] = 0;
        if (plan == null) return;          // the clock starts with the first plan
        long end = frame + n;
        while (plan != null) {
            if (!queue.isEmpty() && (next < 0 || next > queue.get(0).from + 1e-6)) { take(); continue; }
            if (next < 0) break;
            if (plan.end > 0 && next >= plan.end) { next = -1; break; }
            long at = Math.max(frame, Math.round(next * rate));
            if (at >= end) break;
            if (sounds[part] != null) { Voice v = new Voice(); v.s = sounds[part]; v.wait = (int) (at - frame); voices.add(v); }
            seek();
        }
        for (int k = voices.size() - 1; k >= 0; k--) {
            Voice v = voices.get(k); int m = Math.min(n - v.wait, v.s.length - v.at);
            for (int i = 0; i < m; i++) out[v.wait + i] += v.s[v.at + i];
            v.at += m; v.wait = 0; if (v.at >= v.s.length) voices.remove(k);
        }
        for (int i = 0; i < n; i++) {
            now += (gain - now) * 0.002f; float x = out[i] * now;
            out[i] = x > 0.95f ? 0.95f : x < -0.95f ? -0.95f : x;
        }
        frame = end;
        if (plan != null && plan.end > 0 && frame / (double) rate >= plan.end && queue.isEmpty()) over = true;
    }
}
