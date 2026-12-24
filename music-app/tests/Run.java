import fm.mes.music.BeatCore;
import java.io.*; import java.util.*;
/** plays the plans of a file and prints when each click starts: "frame part". Lines: add <seconds> <from> <end> <segments>, seg t len bars play hush bar0 n f part ..., run <seconds> */
public class Run {
    public static void main(String[] a) throws Exception {
        BeatCore c = new BeatCore(48000); for (int p = 0; p < 5; p++) c.sound(p, new float[]{0.1f * (p + 1)});
        TreeMap<Double, BeatCore.Plan> plans = new TreeMap<>(); double total = 0; Scanner s = new Scanner(new File(a[0])); s.useLocale(Locale.US);
        while (s.hasNext()) { String w = s.next(); if (w.equals("run")) { total = s.nextDouble(); continue; }
            double at = s.nextDouble(); BeatCore.Plan p = new BeatCore.Plan(); p.from = s.nextDouble(); p.end = s.nextDouble(); int n = s.nextInt();
            for (int i = 0; i < n; i++) { BeatCore.Seg g = new BeatCore.Seg(); s.next(); g.t = s.nextDouble(); g.len = s.nextDouble(); g.bars = s.nextLong(); g.play = s.nextInt(); g.hush = s.nextInt(); g.bar0 = s.nextLong(); int m = s.nextInt(); g.f = new double[m]; g.part = new int[m]; for (int j = 0; j < m; j++) { g.f[j] = s.nextDouble(); g.part[j] = s.nextInt(); } p.segs.add(g); }
            plans.put(at, p); }
        float[] b = new float[480]; long frame = 0; StringBuilder o = new StringBuilder();
        while (frame < total * 48000) { while (!plans.isEmpty() && plans.firstKey() * 48000 <= frame + 0.5) c.add(plans.pollFirstEntry().getValue()); c.fill(b, 480);
            for (int i = 0; i < 480; i++) if (b[i] != 0) o.append(frame + i).append(' ').append(Math.round(b[i] / 0.36 * 100)).append('\n'); frame += 480; }
        System.out.print(o); System.out.println("over " + c.over());
    }
}
