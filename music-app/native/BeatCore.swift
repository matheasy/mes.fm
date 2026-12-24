import Foundation

/// Plays beat plans (see beat-plan.js) sample by sample; the same steps as BeatCore.java. No UIKit, so tests/ can run it on a Mac.
/// Plans come from the page's thread, fill() from the sound thread.
final class BeatCore {
    struct Seg { var t = 0.0, len = 1.0; var bars = 0, bar0 = 0, play = 0, hush = 0; var f: [Double] = []; var part: [Int] = [] }
    struct Plan { var from = 0.0, end = 0.0; var segs: [Seg] = [] }
    private struct Voice { var part: Int; var at = 0; var wait = 0; var set: Int }

    let rate: Double
    private let lock = NSLock()
    private var sets: [[[Float]]] = [[[], [], [], [], []]]   // old sounds stay until the engine goes: a ringing click must not change
    private var queue: [Plan] = []
    private var voices: [Voice] = []
    private var plan: Plan?
    private var si = 0, ei = 0, part = 0, bar = 0
    private var next = -1.0
    private var frame = 0
    private var gain: Float = 0.36, now: Float = 0.36
    private var done = false

    init(rate: Double) { self.rate = rate; voices.reserveCapacity(64) }

    func sounds(_ s: [[Float]]) { lock.lock(); if s.count == 5 { sets.append(s) }; lock.unlock() }
    func volume(_ g: Double) { lock.lock(); gain = Float(max(0, min(1, g))); lock.unlock() }
    var frames: Int { lock.lock(); defer { lock.unlock() }; return frame }
    var over: Bool { lock.lock(); defer { lock.unlock() }; return done }

    func add(_ p: Plan) {
        lock.lock(); defer { lock.unlock() }
        while let l = queue.last, l.from >= p.from { queue.removeLast() }
        queue.append(p); done = false
        if plan == nil { take() }
    }

    private func take() { plan = queue.removeFirst(); si = 0; ei = 0; bar = 0; seek() }

    /// finds the next click of the plan
    private func seek() {
        guard let p = plan else { return }
        let low = max(p.from + 1e-6, Double(frame) / rate - 0.004)   // what is already too late is left out
        next = -1
        for _ in 0..<4_000_000 {
            if si >= p.segs.count { return }
            let g = p.segs[si]
            if g.f.isEmpty && g.bars == 0 { return }
            if g.bars > 0 && bar >= g.bars { si += 1; bar = 0; ei = 0; continue }
            if bar == 0 && ei == 0 && g.bars == 0 && g.t + g.len < low {   // far behind: jump, don't count bar by bar
                let skip = Int(((low - g.t) / g.len).rounded(.down)) - 1; if skip > 0 { bar = skip }
            }
            if ei >= g.f.count || (g.hush > 0 && (g.bar0 + bar) % (g.play + g.hush) >= g.play) { bar += 1; ei = 0; continue }
            let t = g.t + (Double(bar) + g.f[ei]) * g.len; let q = g.part[ei]; ei += 1
            if t < low { continue }
            next = t; part = q; return
        }
    }

    /// writes n frames of one channel
    func fill(_ out: UnsafeMutablePointer<Float>, _ n: Int) {
        lock.lock(); defer { lock.unlock() }
        for i in 0..<n { out[i] = 0 }
        if plan == nil { return }          // the clock starts with the first plan
        let end = frame + n
        while let p = plan {
            if let q = queue.first, next < 0 || next > q.from + 1e-6 { take(); continue }
            if next < 0 { break }
            if p.end > 0 && next >= p.end { next = -1; break }
            let at = max(frame, Int((next * rate).rounded()))
            if at >= end { break }
            voices.append(Voice(part: part, wait: at - frame, set: sets.count - 1))
            seek()
        }
        var k = voices.count - 1
        while k >= 0 {
            let v = voices[k], len = sets[v.set][v.part].count, m = min(n - v.wait, len - v.at)
            if m > 0 { sets[v.set][v.part].withUnsafeBufferPointer { s in for i in 0..<m { out[v.wait + i] += s[v.at + i] } } }
            voices[k].at += max(0, m); voices[k].wait = 0
            if voices[k].at >= len { voices.remove(at: k) }
            k -= 1
        }
        for i in 0..<n { now += (gain - now) * 0.002; out[i] = max(-0.95, min(0.95, out[i] * now)) }
        frame = end
        if let p = plan, p.end > 0, Double(frame) / rate >= p.end, queue.isEmpty { done = true }
    }
}
