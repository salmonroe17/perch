// Draws the app's icons from Phosphor's duotone basketball (MIT): app/icons/*.png
// for the choices in Settings, and icon.icns and icon.ico from the first of them.
// Run from the project root: swift dev/make_icon.swift
import AppKit
// The same ids and order as app/appicon.js.
let backgrounds: [(String, [Int])] = [
  ("black", [0x000000]), ("white", [0xFFFFFF]), ("tipoff", [0xE0218A, 0x6A2BE0, 0x1557F0]), ("purple", [0x552583]),
  ("green", [0x00592E]), ("red", [0xA8112B]), ("navy", [0x0E2A4A]),
]
func color(_ hex: Int) -> NSColor {
  NSColor(srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}
func ball(_ lines: String) -> NSImage {
  let svg = try! String(contentsOfFile: "dev/basketball-duotone.svg", encoding: .utf8)
    .replacingOccurrences(of: "opacity=\"0.2\"", with: "fill=\"#FFB02E\"")
    .replacingOccurrences(of: "currentColor", with: lines)
    .replacingOccurrences(of: "<svg ", with: "<svg width=\"1024\" height=\"1024\" ")
  return NSImage(data: svg.data(using: .utf8)!)!
}
func png(_ id: String, _ colors: [Int], _ px: Int) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let t = NSAffineTransform(); t.scale(by: CGFloat(px) / 1024); t.concat()
  let shape = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
  if colors.count > 1 { NSGradient(colors: colors.map(color))!.draw(in: shape, angle: -60) }
  else { color(colors[0]).setFill(); shape.fill() }
  color(0xF4581C).setFill()
  NSBezierPath(ovalIn: NSRect(x: 246, y: 246, width: 532, height: 532)).fill()
  ball(id == "white" ? "#1C1C1E" : "#FFF1D0").draw(in: NSRect(x: 172, y: 172, width: 680, height: 680)) // cream lines vanish on white
  NSGraphicsContext.current!.flushGraphics()
  return rep.representation(using: .png, properties: [:])!
}
try! FileManager.default.createDirectory(atPath: "app/icons", withIntermediateDirectories: true)
for (id, colors) in backgrounds { try! png(id, colors, 512).write(to: URL(fileURLWithPath: "app/icons/\(id).png")) }

let (id, colors) = backgrounds[0]
let set = FileManager.default.temporaryDirectory.appendingPathComponent("perch-\(UUID()).iconset")
try! FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] { for scale in [1, 2] {
  try! png(id, colors, size * scale).write(to: set.appendingPathComponent("icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"))
} }
let p = Process()
p.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
p.arguments = ["-c", "icns", set.path, "-o", "app/icon.icns"]
try! p.run(); p.waitUntilExit()

// A Windows icon is a short table followed by the pictures.
let sizes = [16, 24, 32, 48, 64, 128, 256], pictures = sizes.map { png(id, colors, $0) }
var ico = Data()
func add16(_ n: Int) { ico.append(contentsOf: [UInt8(n & 255), UInt8(n >> 8 & 255)]) }
func add32(_ n: Int) { add16(n & 65535); add16(n >> 16) }
add16(0); add16(1); add16(sizes.count)
var at = 6 + 16 * sizes.count
for (size, picture) in zip(sizes, pictures) {
  ico.append(contentsOf: [UInt8(size & 255), UInt8(size & 255), 0, 0])
  add16(1); add16(32); add32(picture.count); add32(at)
  at += picture.count
}
for picture in pictures { ico.append(picture) }
try! ico.write(to: URL(fileURLWithPath: "app/icon.ico"))
exit(p.terminationStatus)
