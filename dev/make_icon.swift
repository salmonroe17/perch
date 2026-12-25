// Draws app/icon.icns from Phosphor's duotone basketball (MIT).
// Run from the project root: swift dev/make_icon.swift
import AppKit
let svg = try! String(contentsOfFile: "dev/basketball-duotone.svg", encoding: .utf8)
  .replacingOccurrences(of: "opacity=\"0.2\"", with: "fill=\"#FFB02E\"")
  .replacingOccurrences(of: "currentColor", with: "#FFF1D0")
  .replacingOccurrences(of: "<svg ", with: "<svg width=\"1024\" height=\"1024\" ")
let ball = NSImage(data: svg.data(using: .utf8)!)!
let set = FileManager.default.temporaryDirectory.appendingPathComponent("perch-\(UUID()).iconset")
try! FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
func color(_ hex: Int) -> NSColor {
  NSColor(srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}
for size in [16, 32, 128, 256, 512] { for scale in [1, 2] {
  let px = size * scale
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let t = NSAffineTransform(); t.scale(by: CGFloat(px) / 1024); t.concat()
  NSGradient(colors: [color(0xE0218A), color(0x6A2BE0), color(0x1557F0)])!
    .draw(in: NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186), angle: -60)
  color(0xF4581C).setFill()
  NSBezierPath(ovalIn: NSRect(x: 246, y: 246, width: 532, height: 532)).fill()
  ball.draw(in: NSRect(x: 172, y: 172, width: 680, height: 680))
  NSGraphicsContext.current!.flushGraphics()
  try! rep.representation(using: .png, properties: [:])!.write(to: set.appendingPathComponent("icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"))
} }
let p = Process()
p.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
p.arguments = ["-c", "icns", set.path, "-o", "app/icon.icns"]
try! p.run(); p.waitUntilExit()
exit(p.terminationStatus)
