import Foundation
import UIKit
import UniformTypeIdentifiers
import Photos
import AVKit
import QuickLook
import QuickLookThumbnailing
import CryptoKit
import Capacitor

/// MES Storage (iPhone / iPad): what an iPhone app is allowed to see, honestly.
///  pick()           = the Files folder picker (On My iPhone, iCloud Drive, other providers). Read-only, kept as a bookmark.
///  scan({ids})      = walks those folders in the background; "progress" events {files, dirs, bytes, path}; resolves {n, errors, limited}.
///                     The id "photos" = the Photos library (asks for permission): every photo and video with its file size. With several
///                     ids every path starts with the folder's name; a folder inside another picked one is skipped (nothing counts twice).
///  thumb({i}), open({i}), hash({i, quick}) = one scanned file (its row number): small picture, show it, its SHA-256 (quick = the first
///                     64 KB: Photos hands its data over from the start, so files do the same and the two can be compared). thumb and hash never download from iCloud.
///  chunk({from, n}) = scanned items as [path, size, mtime ms, isDir] rows.
///  remove({rows, forever}) = delete the rows the person picked. Photos: iOS asks by itself, they go to Recently Deleted (30 days). Files: moved to
///                     the Files app's Recently Deleted; where there is none they come back in noBin, untouched. forever = true deletes files
///                     for good (the page asks first). A file whose size changed since the scan is never deleted.
///  cancel(), list(), forget({id}), space() = the phone's free / total space (the same numbers Settings > General > Storage uses).
///  iOS never lets an app look at other apps' data or the whole phone, so people pick folders (and Photos, with permission).
@objc(DiskScanPlugin)
public class DiskScanPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, QLPreviewControllerDataSource {
    public let identifier = "DiskScanPlugin"
    public let jsName = "DiskScan"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "thumb", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hash", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "space", returnType: CAPPluginReturnPromise)
    ]
    private var pickCall: CAPPluginCall?
    private var items: [[Any]] = []
    private enum Ref { case none, file(URL), asset(String) }
    private var refs: [Ref] = []              // what is behind each row (same index as items)
    private var opened: [URL] = []            // folders kept open for thumb / open / hash until the next scan
    private var previewURL: URL?
    private let reader = DispatchQueue(label: "diskscan.reader", qos: .userInitiated)
    private let small = DispatchQueue(label: "diskscan.small", qos: .utility)
    private var files = 0, dirs = 0, bytes: Int64 = 0, last = Date.distantPast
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
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        if ids.isEmpty { call.reject("no folder"); return }
        if running { call.reject("A scan is already running"); return }
        running = true; cancelFlag = false
        if !ids.contains("photos") { start(call, ids, limited: false); return }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { st in
            if st == .authorized || st == .limited { self.start(call, ids, limited: st == .limited); return }
            self.running = false
            call.reject("Photos access is off. To turn it on: Settings > Apps > MES Storage > Photos.")
        }
    }

    private func start(_ call: CAPPluginCall, _ ids: [String], limited: Bool) {
        DispatchQueue.global(qos: .userInitiated).async {
            defer { self.running = false }
            for u in self.opened { u.stopAccessingSecurityScopedResource() }
            self.opened.removeAll(); self.items.removeAll(); self.refs.removeAll(); self.errors.removeAll()
            self.files = 0; self.dirs = 0; self.bytes = 0; self.last = .distantPast
            let many = ids.count > 1
            var roots: [URL] = [], used = Set<String>()
            for id in ids where id != "photos" {
                var stale = false
                guard let bm = Data(base64Encoded: id), let u = try? URL(resolvingBookmarkData: bm, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else {
                    let msg = "iOS no longer lets this app read that folder. Pick it again."
                    if !many { call.reject(msg); return }
                    self.errors.append(["A folder you picked before", msg]); continue
                }
                if u.startAccessingSecurityScopedResource() { self.opened.append(u) }
                roots.append(u)
            }
            func unique(_ n: String) -> String { var s = n, k = 2; while !used.insert(s).inserted { s = "\(n) (\(k))"; k += 1 }; return s }
            if ids.contains("photos") {
                var pre = ""
                if many { pre = unique("Photos library"); self.add([pre, 0, 0, true], .none); pre += "/" }
                self.walkPhotos(pre)
            }
            let paths = roots.map { $0.standardizedFileURL.path }
            for (k, r) in roots.enumerated() where !self.cancelFlag {
                if paths.enumerated().contains(where: { $0.offset != k && (paths[k].hasPrefix($0.element + "/") || ($0.element == paths[k] && $0.offset < k)) }) { continue }
                var pre = ""
                if many { pre = unique(r.lastPathComponent); self.add([pre, 0, 0, true], .none); pre += "/" }
                self.walk(r, pre)
            }
            call.resolve(["n": self.items.count, "cancelled": self.cancelFlag, "errors": self.errors, "limited": limited])
        }
    }

    private func add(_ row: [Any], _ ref: Ref) { items.append(row); refs.append(ref) }

    private func tick(_ path: String) {
        if Date().timeIntervalSince(last) > 0.25 {
            last = Date()
            notifyListeners("progress", data: ["files": files, "dirs": dirs, "bytes": bytes, "path": path])
        }
    }

    /// Every photo and video in the library, as <kind>/<year>/<file name>. The size is all of an item's parts together (original, edited
    /// version, the clip of a Live Photo): what it takes in full. With "Optimize iPhone Storage" the original may be only in iCloud.
    private func walkPhotos(_ pre: String) {
        let o = PHFetchOptions(); o.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        let all = PHAsset.fetchAssets(with: o)
        var used = Set<String>(), noSize = 0
        let cal = Calendar.current
        for n in 0..<all.count {
            if cancelFlag { return }
            autoreleasepool {
                let a = all.object(at: n), res = PHAssetResource.assetResources(for: a)
                var size: Int64 = 0
                for r in res where r.responds(to: NSSelectorFromString("fileSize")) { size += (r.value(forKey: "fileSize") as? NSNumber)?.int64Value ?? 0 }
                if size == 0 { noSize += 1 }
                let kind = a.mediaType == .video ? "Videos" : a.mediaSubtypes.contains(.photoScreenshot) ? "Screenshots" : a.mediaSubtypes.contains(.photoLive) ? "Live Photos" : a.mediaType == .image ? "Photos" : "Other"
                let main = res.first { $0.type == .video || $0.type == .photo } ?? res.first
                let year = a.creationDate.map { String(cal.component(.year, from: $0)) } ?? "No date"
                let name = (main?.originalFilename ?? "Untitled").replacingOccurrences(of: "/", with: "-")
                for d in [pre + kind, pre + kind + "/" + year] where used.insert(d).inserted { dirs += 1; add([d, 0, 0, true], .none) }
                let path = pre + kind + "/" + year + "/" + name
                files += 1; bytes += size
                add([path, size, (a.creationDate?.timeIntervalSince1970 ?? 0) * 1000, false], .asset(a.localIdentifier))
                tick(path)
            }
        }
        if noSize > 0 { errors.append([pre + "Photos library", "iOS gave no size for \(noSize) item\(noSize == 1 ? "" : "s"), counted as 0"]) }
    }

    private func walk(_ root: URL, _ pre: String) {
        let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .totalFileSizeKey, .contentModificationDateKey, .isSymbolicLinkKey]
        let base = root.standardizedFileURL.path
        let en = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys, options: [], errorHandler: { url, err in
            self.errors.append([pre + self.rel(url, base), "Could not read this (" + (err as NSError).localizedDescription + ")"]); return true
        })
        while let obj = en?.nextObject() {
            if cancelFlag { break }
            guard let url = obj as? URL else { continue }
            let path = pre + rel(url, base)
            let v = try? url.resourceValues(forKeys: Set(keys))
            let mt = (v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000
            if v?.isSymbolicLink == true { add([path, 0, mt, false], .none); continue }
            if v?.isDirectory == true {
                dirs += 1; add([path, 0, mt, true], .none)
                if (en?.level ?? 0) >= 64 { en?.skipDescendants(); errors.append([path, "Too deep: skipped"]) }
            } else {
                let sz = Int64(v?.fileSize ?? v?.totalFileSize ?? 0)
                files += 1; bytes += sz; add([path, sz, mt, false], .file(url))
            }
            tick(path)
        }
    }

    // MARK: one file, only when the person asks
    private func ref(_ call: CAPPluginCall) -> Ref? {
        let i = call.getInt("i") ?? -1
        if running || i < 0 || i >= refs.count { call.reject("That file is not in the last scan"); return nil }
        if case .none = refs[i] { call.reject("That can't be opened"); return nil }
        return refs[i]
    }
    private func asset(_ id: String) -> PHAsset? { PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject }
    /// iCloud Drive files that are not on the phone: reading them would download them.
    private func onlyInCloud(_ u: URL) -> Bool {
        guard let v = try? u.resourceValues(forKeys: [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey]), v.isUbiquitousItem == true else { return false }
        return v.ubiquitousItemDownloadingStatus == .notDownloaded
    }

    @objc func thumb(_ call: CAPPluginCall) {
        guard let r = ref(call) else { return }
        let px = CGFloat(call.getInt("px") ?? 160)
        func done(_ im: UIImage?) {
            if let d = im?.jpegData(compressionQuality: 0.8) { call.resolve(["data": "data:image/jpeg;base64," + d.base64EncodedString()]) } else { call.resolve([:]) }
        }
        small.async {
            switch r {
            case .asset(let id):
                guard let a = self.asset(id) else { done(nil); return }
                let o = PHImageRequestOptions(); o.isNetworkAccessAllowed = false; o.isSynchronous = true; o.deliveryMode = .highQualityFormat; o.resizeMode = .fast
                PHImageManager.default().requestImage(for: a, targetSize: CGSize(width: px, height: px), contentMode: .aspectFill, options: o) { im, _ in done(im) }
            case .file(let u):
                if self.onlyInCloud(u) { done(nil); return }
                let q = QLThumbnailGenerator.Request(fileAt: u, size: CGSize(width: px, height: px), scale: 1, representationTypes: .thumbnail)
                QLThumbnailGenerator.shared.generateBestRepresentation(for: q) { t, _ in done(t?.uiImage) }
            case .none: done(nil)
            }
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        let rows = (call.getArray("rows") ?? []).compactMap { ($0 as? NSNumber)?.intValue }, forever = call.getBool("forever") ?? false
        if running || rows.isEmpty { call.reject("Nothing to delete"); return }
        reader.async {
            var done: [Int] = [], noBin: [Int] = [], failed: [[Any]] = [], assets: [Int: PHAsset] = [:]
            for i in rows {
                guard i >= 0, i < self.refs.count else { failed.append([i, "Not in the last scan"]); continue }
                switch self.refs[i] {
                case .none: failed.append([i, "That can't be deleted"])
                case .asset(let id):
                    if let a = self.asset(id) { assets[i] = a } else { failed.append([i, "It is no longer in Photos"]) }
                case .file(let u):
                    var fresh = u; fresh.removeAllCachedResourceValues()
                    guard let v = try? fresh.resourceValues(forKeys: [.fileSizeKey]) else { failed.append([i, "It is no longer there"]); continue }
                    if Int64(v.fileSize ?? 0) != (self.items[i][1] as? NSNumber)?.int64Value { failed.append([i, "It changed since the scan: scan again first"]); continue }
                    var cerr: NSError?, err: Error?
                    if forever {
                        NSFileCoordinator().coordinate(writingItemAt: u, options: .forDeleting, error: &cerr) { w in
                            do { try FileManager.default.removeItem(at: w) } catch let e { err = e }
                        }
                    } else {      // trashItem coordinates by itself: inside our own coordinate() it waits for us for ever
                        do { try FileManager.default.trashItem(at: u, resultingItemURL: nil) } catch let e { err = e }
                    }
                    if cerr == nil && err == nil { done.append(i) }
                    else if !forever && ((err as? CocoaError)?.code == .featureUnsupported || (err as? CocoaError)?.code == .fileWriteNoPermission) { noBin.append(i) }
                    else { failed.append([i, ((err ?? cerr)! as NSError).localizedDescription]) }
                }
            }
            if assets.isEmpty { call.resolve(["done": done, "noBin": noBin, "failed": failed]); return }
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(Array(assets.values) as NSArray) }) { ok, err in
                if ok { done += assets.keys }
                else if (err as? PHPhotosError)?.code == .userCancelled { call.resolve(["done": done, "noBin": noBin, "failed": failed, "cancelled": true]); return }
                else { failed += assets.keys.map { [$0, err?.localizedDescription ?? "Photos did not delete it"] } }
                call.resolve(["done": done, "noBin": noBin, "failed": failed])
            }
        }
    }

    public func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }
    public func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { (previewURL ?? URL(fileURLWithPath: "/")) as NSURL }

    @objc func open(_ call: CAPPluginCall) {
        guard let r = ref(call) else { return }
        DispatchQueue.main.async {
            guard let top = self.bridge?.viewController else { call.reject("Could not open that file"); return }
            switch r {
            case .file(let u):
                self.previewURL = u
                let q = QLPreviewController(); q.dataSource = self
                top.present(q, animated: true) { call.resolve() }
            case .asset(let id):
                guard let a = self.asset(id) else { call.reject("That item is no longer in Photos"); return }
                if a.mediaType == .video {
                    let o = PHVideoRequestOptions(); o.isNetworkAccessAllowed = true; o.deliveryMode = .automatic
                    PHImageManager.default().requestPlayerItem(forVideo: a, options: o) { item, _ in
                        DispatchQueue.main.async {
                            guard let item = item else { call.reject("Could not open that video"); return }
                            let p = AVPlayerViewController(); p.player = AVPlayer(playerItem: item)
                            top.present(p, animated: true) { p.player?.play(); call.resolve() }
                        }
                    }
                } else {
                    let o = PHImageRequestOptions(); o.isNetworkAccessAllowed = true; o.deliveryMode = .highQualityFormat
                    PHImageManager.default().requestImage(for: a, targetSize: CGSize(width: 2400, height: 2400), contentMode: .aspectFit, options: o) { im, _ in
                        DispatchQueue.main.async {
                            guard let im = im else { call.reject("Could not open that photo"); return }
                            top.present(UINavigationController(rootViewController: PhotoViewController(im)), animated: true) { call.resolve() }
                        }
                    }
                }
            case .none: call.reject("That can't be opened")
            }
        }
    }

    @objc func hash(_ call: CAPPluginCall) {
        guard let r = ref(call) else { return }
        let quick = call.getBool("quick") ?? false
        func hex(_ d: SHA256.Digest) -> String { d.map { String(format: "%02x", $0) }.joined() }
        reader.async {
            switch r {
            case .file(let u):
                if self.onlyInCloud(u) { call.reject("Only in iCloud"); return }
                do {
                    let f = try FileHandle(forReadingFrom: u); defer { try? f.close() }
                    let size = Int64(try f.seekToEnd())
                    var h = SHA256()
                    func part(_ at: Int64, _ len: Int64) throws {
                        try f.seek(toOffset: UInt64(at)); var left = len
                        while left > 0 {
                            let n: Int = try autoreleasepool {
                                guard let d = try f.read(upToCount: Int(min(left, 1 << 20))), !d.isEmpty else { throw CocoaError(.fileReadUnknown) }
                                h.update(data: d); return d.count
                            }
                            left -= Int64(n)
                        }
                    }
                    try part(0, quick ? min(size, 65536) : size)
                    call.resolve(["hash": hex(h.finalize())])
                } catch { call.reject("Could not read that file") }
            case .asset(let id):
                guard let a = self.asset(id), let res = PHAssetResource.assetResources(for: a).first(where: { $0.type == .video || $0.type == .photo }) else { call.reject("Could not read that item"); return }
                let o = PHAssetResourceRequestOptions(); o.isNetworkAccessAllowed = false
                let m = PHAssetResourceManager.default(), sem = DispatchSemaphore(value: 0)
                var h = SHA256(), got = 0, finished = false, req: PHAssetResourceDataRequestID = 0
                req = m.requestData(for: res, options: o, dataReceivedHandler: { d in
                    if finished { return }
                    if quick {
                        h.update(data: d.prefix(65536 - got)); got += min(d.count, 65536 - got)
                        if got >= 65536 { finished = true; call.resolve(["hash": hex(h.finalize())]); sem.signal() }
                    } else { h.update(data: d) }
                }, completionHandler: { err in
                    if finished { return }
                    finished = true
                    if err != nil { call.reject("Only in iCloud") } else { call.resolve(["hash": hex(h.finalize())]) }
                    sem.signal()
                })
                sem.wait()
                if quick { m.cancelDataRequest(req) }
            case .none: call.reject("That can't be read")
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

/// One photo, full screen, pinch to zoom.
final class PhotoViewController: UIViewController, UIScrollViewDelegate {
    private let iv: UIImageView
    init(_ im: UIImage) { iv = UIImageView(image: im); super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("not used") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let s = UIScrollView(frame: view.bounds); s.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        s.maximumZoomScale = 5; s.delegate = self
        iv.frame = s.bounds; iv.autoresizingMask = [.flexibleWidth, .flexibleHeight]; iv.contentMode = .scaleAspectFit
        s.addSubview(iv); view.addSubview(s)
        navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    }
    func viewForZooming(in scrollView: UIScrollView) -> UIView? { iv }
}
