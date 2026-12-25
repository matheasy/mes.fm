import Foundation
import UIKit
import Photos
import UniformTypeIdentifiers
import Capacitor

/// MES Converter: handing results on, and taking files from other apps (grown out of office-apps/native/; the source is converter-app/native/, copied in by build-www.py).
///  outClear(), then for each file outBegin({name}) + outChunk({data: base64}) ..., then deliver({mode}):
///  "share" = the share sheet with all files, "files" = the Files window (folders inside "name" stay folders), "photos" = into Photos (add-only access).
@objc(AppSavePlugin)
public class AppSavePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "AppSavePlugin"
    public let jsName = "AppSave"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "outClear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "outBegin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "outChunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deliver", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeOpened", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bars", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dropFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise)
    ]
    private var out: [URL] = []
    private var pickCall: CAPPluginCall?

    override public func load() {
        NotificationCenter.default.addObserver(forName: OpenedFiles.note, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("opened", data: [:])
        }
    }

    /// Light or dark chosen in the menu also counts for the clock at the top, the keyboard and the save window.
    @objc func bars(_ call: CAPPluginCall) {
        let look = call.getString("look") ?? "auto"
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = look == "dark" ? .dark : look == "light" ? .light : .unspecified
            call.resolve()
        }
    }

    /// Files handed to the app ("Open in MES Converter" / Share / Files): [{name, path}], each copied into tmp/in; the queue is emptied.
    @objc func takeOpened(_ call: CAPPluginCall) {
        call.resolve(["files": OpenedFiles.take().map { ["name": String($0.lastPathComponent.dropFirst(9)), "path": $0.path] }])
    }

    /// Only files this app itself put into its temporary folder (OpenedFiles) can be read or removed.
    private func ours(_ call: CAPPluginCall) -> URL? {
        guard let p = call.getString("path") else { return nil }
        let u = URL(fileURLWithPath: p).standardizedFileURL.resolvingSymlinksInPath()
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("in", isDirectory: true).standardizedFileURL.resolvingSymlinksInPath()
        return u.path.hasPrefix(dir.path + "/") ? u : nil
    }

    /// readPart({path, at, len}): a piece of a handed-over file as base64, empty at its end
    @objc func readPart(_ call: CAPPluginCall) {
        guard let u = ours(call) else { call.reject("not a file of this app"); return }
        do {
            let h = try FileHandle(forReadingFrom: u)
            defer { try? h.close() }
            try h.seek(toOffset: UInt64(max(0, call.getDouble("at") ?? 0)))
            let d = try h.read(upToCount: min(8_388_608, max(1, call.getInt("len") ?? 2_097_152))) ?? Data()
            call.resolve(["data": d.base64EncodedString()])
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func dropFile(_ call: CAPPluginCall) {
        if let u = ours(call) { try? FileManager.default.removeItem(at: u) }
        call.resolve()
    }

    /// The screen stays on while a video is exported: iOS stops the app's work when the screen locks.
    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on; call.resolve() }
    }

    private var outDir: URL { FileManager.default.temporaryDirectory.appendingPathComponent("out", isDirectory: true) }

    @objc func outClear(_ call: CAPPluginCall) {
        out = []
        try? FileManager.default.removeItem(at: outDir)
        call.resolve()
    }

    @objc func outBegin(_ call: CAPPluginCall) {
        // "folder/file": each part a plain name
        let parts = (call.getString("name") ?? "file").split(separator: "/").map(String.init).filter { $0 != "." && $0 != ".." }
        let url = parts.reduce(outDir) { $0.appendingPathComponent($1) }
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            guard !parts.isEmpty, FileManager.default.createFile(atPath: url.path, contents: nil) else { call.reject("The file could not be made."); return }
            out.append(url)
            call.resolve()
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func outChunk(_ call: CAPPluginCall) {
        guard let url = out.last, let s = call.getString("data"), let d = Data(base64Encoded: s) else { call.reject("bad piece"); return }
        do { let h = try FileHandle(forWritingTo: url); defer { try? h.close() }; try h.seekToEnd(); try h.write(contentsOf: d); call.resolve() }
        catch { call.reject(error.localizedDescription) }
    }

    @objc func deliver(_ call: CAPPluginCall) {
        if out.isEmpty { call.reject("nothing to hand on"); return }
        let mode = call.getString("mode") ?? "share"
        if mode == "photos" { photos(call); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("no window"); return }
            if mode == "files" {
                let top = (try? FileManager.default.contentsOfDirectory(at: self.outDir, includingPropertiesForKeys: nil)) ?? self.out
                let picker = UIDocumentPickerViewController(forExporting: top, asCopy: true)
                picker.delegate = self
                self.pickCall = call
                vc.present(picker, animated: true)
                return
            }
            let av = UIActivityViewController(activityItems: self.out, applicationActivities: nil)
            if let pop = av.popoverPresentationController { pop.sourceView = vc.view; pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1) }
            av.completionWithItemsHandler = { _, done, _, err in
                if let err = err, done == false, (err as NSError).code != NSUserCancelledError { call.reject(err.localizedDescription) } else { call.resolve(["saved": done]) }
            }
            vc.present(av, animated: true)
        }
    }

    /// One by one: a file Photos can't take must not stop the others.
    private func photos(_ call: CAPPluginCall) {
        let files = out
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
            if st != .authorized && st != .limited {
                call.resolve(["msg": "Photos access is off. Turn it on in Settings > Apps > MES Converter > Photos, or use Save to Files.", "saved": false]); return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                var good = 0
                for u in files {
                    let t = UTType(filenameExtension: u.pathExtension)
                    let ok: Void? = try? PHPhotoLibrary.shared().performChangesAndWait {
                        let req = PHAssetCreationRequest.forAsset()
                        req.addResource(with: t?.conforms(to: .movie) == true ? .video : .photo, fileURL: u, options: nil)
                    }
                    if ok != nil { good += 1 }
                }
                let bad = files.count - good
                let first = good == 0 ? "" : good == 1 ? "Saved to Photos." : "\(good) saved to Photos."
                call.resolve(["msg": bad == 0 ? first : (first + (bad == 1 ? " One file is of a kind Photos does not take" : " \(bad) files are of a kind Photos does not take") + ": use Save to Files.").trimmingCharacters(in: .whitespaces), "saved": good > 0])
            }
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pickCall?.resolve(["saved": true, "msg": urls.count == 1 ? "Saved " + urls[0].lastPathComponent : "\(urls.count) saved"]); pickCall = nil
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.resolve(["saved": false]); pickCall = nil
    }
}

/// Files other apps opened in MES Converter, waiting for the page to ask for them.
enum OpenedFiles {
    static let note = Notification.Name("MESOpenedFiles")
    private static var queue: [URL] = []

    static func add(_ urls: [URL]) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("in", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var added = false
        for u in urls where u.isFileURL {
            let ok = u.startAccessingSecurityScopedResource()
            defer { if ok { u.stopAccessingSecurityScopedResource() } }
            let dest = dir.appendingPathComponent(UUID().uuidString.prefix(8) + "-" + u.lastPathComponent)
            if (try? FileManager.default.copyItem(at: u, to: dest)) != nil { queue.append(dest); added = true }
        }
        if added { NotificationCenter.default.post(name: note, object: nil) }
    }

    /// The files the share extension left in the common folder (ShareExt)
    static func collect() {
        guard let box = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.fm.mes.converter")?.appendingPathComponent("in", isDirectory: true),
              let l = try? FileManager.default.contentsOfDirectory(at: box, includingPropertiesForKeys: nil), !l.isEmpty else { return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("in", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        for u in l.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            let dest = dir.appendingPathComponent(u.lastPathComponent)   // already "8 signs-name"
            if (try? FileManager.default.moveItem(at: u, to: dest)) != nil { queue.append(dest) }
        }
        NotificationCenter.default.post(name: note, object: nil)
    }

    static func take() -> [URL] { let q = queue; queue = []; return q }
}
