import Foundation
import UIKit
import Photos
import WebKit
import Capacitor

/// Shared by the MES document apps (source: office-apps/native/, copied in by build-www.py; do not edit the copy).
/// MES app save helper (iPhone / iPad):
///  saveBegin({name}), saveChunk({data: base64}), saveEnd({mode: "share" | "save" | "files", mime}):
///  "save" puts an image into Photos (asks for add-only access), anything else / "files" opens the Files "Save" picker,
///  "share" opens the share sheet (AirDrop, Messages, Save Image, Save to Files...), "print" prints an HTML page,
///  "keep" writes the file into the app's own folder in Files (On My iPhone > MES Typing Test), over the last one of that name.
@objc(AppSavePlugin)
public class AppSavePlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate, UIDocumentPickerDelegate {
    public let identifier = "AppSavePlugin"
    public let jsName = "AppSave"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveBegin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveChunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeOpened", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bars", returnType: CAPPluginReturnPromise)
    ]
    private var outURL: URL?
    private var printView: WKWebView?      // kept while the print window reads from it
    private var printCall: CAPPluginCall?
    private var pickCall: CAPPluginCall?

    override public func load() {
        NotificationCenter.default.addObserver(forName: OpenedFiles.note, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("opened", data: [:])
        }
    }

    /// Light or dark chosen in the menu also counts for the clock at the top, the keyboard and the save window.
    @objc func bars(_ call: CAPPluginCall) {
        let look = call.getString("look") ?? "auto", hex = (call.getString("bg") ?? "").dropFirst(), v = hex.count == 6 ? UInt32(hex, radix: 16) : nil
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = look == "dark" ? .dark : look == "light" ? .light : .unspecified
            // behind the page (round corners of the keyboard, turning the phone): the toolbar's colour, not the colour of the start screen
            if let v = v, let web = self.bridge?.webView {
                let c = UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
                web.backgroundColor = c; web.scrollView.backgroundColor = c; self.bridge?.viewController?.view.backgroundColor = c
            }
            call.resolve()
        }
    }

    /// Files handed to the app ("Open in MES Typing Test" / Share / Files): [{name, path}], each copied into tmp/in; the queue is emptied.
    @objc func takeOpened(_ call: CAPPluginCall) {
        call.resolve(["files": OpenedFiles.take().map { ["name": String($0.lastPathComponent.dropFirst(9)), "path": $0.path] }])
    }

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
                    call.resolve(["msg": "Photos access is off. Turn it on in Settings > MES Typing Test > Photos, or use Share > Save to Files.", "saved": false]); return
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
        if mode == "keep" {
            guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { call.reject("no folder"); return }
            let dest = docs.appendingPathComponent(url.lastPathComponent)
            do {
                if FileManager.default.fileExists(atPath: dest.path) { _ = try FileManager.default.replaceItemAt(dest, withItemAt: url) }
                else { try FileManager.default.moveItem(at: url, to: dest) }
                call.resolve(["saved": true])
            } catch { call.reject(error.localizedDescription) }
            return
        }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("no window"); return }
            if mode == "print" {
                self.printCall = call
                let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 612, height: 792))
                web.navigationDelegate = self
                web.overrideUserInterfaceStyle = .light
                self.printView = web
                web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
                return
            }
            if mode == "save" || mode == "files" {
                let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
                picker.delegate = self
                self.pickCall = call
                self.present(picker, vc)
            } else {
                let av = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                var told = false
                av.completionWithItemsHandler = { _, done, _, _ in if !told { told = true; call.resolve(["saved": done]) } }
                self.present(av, vc)
            }
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pickCall?.resolve(["saved": true, "msg": "Saved " + (urls.first?.lastPathComponent ?? "the file")]); pickCall = nil
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.resolve(["saved": false]); pickCall = nil
    }

    public func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        guard web === printView, let call = printCall, let url = outURL else { return }
        printCall = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            let pc = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil); info.jobName = url.deletingPathExtension().lastPathComponent; info.outputType = .general
            pc.printInfo = info
            pc.printFormatter = web.viewPrintFormatter()
            let done: UIPrintInteractionController.CompletionHandler = { [weak self] _, _, _ in self?.printView = nil }
            if UIDevice.current.userInterfaceIdiom == .pad, let v = self.bridge?.viewController?.view {
                pc.present(from: CGRect(x: v.bounds.midX, y: 60, width: 1, height: 1), in: v, animated: true, completionHandler: done)
            } else { pc.present(animated: true, completionHandler: done) }
            call.resolve([:])
        }
    }
}

/// Files other apps opened in MES Typing Test, waiting for the page to ask for them.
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
            // the Files app hands over the file itself (LSSupportsOpeningDocumentsInPlace, needed for its "Open With" list): read it
            // through the coordinator, so that a file still in iCloud is downloaded first
            var err: NSError?
            NSFileCoordinator().coordinate(readingItemAt: u, options: [], error: &err) { src in
                if (try? FileManager.default.copyItem(at: src, to: dest)) != nil { queue.append(dest); added = true }
            }
        }
        if added { NotificationCenter.default.post(name: note, object: nil) }
    }

    static func take() -> [URL] { let q = queue; queue = []; return q }
}
