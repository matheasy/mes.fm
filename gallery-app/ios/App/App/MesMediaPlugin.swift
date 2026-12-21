import Foundation
import UIKit
import Photos
import PhotosUI
import AVFoundation
import ImageIO
import SafariServices
import UniformTypeIdentifiers
import Capacitor

/// The iPhone's photos and videos for MES Gallery (PhotoKit): access, list (parts, newest first), meta (file name, size, camera read from the first
/// bytes of the original), thumb, file (a path the page can show or play), trash (iOS asks; Recently Deleted keeps them), share, openWith, browse, and
/// files other apps opened with MES Gallery. Nothing leaves the phone; a photo that is only in iCloud is fetched by iOS when it is opened.
/// An id is the asset's local identifier, or "file:<path>" for an opened file.
@objc(MesMediaPlugin)
public class MesMediaPlugin: CAPPlugin, CAPBridgedPlugin, PHPhotoLibraryChangeObserver {
    public let identifier = "MesMediaPlugin"
    public let jsName = "MesMedia"
    public let pluginMethods: [CAPPluginMethod] = ["access", "pickMore", "settings", "list", "meta", "thumb", "file", "trash", "share", "openWith", "browse", "takeOpened"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private let work = DispatchQueue(label: "fm.mes.gallery.media", qos: .userInitiated, attributes: .concurrent)
    private let gate = DispatchQueue(label: "fm.mes.gallery.gate")
    private var all: PHFetchResult<PHAsset>?, albums: [String: String] = [:], selfies = Set<String>()
    private var held: [String: AVAsset] = [:], temps: [URL] = [], quietUntil = Date.distantPast, dirty = false, watching = false

    override public func load() {
        NotificationCenter.default.addObserver(forName: OpenedFiles.note, object: nil, queue: .main) { [weak self] _ in self?.notifyListeners("opened", data: [:]) }
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in guard let s = self, s.dirty else { return }; s.dirty = false; s.notifyListeners("changed", data: [:]) }
        try? FileManager.default.removeItem(at: Self.tempDir)
    }
    private static let tempDir = FileManager.default.temporaryDirectory.appendingPathComponent("view", isDirectory: true)

    public func photoLibraryDidChange(_ change: PHChange) {
        gate.sync {
            guard let a = all, let d = change.changeDetails(for: a) else { return }
            all = d.fetchResultAfterChanges
            if d.hasIncrementalChanges && d.removedIndexes?.isEmpty != false && d.insertedIndexes?.isEmpty != false { return }   // a heart or an edit: the list stays
            if Date() > quietUntil { dirty = true }
        }
    }

    // MARK: access
    private func state(_ s: PHAuthorizationStatus) -> String { switch s { case .authorized: return "all"; case .limited: return "some"; case .notDetermined: return "ask"; default: return "denied" } }
    @objc func access(_ call: CAPPluginCall) {
        let now = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        if call.getBool("ask") != true || now != .notDetermined { call.resolve(["state": state(now)]); return }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { s in call.resolve(["state": self.state(s)]) }
    }
    @objc func pickMore(_ call: CAPPluginCall) {
        DispatchQueue.main.async { guard let vc = self.bridge?.viewController else { call.resolve(); return }; PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: vc) { _ in call.resolve() } }
    }
    @objc func settings(_ call: CAPPluginCall) { DispatchQueue.main.async { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }; self.dirty = true; call.resolve() } }

    // MARK: the list
    @objc func list(_ call: CAPPluginCall) {
        let from = call.getInt("from") ?? 0, count = call.getInt("count") ?? 2000
        work.async {
            if !self.watching { self.watching = true; PHPhotoLibrary.shared().register(self) }
            if from == 0 {
                let o = PHFetchOptions(); o.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]; o.predicate = NSPredicate(format: "mediaType == %d OR mediaType == %d", PHAssetMediaType.image.rawValue, PHAssetMediaType.video.rawValue)
                let r = PHAsset.fetchAssets(with: o); var al: [String: String] = [:], sf = Set<String>()
                PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil).enumerateObjects { c, _, _ in guard let t = c.localizedTitle else { return }; PHAsset.fetchAssets(in: c, options: nil).enumerateObjects { a, _, _ in if al[a.localIdentifier] == nil { al[a.localIdentifier] = t } } }
                PHAssetCollection.fetchAssetCollections(with: .smartAlbum, subtype: .smartAlbumSelfPortraits, options: nil).enumerateObjects { c, _, _ in PHAsset.fetchAssets(in: c, options: nil).enumerateObjects { a, _, _ in sf.insert(a.localIdentifier) } }
                self.gate.sync { self.all = r; self.albums = al; self.selfies = sf }
            }
            let (r, al, sf) = self.gate.sync { (self.all, self.albums, self.selfies) }
            guard let list = r else { call.resolve(["items": [], "total": 0]); return }
            var items: [[String: Any]] = []
            if from < list.count { list.enumerateObjects(at: IndexSet(from..<min(list.count, from + count)), options: []) { a, _, _ in
                var o: [String: Any] = ["id": a.localIdentifier, "rkey": a.localIdentifier, "kind": a.mediaType == .video ? "video" : "image", "w": a.pixelWidth, "h": a.pixelHeight, "dur": a.duration, "fav": a.isFavorite, "folder": al[a.localIdentifier] ?? ""]
                if let d = a.creationDate { o["taken"] = Int(d.timeIntervalSince1970 * 1000) }; if let d = a.modificationDate { o["mtime"] = Int(d.timeIntervalSince1970 * 1000) }
                if let l = a.location?.coordinate, l.latitude != 0 || l.longitude != 0 { o["lat"] = l.latitude; o["lon"] = l.longitude }
                if a.mediaSubtypes.contains(.photoScreenshot) { o["shot"] = true }; if sf.contains(a.localIdentifier) { o["front"] = 1 }
                items.append(o)
            } }
            call.resolve(["items": items, "total": list.count])
        }
    }
    private func asset(_ id: String) -> PHAsset? { PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject }
    private func opened(_ id: String) -> URL? { id.hasPrefix("file:") ? URL(fileURLWithPath: String(id.dropFirst(5))) : nil }

    // MARK: details
    @objc func meta(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        work.async {
            var out: [String: Any] = [:]; let lock = NSLock()
            DispatchQueue.concurrentPerform(iterations: ids.count) { i in let m = self.one(ids[i]); lock.lock(); out[ids[i]] = m; lock.unlock() }
            call.resolve(["items": out])
        }
    }
    private func one(_ id: String) -> [String: Any] {
        var o: [String: Any] = [:]
        if let u = opened(id) {
            if let s = CGImageSourceCreateWithURL(u as CFURL, nil), CGImageSourceGetCount(s) > 0 { props(s, &o, true) } else { let v = AVURLAsset(url: u); if let t = v.tracks(withMediaType: .video).first { let z = t.naturalSize.applying(t.preferredTransform); o["w"] = Int(abs(z.width)); o["h"] = Int(abs(z.height)) }; o["dur"] = v.duration.seconds.isFinite ? v.duration.seconds : 0 }
            return o
        }
        guard let a = asset(id) else { return o }
        let rs = PHAssetResource.assetResources(for: a); guard let r = rs.first(where: { $0.type == .photo || $0.type == .video || $0.type == .fullSizePhoto }) ?? rs.first else { return o }
        o["name"] = r.originalFilename; o["w"] = a.pixelWidth; o["h"] = a.pixelHeight
        if r.responds(to: NSSelectorFromString("fileSize")), let n = r.value(forKey: "fileSize") as? NSNumber { o["size"] = n.int64Value }
        if a.mediaType == .image && !a.mediaSubtypes.contains(.photoScreenshot) {   // the camera's name: the first piece of the original is enough
            let q = PHAssetResourceRequestOptions(); q.isNetworkAccessAllowed = false; let sem = DispatchSemaphore(value: 0); var d = Data(), ended = false; let lock = NSLock(); var rid = PHInvalidAssetResourceDataRequestID
            func stop() { lock.lock(); let first = !ended; ended = true; lock.unlock(); if first { sem.signal() } }
            rid = PHAssetResourceManager.default().requestData(for: r, options: q, dataReceivedHandler: { p in lock.lock(); let on = !ended; if on { d.append(p) }; let n = d.count; lock.unlock(); if on && n > 131072 { stop() } }, completionHandler: { _ in stop() })
            _ = sem.wait(timeout: .now() + 3); stop(); PHAssetResourceManager.default().cancelDataRequest(rid)
            lock.lock(); let got = d; lock.unlock()
            if !got.isEmpty { let s = CGImageSourceCreateIncremental(nil); CGImageSourceUpdateData(s, got as CFData, false); props(s, &o, false) }
        }
        return o
    }
    private func props(_ s: CGImageSource, _ o: inout [String: Any], _ full: Bool) {
        guard let p = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [String: Any] else { return }
        let t = p[kCGImagePropertyTIFFDictionary as String] as? [String: Any], e = p[kCGImagePropertyExifDictionary as String] as? [String: Any], g = p[kCGImagePropertyGPSDictionary as String] as? [String: Any]
        let mk = (t?[kCGImagePropertyTIFFMake as String] as? String ?? "").trimmingCharacters(in: .whitespaces), mo = (t?[kCGImagePropertyTIFFModel as String] as? String ?? "").trimmingCharacters(in: .whitespaces)
        let cam = (mo.lowercased().hasPrefix((mk.lowercased().split(separator: " ").first.map(String.init)) ?? "\u{1}") ? mo : mk + " " + mo).trimmingCharacters(in: .whitespaces); if !cam.isEmpty { o["cam"] = cam }
        if let d = t?[kCGImagePropertyTIFFImageDescription as String] as? String, d.count > 2 { o["desc"] = d }
        if full {
            if let w = p[kCGImagePropertyPixelWidth as String] as? Int, let h = p[kCGImagePropertyPixelHeight as String] as? Int { let turn = (p[kCGImagePropertyOrientation as String] as? Int ?? 1) >= 5; o["w"] = turn ? h : w; o["h"] = turn ? w : h }
            if let la = g?[kCGImagePropertyGPSLatitude as String] as? Double, let lo = g?[kCGImagePropertyGPSLongitude as String] as? Double { o["lat"] = (g?[kCGImagePropertyGPSLatitudeRef as String] as? String) == "S" ? -la : la; o["lon"] = (g?[kCGImagePropertyGPSLongitudeRef as String] as? String) == "W" ? -lo : lo }
            if let ds = e?[kCGImagePropertyExifDateTimeOriginal as String] as? String { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy:MM:dd HH:mm:ss"; if let d = f.date(from: ds) { o["taken"] = Int(d.timeIntervalSince1970 * 1000) } }
        }
    }

    // MARK: pictures
    @objc func thumb(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("no id"); return }; let px = CGFloat(call.getInt("px") ?? 512)
        func send(_ im: UIImage?) { guard let i = im, let d = i.jpegData(compressionQuality: 0.82) else { call.resolve([:]); return }; call.resolve(["data": d.base64EncodedString(), "w": Int(i.size.width * i.scale), "h": Int(i.size.height * i.scale)]) }
        work.async {
            if let u = self.opened(id) {
                if let s = CGImageSourceCreateWithURL(u as CFURL, nil), let c = CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: px] as CFDictionary) { send(UIImage(cgImage: c)); return }
                let g = AVAssetImageGenerator(asset: AVURLAsset(url: u)); g.appliesPreferredTrackTransform = true; g.maximumSize = CGSize(width: px, height: px); send((try? g.copyCGImage(at: CMTime(seconds: 1, preferredTimescale: 600), actualTime: nil)).map { UIImage(cgImage: $0) }); return
            }
            guard let a = self.asset(id) else { call.resolve([:]); return }
            let o = PHImageRequestOptions(); o.deliveryMode = .highQualityFormat; o.resizeMode = .fast; o.isNetworkAccessAllowed = true
            PHImageManager.default().requestImage(for: a, targetSize: CGSize(width: px, height: px), contentMode: .aspectFit, options: o) { im, info in if (info?[PHImageResultIsDegradedKey] as? Bool) == true { return }; self.work.async { send(im) } }
        }
    }
    private func temp(_ ext: String) -> URL {
        try? FileManager.default.createDirectory(at: Self.tempDir, withIntermediateDirectories: true); let u = Self.tempDir.appendingPathComponent(UUID().uuidString + "." + ext)
        gate.sync { temps.append(u); while temps.count > 6 { try? FileManager.default.removeItem(at: temps.removeFirst()) } }; return u
    }
    /// a path the page can show: pictures are written to a temporary file, videos play from where Photos keeps them
    @objc func file(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("no id"); return }
        if let u = opened(id) { call.resolve(["path": u.path]); return }
        work.async {
            guard let a = self.asset(id) else { call.reject("This photo is not on the phone any more."); return }
            if a.mediaType == .video {
                let o = PHVideoRequestOptions(); o.isNetworkAccessAllowed = true; o.deliveryMode = .highQualityFormat; o.version = .current
                PHImageManager.default().requestAVAsset(forVideo: a, options: o) { v, _, _ in
                    if let x = v as? AVURLAsset, let h = try? FileHandle(forReadingFrom: x.url) { try? h.close(); self.gate.sync { if self.held.count > 40 { self.held.removeAll() }; self.held[id] = x }; call.resolve(["path": x.url.path]); return }
                    let rs = PHAssetResource.assetResources(for: a); guard let r = rs.first(where: { $0.type == .fullSizeVideo }) ?? rs.first(where: { $0.type == .video }) else { call.reject("iOS did not hand over this video."); return }
                    let u = self.temp((r.originalFilename as NSString).pathExtension.lowercased()), q = PHAssetResourceRequestOptions(); q.isNetworkAccessAllowed = true
                    PHAssetResourceManager.default().writeData(for: r, toFile: u, options: q) { e in if let e = e { call.reject(e.localizedDescription) } else { call.resolve(["path": u.path]) } }
                }
                return
            }
            let o = PHImageRequestOptions(); o.isNetworkAccessAllowed = true; o.version = .current; o.deliveryMode = .highQualityFormat
            PHImageManager.default().requestImageDataAndOrientation(for: a, options: o) { d, uti, _, info in
                guard let d = d else { call.reject((info?[PHImageErrorKey] as? NSError)?.localizedDescription ?? "iOS did not hand over this photo."); return }
                let t = uti.flatMap { UTType($0) }, plain = t.map { x in [UTType.jpeg, .png, .gif, .heic, .webP].contains { x.conforms(to: $0) } } ?? false
                let u = self.temp(plain ? (t?.preferredFilenameExtension ?? "jpg") : "jpg")
                do { if plain { try d.write(to: u) } else { guard let j = UIImage(data: d)?.jpegData(compressionQuality: 0.92) else { call.reject("This picture format can't be shown."); return }; try j.write(to: u) }; call.resolve(["path": u.path]) } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    // MARK: bin, share, links
    private func ids(_ call: CAPPluginCall) -> [String] { (call.getArray("ids") ?? []).compactMap { $0 as? String } }
    @objc func trash(_ call: CAPPluginCall) {
        let l = ids(call), r = PHAsset.fetchAssets(withLocalIdentifiers: l, options: nil); if r.count == 0 { call.reject("this file belongs to another app"); return }
        gate.sync { quietUntil = Date().addingTimeInterval(120) }
        PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(r) }) { ok, _ in self.gate.sync { self.quietUntil = Date().addingTimeInterval(3) }; call.resolve(["gone": ok ? l : []]) }
    }
    private func paths(_ l: [String], _ done: @escaping ([URL]) -> Void) {
        var out: [URL?] = Array(repeating: nil, count: l.count); let g = DispatchGroup(), lock = NSLock()
        for (i, id) in l.enumerated() {
            if let u = opened(id) { out[i] = u; continue }
            guard let a = asset(id) else { continue }; let rs = PHAssetResource.assetResources(for: a); guard let r = rs.first(where: { $0.type == .fullSizePhoto || $0.type == .fullSizeVideo }) ?? rs.first(where: { $0.type == .photo || $0.type == .video }) else { continue }
            let d = FileManager.default.temporaryDirectory.appendingPathComponent("share/" + UUID().uuidString, isDirectory: true); try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
            let u = d.appendingPathComponent(r.originalFilename), q = PHAssetResourceRequestOptions(); q.isNetworkAccessAllowed = true; g.enter()
            PHAssetResourceManager.default().writeData(for: r, toFile: u, options: q) { e in if e == nil { lock.lock(); out[i] = u; lock.unlock() }; g.leave() }
        }
        g.notify(queue: .main) { done(out.compactMap { $0 }) }
    }
    private func sheet(_ call: CAPPluginCall, _ l: [String]) {
        try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent("share"))
        work.async { self.paths(l) { us in
            guard let vc = self.bridge?.viewController, !us.isEmpty else { call.reject("nothing to share"); return }
            let av = UIActivityViewController(activityItems: us, applicationActivities: nil); if let p = av.popoverPresentationController { p.sourceView = vc.view; p.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1) }
            vc.present(av, animated: true); call.resolve()
        } }
    }
    @objc func share(_ call: CAPPluginCall) { sheet(call, ids(call)) }
    @objc func openWith(_ call: CAPPluginCall) { sheet(call, [call.getString("id") ?? ""]) }
    @objc func browse(_ call: CAPPluginCall) {
        guard let u = URL(string: call.getString("url") ?? ""), u.scheme == "https" || u.scheme == "http" else { call.reject("not a web address"); return }
        DispatchQueue.main.async { self.bridge?.viewController?.present(SFSafariViewController(url: u), animated: true); call.resolve() }
    }

    @objc func takeOpened(_ call: CAPPluginCall) {
        let items: [[String: Any]] = OpenedFiles.take().map { u in
            let v = (try? u.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey, .contentTypeKey])), t = v?.contentType ?? UTType(filenameExtension: u.pathExtension)
            return ["id": "file:" + u.path, "path": u.path, "name": u.lastPathComponent, "kind": t?.conforms(to: .movie) == true ? "video" : t?.conforms(to: .audio) == true ? "audio" : "image", "size": v?.fileSize ?? 0, "mtime": Int((v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000)]
        }
        call.resolve(["items": items, "at": 0, "name": "Opened"])
    }
}

/// Files other apps opened in MES Gallery, waiting for the page to ask for them. They are read where they are (no copy, so a long video opens at once);
/// iOS's permission for each is held while the app runs. Files from elsewhere without that permission are copied.
enum OpenedFiles {
    static let note = Notification.Name("MESOpenedFiles")
    private static var queue: [URL] = []
    static func add(_ urls: [URL]) {
        var added = false; let fm = FileManager.default
        for u in urls where u.isFileURL {
            _ = u.startAccessingSecurityScopedResource()
            if fm.isReadableFile(atPath: u.path) { queue.append(u); added = true; continue }
            let d = fm.temporaryDirectory.appendingPathComponent("in/" + UUID().uuidString, isDirectory: true); try? fm.createDirectory(at: d, withIntermediateDirectories: true); let to = d.appendingPathComponent(u.lastPathComponent)
            var err: NSError?; NSFileCoordinator().coordinate(readingItemAt: u, options: [], error: &err) { v in if (try? fm.copyItem(at: v, to: to)) != nil { queue.append(to); added = true } }
        }
        if added { NotificationCenter.default.post(name: note, object: nil) }
    }
    static func take() -> [URL] { let q = queue; queue = []; return q }
}
