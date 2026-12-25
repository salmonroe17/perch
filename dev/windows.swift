// Prints on-screen windows of a process, front to back: position in the whole stack, layer, size.
import CoreGraphics
import Foundation
let pid = Int(CommandLine.arguments[1])!
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
let normal = list.firstIndex { ($0["kCGWindowLayer"] as! Int) == 0 } ?? -1
for (i, w) in list.enumerated() where w["kCGWindowOwnerPID"] as! Int == pid {
  print("id=\(w["kCGWindowNumber"]!) index=\(i) firstNormalWindow=\(normal) layer=\(w["kCGWindowLayer"]!) bounds=\(w["kCGWindowBounds"]!)")
}
