import AVFoundation
import Capacitor
import Speech
import UIKit

/// MES Typing Test: what a web view on an iPhone lacks for the voice test. listen({lang}) -> "heard" {text, final}, "level" {v}, "ended" {error}; hush({finish}).
/// Error names are the ones of the web's SpeechRecognition. Recognition stays on the device when the language is there, else Apple's service does it.
@objc(MesSpeechPlugin)
class MesSpeechPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "MesSpeechPlugin"
    let jsName = "MesSpeech"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "listen", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "hush", returnType: CAPPluginReturnPromise)]
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var tapped = false

    /// The bar with arrows above the keyboard goes: with the phone held sideways it would cover the words to type.
    private func plainKeyboard() {
        guard let v = bridge?.webView?.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }), let c = object_getClass(v) else { return }
        let name = "MesPlain_" + NSStringFromClass(c)
        if let done = NSClassFromString(name) { object_setClass(v, done); return }
        guard let k = objc_allocateClassPair(c, name, 0), let m = class_getInstanceMethod(UIResponder.self, #selector(getter: UIResponder.inputAccessoryView)) else { return }
        let none: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
        class_addMethod(k, #selector(getter: UIResponder.inputAccessoryView), imp_implementationWithBlock(none), method_getTypeEncoding(m))
        objc_registerClassPair(k); object_setClass(v, k)
    }

    override func load() {
        DispatchQueue.main.async { self.plainKeyboard() }
        // the listening test has to be heard with the ring switch on silent too; music of other apps goes on quietly
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in if self?.task != nil { self?.stop("aborted") } }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] _ in if self?.task != nil { self?.stop("aborted") } }
    }

    @objc func listen(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        SFSpeechRecognizer.requestAuthorization { auth in
            guard auth == .authorized else { return call.reject("not allowed", "not-allowed") }
            AVAudioSession.sharedInstance().requestRecordPermission { ok in
                guard ok else { return call.reject("not allowed", "not-allowed") }
                DispatchQueue.main.async { self.begin(lang, call) }
            }
        }
    }

    private var own = true   // recognise on the device; off once that failed to start (a language file that is announced but not there)
    private var lang = "en-US"

    private func begin(_ lang: String, _ call: CAPPluginCall?) {
        close(); self.lang = lang
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)) else { call?.reject("language", "language-not-supported"); return }
        guard rec.isAvailable else { call?.reject("not available", "network"); return }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.taskHint = .dictation
        if own && rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        do {
            let s = AVAudioSession.sharedInstance()
            try s.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, .allowBluetoothHFP])
            try s.setActive(true, options: .notifyOthersOnDeactivation)
            #if DEBUG && targetEnvironment(simulator)
            if let f = try? AVAudioFile(forReading: URL(fileURLWithPath: "/tmp/mes-typing-test.wav")) { play(f, into: req); started(rec, req); call?.resolve(); return }   // a sound file instead of the microphone, in real time
            #endif
            let node = engine.inputNode, format = node.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { restore(); call?.reject("no microphone", "audio-capture"); return }
            node.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buf, _ in req.append(buf); self?.level(buf) }
            tapped = true
            engine.prepare()
            try engine.start()
        } catch { close(); call?.reject("no microphone", "audio-capture"); return }
        started(rec, req)
        call?.resolve()
    }

    #if DEBUG && targetEnvironment(simulator)
    private func play(_ f: AVAudioFile, into req: SFSpeechAudioBufferRecognitionRequest) {
        DispatchQueue.global().async {
            while f.framePosition < f.length, let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(f.processingFormat.sampleRate / 10)) {
                guard (try? f.read(into: b, frameCount: b.frameCapacity)) != nil, b.frameLength > 0 else { break }
                req.append(b); self.level(b); usleep(100_000)
            }
        }
    }
    #endif

    private func started(_ rec: SFSpeechRecognizer, _ req: SFSpeechAudioBufferRecognitionRequest) {
        request = req
        UIApplication.shared.isIdleTimerDisabled = true
        task = rec.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.request === req else { return }
                if let r = result { self.notifyListeners("heard", data: ["text": r.bestTranscription.formattedString, "final": r.isFinal]); if r.isFinal { return self.stop("") } }
                if let e = error as NSError? { NSLog("MesSpeech %@ %ld", e.domain, e.code); 
                    if e.domain == "kLSRErrorDomain" && e.code != 201 && e.code != 301 && self.own { self.own = false; self.begin(self.lang, nil); if self.request == nil { self.stop("network") }; return }
                    self.stop(self.name(e))
                }
            }
        }
    }

    /// silence and a session that ended are nothing to report: the page starts another one
    private func name(_ e: NSError) -> String {
        if e.domain == "kAFAssistantErrorDomain" && [203, 216, 1101, 1107, 1110].contains(e.code) { return "no-speech" }
        if e.domain == NSURLErrorDomain { return "network" }
        if e.domain == "kLSRErrorDomain" { return e.code == 201 ? "not-allowed" : e.code == 301 ? "aborted" : "network" }   // 201: Siri and Dictation are off
        return "no-speech"
    }

    private var last = 0.0
    private func level(_ b: AVAudioPCMBuffer) {
        let now = CACurrentMediaTime(); guard now - last > 0.08, let d = b.floatChannelData?[0], b.frameLength > 0 else { return }; last = now
        var s: Float = 0; for i in 0..<Int(b.frameLength) { s += d[i] * d[i] }
        let v = min(1, sqrt(s / Float(b.frameLength)) * 9)
        DispatchQueue.main.async { self.notifyListeners("level", data: ["v": v]) }
    }

    @objc func hush(_ call: CAPPluginCall) {
        let finish = call.getBool("finish") ?? false
        DispatchQueue.main.async {
            if finish, self.request != nil { self.silence(); self.request?.endAudio() } else if self.request != nil { self.close() }
            call.resolve()
        }
    }

    private func stop(_ error: String) { close(); notifyListeners("ended", data: ["error": error]) }
    private func silence() { if tapped { engine.inputNode.removeTap(onBus: 0); tapped = false }; if engine.isRunning { engine.stop() } }
    private func close() {
        silence(); request?.endAudio(); request = nil; task?.cancel(); task = nil
        UIApplication.shared.isIdleTimerDisabled = false
        restore()
    }
    private func restore() {
        let s = AVAudioSession.sharedInstance()
        try? s.setActive(false, options: .notifyOthersOnDeactivation)
        try? s.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
    }
}
