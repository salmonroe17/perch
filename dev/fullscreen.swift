// A stand-in app that goes full screen for a few seconds, to test floating over it.
import AppKit
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let w = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 600, height: 400), styleMask: [.titled, .resizable, .closable], backing: .buffered, defer: false)
w.collectionBehavior = .fullScreenPrimary
w.title = "Full-screen test"
w.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { w.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + 4) { print("fullscreen=\(w.styleMask.contains(.fullScreen))"); fflush(stdout) }
DispatchQueue.main.asyncAfter(deadline: .now() + 6) { exit(0) }
app.run()
