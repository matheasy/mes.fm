import Foundation
import UIKit
import LocalAuthentication
import Security
import Capacitor

/// MES Keys only (source: keys-app/native/, copied in by build-www.py).
///  bioInfo() {ok, name}; bioSave({id, key}), bioGet({id}) {key}, bioHas({id}) {has}, bioRemove({id}):
///    a random key (base64) in the keychain of this device, readable only after Face ID / Touch ID, gone when the enrolled faces or fingers change
///  clip({text, secs}): copies for this device only (not to the Mac through Handoff); iOS itself drops it after secs
///  wipe(): deletes the temporary copies of files that were opened, saved or printed
///  A cover hides the app in the app switcher and while the screen is recorded or mirrored.
@objc(KeysPlugin)
public class KeysPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeysPlugin"
    public let jsName = "MESKeys"
    public let pluginMethods: [CAPPluginMethod] = ["bioInfo", "bioSave", "bioGet", "bioHas", "bioRemove", "clip", "wipe"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private let service = "fm.mes.keys.unlock"
    private var cover: UIView?

    override public func load() {
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.show(true) }
        nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.show(UIScreen.main.isCaptured) }
        nc.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.show(UIScreen.main.isCaptured) }
        DispatchQueue.main.async { if UIScreen.main.isCaptured { self.show(true) } }
        clean(olderThan: 60)   // left over from an earlier run; not what was opened with the app just now, which can already be there
    }

    private func show(_ on: Bool) {
        cover?.removeFromSuperview(); cover = nil
        guard on, let w = bridge?.viewController?.view.window else { return }
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-nocover") { return }
        #endif
        let v = UIView(frame: w.bounds); v.autoresizingMask = [.flexibleWidth, .flexibleHeight]; v.backgroundColor = UIColor(red: 11/255, green: 91/255, blue: 47/255, alpha: 1)
        let l = UILabel(frame: v.bounds.insetBy(dx: 30, dy: 0)); l.autoresizingMask = v.autoresizingMask; l.numberOfLines = 0; l.textAlignment = .center; l.textColor = .white; l.font = .boldSystemFont(ofSize: 20)
        l.text = UIScreen.main.isCaptured ? "MES Keys\n\nHidden while the screen is recorded or shown on another screen." : "MES Keys"
        v.addSubview(l); w.addSubview(v); cover = v
    }

    private func query(_ id: String) -> [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: id] }

    @objc func bioInfo(_ call: CAPPluginCall) {
        let c = LAContext(); var e: NSError?
        let ok = c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &e)
        call.resolve(["ok": ok, "name": c.biometryType == .faceID ? "Face ID" : "Touch ID"])
    }

    @objc func bioSave(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let d = Data(base64Encoded: call.getString("key") ?? ""), d.count == 32 else { call.reject("bad key"); return }
        var err: Unmanaged<CFError>?
        guard let ac = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, &err) else { call.reject("This device can't store the key safely."); return }
        SecItemDelete(query(id) as CFDictionary)
        var q = query(id); q[kSecAttrAccessControl as String] = ac; q[kSecValueData as String] = d
        let st = SecItemAdd(q as CFDictionary, nil)
        if st == errSecSuccess { call.resolve() } else { call.reject("Could not store the key (\(st)). Is a passcode set on this device?") }
    }

    @objc func bioGet(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("no id"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            // ask first, then read with the same permission. The keychain asks by itself too, but the simulator does not enforce that
            let c = LAContext(); c.localizedFallbackTitle = ""
            c.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Open your vault") { ok, err in
                if !ok {
                    let k = (err as? LAError)?.code
                    if k == .biometryNotEnrolled || k == .biometryNotAvailable || k == .passcodeNotSet { call.resolve(["gone": true]) }
                    else if k == .biometryLockout { call.reject("Too many tries. Type the password.") }
                    else { call.resolve(["cancel": true]) }
                    return
                }
                var q = self.query(id); q[kSecReturnData as String] = true; q[kSecUseAuthenticationContext as String] = c
                var out: CFTypeRef?
                let st = SecItemCopyMatching(q as CFDictionary, &out)
                if st == errSecSuccess, let d = out as? Data { call.resolve(["key": d.base64EncodedString()]) }
                else if st == errSecUserCanceled || st == errSecAuthFailed { call.resolve(["cancel": true]) }
                else { call.resolve(["gone": true]) }
            }
        }
    }

    @objc func bioHas(_ call: CAPPluginCall) {
        let c = LAContext(); c.interactionNotAllowed = true
        var q = query(call.getString("id") ?? ""); q[kSecUseAuthenticationContext as String] = c
        let st = SecItemCopyMatching(q as CFDictionary, nil)
        call.resolve(["has": st == errSecSuccess || st == errSecInteractionNotAllowed])
    }

    @objc func bioRemove(_ call: CAPPluginCall) { SecItemDelete(query(call.getString("id") ?? "") as CFDictionary); call.resolve() }

    @objc func clip(_ call: CAPPluginCall) {
        let t = call.getString("text") ?? "", s = call.getDouble("secs") ?? 0
        DispatchQueue.main.async {
            if t.isEmpty { UIPasteboard.general.items = [] }
            else {
                var o: [UIPasteboard.OptionsKey: Any] = [.localOnly: true]
                if s > 0 { o[.expirationDate] = Date().addingTimeInterval(s) }
                UIPasteboard.general.setItems([["public.utf8-plain-text": t]], options: o)
            }
            call.resolve()
        }
    }

    private func clean(olderThan age: TimeInterval = 0) {
        let fm = FileManager.default
        for d in ["in", "out"] {
            let dir = fm.temporaryDirectory.appendingPathComponent(d)
            for u in (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] {
                let at = (try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                if -at.timeIntervalSinceNow >= age { try? fm.removeItem(at: u) }
            }
        }
    }
    @objc func wipe(_ call: CAPPluginCall) { clean(); call.resolve() }
}
