import Foundation
import UserNotifications

/// One entry of the plan (calendar-app/plan.js) as a trigger of the iPhone. Only Foundation and UserNotifications, so that
/// tool_apps_src/calendar-app-tests.js can run this file on a Mac against plan.js. Source: calendar-app/native/; do not edit the copy.
enum ReminderTime {
    static func int(_ x: [String: Any], _ k: String) -> Int { (x[k] as? NSNumber)?.intValue ?? 0 }

    static func trigger(_ x: [String: Any]) -> UNNotificationTrigger? {
        var c = DateComponents()
        if (x["kind"] as? String) == "rep" {
            c.hour = int(x, "h"); c.minute = int(x, "m"); c.second = 0
            if let wd = x["wd"] as? NSNumber, wd.intValue >= 0 { c.weekday = wd.intValue + 1 }
            if int(x, "d") > 0 { c.day = int(x, "d") }
            if int(x, "mo") > 0 { c.month = int(x, "mo") }
            if let tz = x["tz"] as? String, !tz.isEmpty { guard let z = TimeZone(identifier: tz) else { return nil }; c.timeZone = z }
            return UNCalendarNotificationTrigger(dateMatching: c, repeats: true)
        }
        // a whole-day reminder follows the phone's clock wherever it is; everything else is one moment
        if let w = x["wall"] as? String, w.count == 16 {
            let n = w.split(whereSeparator: { !$0.isNumber }).compactMap { Int($0) }
            guard n.count == 5 else { return nil }
            c.year = n[0]; c.month = n[1]; c.day = n[2]; c.hour = n[3]; c.minute = n[4]; c.second = 0
            return UNCalendarNotificationTrigger(dateMatching: c, repeats: false)
        }
        let at = ((x["at"] as? NSNumber)?.doubleValue ?? 0) / 1000 - Date().timeIntervalSince1970
        return at > 0 ? UNTimeIntervalNotificationTrigger(timeInterval: max(at, 0.1), repeats: false) : nil
    }
}
