import Foundation
// the same lines as Run.java
var head: [String]? = nil, rows: [[Any]] = []
for l in try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).split(separator: "\n").map(String.init) + ["case end"] {
    if l.hasPrefix("case ") {
        if let h = head {
            if let g = WxBrief.brief(rows, now: Double(h[1])!, tz: TimeZone(identifier: h[2])!, unit: h[3], h24: h[4] == "true") {
                print(([g.temp, g.sym, g.text, g.hi, g.lo, g.rain] + g.hours.map { "\($0.t) \($0.sym) \($0.temp)" } + [WxBrief.picture(g.sym)]).joined(separator: "|"))
            } else { print("null") }
        }
        head = l.split(separator: " ").map(String.init); rows = []
    } else { rows.append(l.split(separator: "\t", omittingEmptySubsequences: false).map { c in c == "-" ? NSNull() : Double(c).map { NSNumber(value: $0) as Any } ?? String(c) as Any }) }
}
