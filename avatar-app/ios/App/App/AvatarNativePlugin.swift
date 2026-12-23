import Foundation
import UIKit
import Photos
import Speech
import AVFoundation
import Capacitor

/// MES Avatar native helper: files (as in the other MES apps), shareText({text}) and speak() = one spoken sentence -> {text}.
/// speak() only uses recognition ON the iPhone (requiresOnDeviceRecognition): a child's voice never leaves the phone.
///  saveBegin({name}), saveChunk({data: base64}), saveEnd({mode: "share" | "save" | "files", mime}):
///  "save" puts an image into Photos (asks for add-only access), anything else / "files" opens the Files "Save" picker,
///  "share" opens the share sheet (AirDrop, Messages, Save Image, Save to Files...).
@objc(AvatarNativePlugin)
public class AvatarNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AvatarNativePlugin"
    public let jsName = "AvatarNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveBegin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveChunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise)
    ]
    private var outURL: URL?

    @objc func saveBegin(_ call: CAPPluginCall) {
        let name = (call.getString("name") ?? "file").replacingOccurrences(of: "/", with: "_")
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("out", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(name)
        FileManager.default.createFile(atPath: url.path, contents: nil)
        outURL = url
        call.resolve()
    }

    @objc func saveChunk(_ call: CAPPluginCall) {
        guard let url = outURL, let s = call.getString("data"), let d = Data(base64Encoded: s) else { call.reject("bad chunk"); return }
        do { let h = try FileHandle(forWritingTo: url); h.seekToEndOfFile(); h.write(d); h.closeFile(); call.resolve() }
        catch { call.reject(error.localizedDescription) }
    }

    private func present(_ av: UIViewController, _ vc: UIViewController) {
        if let pop = av.popoverPresentationController { pop.sourceView = vc.view; pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1) }
        vc.present(av, animated: true)
    }

    @objc func saveEnd(_ call: CAPPluginCall) {
        guard let url = outURL else { call.reject("saveBegin first"); return }
        let mode = call.getString("mode") ?? "share", mime = call.getString("mime") ?? ""
        if mode == "save" && mime.hasPrefix("image/") {
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
                if st != .authorized && st != .limited {
                    call.resolve(["msg": "Photos access is off. Turn it on in Settings > MES Avatar > Photos, or use Share > Save to Files.", "saved": false]); return
                }
                PHPhotoLibrary.shared().performChanges({
                    let req = PHAssetCreationRequest.forAsset()
                    req.addResource(with: .photo, fileURL: url, options: nil)
                }) { ok, err in
                    call.resolve(["msg": ok ? "Saved to Photos: " + url.lastPathComponent : "Could not save to Photos: " + (err?.localizedDescription ?? "unknown error"), "saved": ok])
                }
            }
            return
        }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("no window"); return }
            if mode == "save" || mode == "files" {
                self.present(UIDocumentPickerViewController(forExporting: [url], asCopy: true), vc)
                call.resolve(["msg": "Choose where to save " + url.lastPathComponent])
            } else {
                self.present(UIActivityViewController(activityItems: [url], applicationActivities: nil), vc)
                call.resolve(["msg": "Opened the share sheet for " + url.lastPathComponent])
            }
        }
    }

    @objc func shareText(_ call: CAPPluginCall) {
        let t = call.getString("text") ?? ""
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("no window"); return }
            self.present(UIActivityViewController(activityItems: [URL(string: t) ?? t], applicationActivities: nil), vc)
            call.resolve()
        }
    }

    // ---- speech ----
    private let engine = AVAudioEngine()
    private var task: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var speakCall: CAPPluginCall?
    private var heard = ""
    private var quiet: Timer?

    @objc func speak(_ call: CAPPluginCall) {
        if speakCall != nil { finish(nil); call.resolve(["text": ""]); return }   // a second tap = stop listening
        SFSpeechRecognizer.requestAuthorization { st in
            guard st == .authorized else { call.reject("Speaking is off. A grown-up can turn on Speech Recognition in Settings > MES Avatar. Typing works too."); return }
            AVAudioSession.sharedInstance().requestRecordPermission { ok in
                guard ok else { call.reject("The microphone is off. A grown-up can turn it on in Settings > MES Avatar. Typing works too."); return }
                DispatchQueue.main.async { self.listen(call) }
            }
        }
    }

    private func listen(_ call: CAPPluginCall) {
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), rec.supportsOnDeviceRecognition else {
            call.reject("This iPhone can't turn speech into words by itself. Please type instead."); return
        }
        let req = SFSpeechAudioBufferRecognitionRequest(); req.requiresOnDeviceRecognition = true; req.shouldReportPartialResults = true
        let session = AVAudioSession.sharedInstance()
        do { try session.setCategory(.record, mode: .measurement, options: .duckOthers); try session.setActive(true, options: .notifyOthersOnDeactivation) }
        catch { call.reject("The microphone could not start."); return }
        let node = engine.inputNode, fmt = node.outputFormat(forBus: 0)
        guard fmt.sampleRate > 0, fmt.channelCount > 0 else { call.reject("No microphone found."); return }
        node.removeTap(onBus: 0)
        node.installTap(onBus: 0, bufferSize: 1024, format: fmt) { buf, _ in req.append(buf) }
        engine.prepare()
        do { try engine.start() } catch { node.removeTap(onBus: 0); call.reject("The microphone could not start."); return }
        heard = ""; request = req; speakCall = call; wait(7)
        task = rec.recognitionTask(with: req) { res, err in
            DispatchQueue.main.async {
                guard self.speakCall != nil else { return }
                if let r = res { self.heard = r.bestTranscription.formattedString; if r.isFinal { self.finish(nil); return }; self.wait(1.8) }
                if err != nil { self.finish(self.heard.isEmpty ? "I didn't hear anything. Try again." : nil) }
            }
        }
    }

    /// stops by itself after a pause
    private func wait(_ s: TimeInterval) {
        quiet?.invalidate()
        quiet = Timer.scheduledTimer(withTimeInterval: s, repeats: false) { _ in self.finish(self.heard.isEmpty ? "I didn't hear anything. Try again." : nil) }
    }

    private func finish(_ problem: String?) {
        guard let call = speakCall else { return }
        speakCall = nil; quiet?.invalidate(); quiet = nil
        engine.stop(); engine.inputNode.removeTap(onBus: 0); request?.endAudio(); task?.cancel(); task = nil; request = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        if let p = problem { call.reject(p) } else { call.resolve(["text": heard]) }
    }
}
