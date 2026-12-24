import AVFoundation
import Capacitor
import MediaPlayer
import UIKit

/// The metronome's sound (BeatCore) on iPhone and iPad. It keeps running with the screen locked (background mode "audio") and with the silent
/// switch on (category playback). JavaScript side: music-app/phone.js.
@objc(BeatPlugin)
public class BeatPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BeatPlugin"
    public let jsName = "Beat"
    public let pluginMethods: [CAPPluginMethod] = ["start", "plan", "sounds", "volume", "mix", "stop", "state", "awake", "openSettings"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let rate = 48000.0
    private var engine: AVAudioEngine?
    private var core: BeatCore?
    private let stamp = Stamp()
    private var watch: Timer?
    private var mix = false, playing = false, commands = false
    private var text = ""

    /// when the sound card plays which frame: written by the sound thread, read by state()
    final class Stamp { private let l = NSLock(); private var f = 0, h: UInt64 = 0, n = 0, gap = 0.0
        func reset() -> Double { l.lock(); defer { gap = 0; l.unlock() }; return gap }
        func set(_ frame: Int, _ host: UInt64, _ count: Int) { l.lock(); if h > 0, host > h { gap = max(gap, AVAudioTime.seconds(forHostTime: host - h)) }; f = frame; h = host; n = count; l.unlock() }
        func get() -> (Int, UInt64, Int) { l.lock(); defer { l.unlock() }; return (f, h, n) } }

    override public func load() {
        // web sounds (chords, reference tones) also with the silent switch on; nothing is activated here, so music of other apps goes on
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        let c = NotificationCenter.default
        c.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)
        c.addObserver(self, selector: #selector(routed), name: AVAudioSession.routeChangeNotification, object: nil)
        c.addObserver(self, selector: #selector(reconfigured), name: .AVAudioEngineConfigurationChange, object: nil)
    }

    private func decode(_ call: CAPPluginCall) -> [[Float]]? {
        guard let l = call.getArray("sounds") as? [String], l.count == 5 else { return nil }
        return l.map { s in
            guard let d = Data(base64Encoded: s) else { return [] }
            return d.withUnsafeBytes { p in p.bindMemory(to: Int16.self).map { Float(Int16(littleEndian: $0)) / 32768 } }
        }
    }

    private func session() throws {
        let s = AVAudioSession.sharedInstance()
        try s.setCategory(.playback, mode: .default, options: mix ? [.mixWithOthers] : [])
        try s.setActive(true)
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let snd = decode(call) else { call.reject("no sounds"); return }
        mix = call.getBool("mix") ?? false; text = call.getString("text") ?? ""
        let vol = call.getDouble("volume") ?? 0.36
        DispatchQueue.main.async {
            self.shut()
            let c = BeatCore(rate: self.rate); c.sounds(snd); c.volume(vol)
            self.core = c
            do {
                try self.session()
                let e = AVAudioEngine(), st = self.stamp, fmt = AVAudioFormat(standardFormatWithSampleRate: self.rate, channels: 1)!
                st.set(0, 0, 0)
                let src = AVAudioSourceNode(format: fmt) { _, ts, count, list -> OSStatus in
                    let b = UnsafeMutableAudioBufferListPointer(list), n = Int(count)
                    guard let p = b[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
                    st.set(c.frames, ts.pointee.mHostTime, n)
                    c.fill(p, n)
                    for i in 1..<max(1, b.count) { if let q = b[i].mData { memcpy(q, p, n * 4) } }
                    return noErr
                }
                e.attach(src); e.connect(src, to: e.mainMixerNode, format: fmt)
                e.prepare(); try e.start()
                self.engine = e; self.playing = true
            } catch { self.shut(); call.reject(error.localizedDescription); return }
            self.nowPlaying()
            self.watch = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in guard let me = self else { return }; if me.core?.over == true { me.finish("end") } }
            #if DEBUG
            self.clockLog()
            #endif
            call.resolve(["rate": self.rate])
        }
    }

    #if DEBUG
    /// test aid (debug builds only): Documents/beat-clock.csv, every 5 s: seconds by the system clock, seconds of the stream, sample count of the output, longest wait between two callbacks (ms), app state
    private var clock: Timer?
    private func clockLog() {
        let u = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("beat-clock.csv")
        try? "host,stream,gap_ms,state\n".write(to: u, atomically: true, encoding: .utf8); _ = stamp.reset()
        clock?.invalidate(); clock = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] t in
            guard let me = self, me.playing else { t.invalidate(); return }
            let (f, h, _) = me.stamp.get(); let line = String(format: "%.6f,%.6f,%.2f,%d\n", AVAudioTime.seconds(forHostTime: h), Double(f) / me.rate, me.stamp.reset() * 1000, UIApplication.shared.applicationState.rawValue)
            if let w = try? FileHandle(forWritingTo: u) { w.seekToEndOfFile(); w.write(line.data(using: .utf8)!); try? w.close() }
        }
    }
    #endif

    @objc func plan(_ call: CAPPluginCall) {
        guard let o = call.getObject("plan"), let segs = o["segs"] as? [[String: Any]] else { call.reject("no plan"); return }
        func num(_ v: Any?) -> Double { (v as? NSNumber)?.doubleValue ?? 0 }
        var p = BeatCore.Plan(); p.from = num(o["from"]); p.end = num(o["end"])
        for s in segs {
            var g = BeatCore.Seg(); g.t = num(s["t"]); g.len = num(s["len"]); g.bars = Int(num(s["bars"])); g.bar0 = Int(num(s["bar0"])); g.play = Int(num(s["play"])); g.hush = Int(num(s["hush"]))
            for e in (s["ev"] as? [[Any]]) ?? [] where e.count == 2 { g.f.append(num(e[0])); g.part.append(max(0, min(4, Int(num(e[1]))))) }
            p.segs.append(g)
        }
        DispatchQueue.main.async { self.core?.add(p); call.resolve() }
    }

    @objc func sounds(_ call: CAPPluginCall) { if let s = decode(call) { DispatchQueue.main.async { self.core?.sounds(s) } }; call.resolve() }
    @objc func volume(_ call: CAPPluginCall) { let v = call.getDouble("volume") ?? 0.36; DispatchQueue.main.async { self.core?.volume(v) }; call.resolve() }
    @objc func mix(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { self.mix = on; if self.playing { try? self.session(); if self.engine?.isRunning == false { try? self.engine?.start() }; self.nowPlaying() }; call.resolve() }
    }
    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.shut(); call.resolve() } }

    /// pos = the second of the stream that is heard at this moment; ahead = how far the clicks are already fixed beyond it
    @objc func state(_ call: CAPPluginCall) {
        guard playing, let c = core else { call.resolve(["running": false]); return }
        let (f, h, n) = stamp.get()
        if h == 0 { call.resolve(["running": true]); return }
        let late = (Double(AVAudioTime.seconds(forHostTime: mach_absolute_time())) - AVAudioTime.seconds(forHostTime: h)), out = AVAudioSession.sharedInstance().outputLatency
        let pos = Double(f) / rate + late - out
        call.resolve(["running": true, "pos": pos, "ahead": max(0, Double(c.frames) / rate - pos) + Double(n) / rate, "frames": c.frames])
    }

    @objc func awake(_ call: CAPPluginCall) { let on = call.getBool("on") ?? false; DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on; call.resolve() } }
    @objc func openSettings(_ call: CAPPluginCall) { DispatchQueue.main.async { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }; call.resolve() } }

    private func shut() {
        watch?.invalidate(); watch = nil
        let was = playing; playing = false
        engine?.stop(); engine = nil; core = nil
        if was {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            if commands { MPRemoteCommandCenter.shared().pauseCommand.removeTarget(nil); MPRemoteCommandCenter.shared().togglePlayPauseCommand.removeTarget(nil); MPRemoteCommandCenter.shared().stopCommand.removeTarget(nil); commands = false }
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
    private func finish(_ why: String) { if playing { shut(); notifyListeners("stopped", data: ["why": why]) } }

    /// the lock screen shows the metronome, with a pause button (not while it plays along with another app: that app keeps the lock screen)
    private func nowPlaying() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [MPMediaItemPropertyTitle: "Metronome", MPMediaItemPropertyArtist: text.isEmpty ? "MES Music" : text, MPNowPlayingInfoPropertyIsLiveStream: true, MPNowPlayingInfoPropertyPlaybackRate: 1.0]
        if commands { return }
        commands = true
        let r = MPRemoteCommandCenter.shared()
        for c in [r.pauseCommand, r.togglePlayPauseCommand, r.stopCommand] { c.addTarget { [weak self] _ in DispatchQueue.main.async { self?.finish("lock") }; return .success } }
    }

    @objc private func interrupted(_ n: Notification) {
        guard let t = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, AVAudioSession.InterruptionType(rawValue: t) == .began else { return }
        DispatchQueue.main.async { self.finish("call") }
    }
    @objc private func routed(_ n: Notification) {
        guard let t = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt, AVAudioSession.RouteChangeReason(rawValue: t) == .oldDeviceUnavailable else { return }
        DispatchQueue.main.async { self.finish("headphones") }
    }
    /// another output (headphones plugged in, another sample rate) stops the engine: start it again, the count goes on where it was
    @objc private func reconfigured(_ n: Notification) {
        DispatchQueue.main.async { if self.playing, let e = self.engine, (n.object as? AVAudioEngine) === e, !e.isRunning { do { try self.session(); try e.start() } catch { self.finish("call") } } }
    }
}
