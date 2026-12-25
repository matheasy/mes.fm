import Foundation
import Security

/// The app and its widget share one small text (place, units, last forecast) through the keychain group of this app: it needs no App Group in the developer account.
enum WxStore {
    private static func query() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "fm.mes.weather.widget", kSecAttrAccount as String: "place"]
    }
    @discardableResult static func save(_ json: String) -> Bool {
        let d = Data(json.utf8), up: [String: Any] = [kSecValueData as String: d]
        let s = SecItemUpdate(query() as CFDictionary, up as CFDictionary)
        if s == errSecSuccess { return true }
        var q = query(); q[kSecValueData as String] = d; q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }
    static func load() -> [String: Any]? {
        var q = query(); q[kSecReturnData as String] = true; var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
}
