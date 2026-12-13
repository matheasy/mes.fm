import Foundation
import UIKit
import UniformTypeIdentifiers
import Capacitor

/// MES Storage (iPhone / iPad): what an iPhone app is allowed to see, honestly.
///  pick()           = the Files folder picker (On My iPhone, iCloud Drive, other providers). Read-only, kept as a bookmark.
///  scan({id})       = walks that folder in the background; "progress" events {files, dirs, bytes, path}; resolves {n, errors}.
///  chunk({from, n}) = scanned items as [path, size, mtime ms, isDir] rows.
///  cancel(), list(), forget({id}), space() = the phone's free / total space (the same numbers Settings > General > Storage uses).
///  iOS never lets an app look at other apps' data or the whole phone, so people pick one folder at a time.
@objc(DiskScanPlugin)
public class DiskScanPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "DiskScanPlugin"
    public let jsName = "DiskScan"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "space", returnType: CAPPluginReturnPromise)
    ]
    private var pickCall: CAPPluginCall?
    private var items: [[Any]] = []
    private var errors: [[String]] = []
    private var cancelFlag = false
    private var running = false
    private let key = "diskscan.recent"

    // MARK: picking
    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let p = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder], asCopy: false)
            p.delegate = self
            p.allowsMultipleSelection = false
            self.pickCall = call
            self.bridge?.viewController?.present(p, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.resolve(["cancelled": true]); pickCall = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pickCall, let url = urls.first else { pickCall?.resolve(["cancelled": true]); pickCall = nil; return }
        pickCall = nil
        let ok = url.startAccessingSecurityScopedResource()
        defer { if ok { url.stopAccessingSecurityScopedResource() } }
        guard let bm = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) else {
            call.reject("Could not keep access to that folder"); return
        }
        let id = bm.base64EncodedString()
        remember(id: id, name: url.lastPathComponent)
        call.resolve(["id": id, "name": url.lastPathComponent])
    }

    private func recent() -> [[String: Any]] { (UserDefaults.standard.array(forKey: key) as? [[String: Any]]) ?? [] }
    private func remember(id: String, name: String) {
        var out: [[String: Any]] = [["id": id, "name": name, "t": Date().timeIntervalSince1970 * 1000]]
        for o in recent() where (o["name"] as? String) != name && out.count < 8 { out.append(o) }
        UserDefaults.standard.set(out, forKey: key)
    }

    @objc func list(_ call: CAPPluginCall) { call.resolve(["folders": recent()]) }

    @objc func forget(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        UserDefaults.standard.set(recent().filter { ($0["id"] as? String) != id }, forKey: key)
        call.resolve()
    }

    @objc func space(_ call: CAPPluginCall) {
        let home = URL(fileURLWithPath: NSHomeDirectory())
        var r: [String: Any] = [:]
        if let v = try? home.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey, .volumeTotalCapacityKey, .volumeAvailableCapacityKey]) {
            if let f = v.volumeAvailableCapacityForImportantUsage { r["free"] = f } else if let f = v.volumeAvailableCapacity { r["free"] = f }
            if let t = v.volumeTotalCapacity { r["total"] = t }
        }
        call.resolve(r)
    }

    @objc func cancel(_ call: CAPPluginCall) { cancelFlag = true; call.resolve() }

    // MARK: scanning
    @objc func scan(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let bm = Data(base64Encoded: id) else { call.reject("no folder"); return }
        if running { call.reject("A scan is already running"); return }
        var stale = false
        guard let root = try? URL(resolvingBookmarkData: bm, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else {
            call.reject("iOS no longer lets this app read that folder. Pick it again."); return
        }
        running = true; cancelFlag = false
        DispatchQueue.global(qos: .userInitiated).async {
            let ok = root.startAccessingSecurityScopedResource()
            defer { if ok { root.stopAccessingSecurityScopedResource() }; self.running = false }
            self.walk(root)
            call.resolve(["n": self.items.count, "cancelled": self.cancelFlag, "errors": self.errors])
        }
    }

    private func walk(_ root: URL) {
        items.removeAll(); errors.removeAll()
        let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .totalFileSizeKey, .contentModificationDateKey, .isSymbolicLinkKey]
        let base = root.standardizedFileURL.path
        var files = 0, dirs = 0, bytes: Int64 = 0, last = Date.distantPast
        let en = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys, options: [], errorHandler: { url, err in
            self.errors.append([self.rel(url, base), "Could not read this (" + (err as NSError).localizedDescription + ")"]); return true
        })
        while let obj = en?.nextObject() {
            if cancelFlag { break }
            guard let url = obj as? URL else { continue }
            let path = rel(url, base)
            let v = try? url.resourceValues(forKeys: Set(keys))
            let mt = (v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000
            if v?.isSymbolicLink == true { items.append([path, 0, mt, false]); continue }
            if v?.isDirectory == true {
                dirs += 1; items.append([path, 0, mt, true])
                if (en?.level ?? 0) >= 64 { en?.skipDescendants(); errors.append([path, "Too deep: skipped"]) }
            } else {
                let sz = Int64(v?.fileSize ?? v?.totalFileSize ?? 0)
                files += 1; bytes += sz; items.append([path, sz, mt, false])
            }
            if Date().timeIntervalSince(last) > 0.25 {
                last = Date()
                notifyListeners("progress", data: ["files": files, "dirs": dirs, "bytes": bytes, "path": path])
            }
        }
    }

    private func rel(_ url: URL, _ base: String) -> String {
        var p = url.standardizedFileURL.path
        if p.hasPrefix(base) { p = String(p.dropFirst(base.count)) }
        while p.hasPrefix("/") { p.removeFirst() }
        return p
    }

    @objc func chunk(_ call: CAPPluginCall) {
        let from = call.getInt("from") ?? 0, n = call.getInt("n") ?? 4000
        let end = min(items.count, from + n)
        let rows = from < end ? Array(items[from..<end]) : []
        call.resolve(["rows": rows, "total": items.count])
    }
}
