import Foundation
import UserNotifications
// a plan as JSON on stdin -> the moment each trigger rings next (ms)
let data = FileHandle.standardInput.readDataToEndOfFile()
let list = try! JSONSerialization.jsonObject(with: data) as! [[String: Any]]
print(list.map { x -> String in
    let t = ReminderTime.trigger(x)
    let d = (t as? UNCalendarNotificationTrigger)?.nextTriggerDate() ?? (t as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
    return d == nil ? "none" : String(Int((d!.timeIntervalSince1970 * 1000).rounded()))
}.joined(separator: "\n"))
