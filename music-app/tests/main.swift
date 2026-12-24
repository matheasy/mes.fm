import Foundation
// the same as Run.java, for BeatCore.swift
let c = BeatCore(rate: 48000); c.sounds((0..<5).map { [0.1 * Float($0 + 1)] })
let w = try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).split { " \n".contains($0) }.map(String.init)
var i = 0, plans: [(Double, BeatCore.Plan)] = [], total = 0.0
func d() -> Double { i += 1; return Double(w[i - 1])! }
func n() -> Int { i += 1; return Int(w[i - 1])! }
while i < w.count { i += 1; if w[i - 1] == "run" { total = d(); continue }
    let at = d(); var p = BeatCore.Plan(); p.from = d(); p.end = d()
    for _ in 0..<n() { i += 1; var g = BeatCore.Seg(); g.t = d(); g.len = d(); g.bars = n(); g.play = n(); g.hush = n(); g.bar0 = n(); for _ in 0..<n() { g.f.append(d()); g.part.append(n()) }; p.segs.append(g) }
    plans.append((at, p)) }
var b = [Float](repeating: 0, count: 480), frame = 0, out = ""
while Double(frame) < total * 48000 { while let f = plans.first, f.0 * 48000 <= Double(frame) + 0.5 { c.add(f.1); plans.removeFirst() }
    b.withUnsafeMutableBufferPointer { c.fill($0.baseAddress!, 480) }
    for k in 0..<480 where b[k] != 0 { out += "\(frame + k) \(Int((Double(b[k]) / 0.36 * 100).rounded()))\n" }; frame += 480 }
print(out + "over \(c.over)")
