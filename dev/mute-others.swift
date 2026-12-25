// Silences every app except Perch, for as long as this program runs.
// Perch starts it and holds its stdin; when Perch quits, stdin closes, this
// exits and macOS gives the other apps their sound back.
//   mute-others <perch pid>
// With PERCH_LEVELS set, reports how loud the muted sound is on stderr.
// Prints "ready" once muting, or "error: ..." and exits.
import AudioToolbox
import CoreAudio
import Foundation

setvbuf(stdout, nil, _IOLBF, 0)
let root = pid_t(CommandLine.arguments.dropFirst().first ?? "") ?? 0
let showLevels = ProcessInfo.processInfo.environment["PERCH_LEVELS"] != nil
func log(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }
let system = AudioObjectID(kAudioObjectSystemObject)

func fail(_ what: String, _ code: OSStatus = 0) -> Never { print("error: \(what) \(code)"); exit(1) }
func address(_ s: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: s, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}
func parent(_ pid: pid_t) -> pid_t {
  var info = proc_bsdinfo()
  let size = Int32(MemoryLayout<proc_bsdinfo>.size)
  return proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, size) == size ? pid_t(info.pbi_ppid) : 0
}
func isPerch(_ pid: pid_t) -> Bool {
  var p = pid
  for _ in 0..<8 { if p == root { return true }; if p <= 1 { return false }; p = parent(p) }
  return false
}
// The sound-playing processes that belong to Perch.
func perchObjects() -> [AudioObjectID] {
  var a = address(kAudioHardwarePropertyProcessObjectList), size = UInt32(0)
  guard AudioObjectGetPropertyDataSize(system, &a, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &a, 0, nil, &size, &ids) == noErr else { return [] }
  return ids.filter { id in
    var a = address(kAudioProcessPropertyPID), pid = pid_t(0), size = UInt32(MemoryLayout<pid_t>.size)
    return AudioObjectGetPropertyData(id, &a, 0, nil, &size, &pid) == noErr && isPerch(pid)
  }.sorted()
}

guard root > 1, parent(root) != 0 else { fail("no such process") }
var kept = perchObjects()
let tapInfo = CATapDescription(stereoGlobalTapButExcludeProcesses: kept)
tapInfo.name = "Perch mute"
tapInfo.isPrivate = true
tapInfo.muteBehavior = .muted
var tap = AudioObjectID(0)
var status = AudioHardwareCreateProcessTap(tapInfo, &tap)
guard status == noErr else { fail("tap", status) }

// Reading the tap keeps the mute in force. The sound itself is thrown away.
let settings: [String: Any] = [
  kAudioAggregateDeviceNameKey: "Perch mute", kAudioAggregateDeviceUIDKey: UUID().uuidString,
  kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceTapAutoStartKey: false,
  kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: tapInfo.uuid.uuidString]],
]
var device = AudioObjectID(0)
status = AudioHardwareCreateAggregateDevice(settings as CFDictionary, &device)
guard status == noErr else { fail("device", status) }
let peak = UnsafeMutablePointer<Float>.allocate(capacity: 1); peak.pointee = 0
var proc: AudioDeviceIOProcID?
status = AudioDeviceCreateIOProcIDWithBlock(&proc, device, nil) { _, input, _, _, _ in
  guard showLevels else { return }
  for b in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)) {
    guard let d = b.mData?.assumingMemoryBound(to: Float.self) else { continue }
    for i in 0..<Int(b.mDataByteSize) / 4 { peak.pointee = max(peak.pointee, abs(d[i])) }
  }
}
guard status == noErr, let proc else { fail("reader", status) }
status = AudioDeviceStart(device, proc)
guard status == noErr else { fail("start", status) }

// Perch's sound process can start later or restart, so keep the exception current.
var list = address(kAudioHardwarePropertyProcessObjectList)
AudioObjectAddPropertyListenerBlock(system, &list, .main) { _, _ in
  let now = perchObjects()
  guard now != kept else { return }
  kept = now
  tapInfo.processes = now
  var a = address(kAudioTapPropertyDescription)
  var ref = Unmanaged.passUnretained(tapInfo)
  let s = AudioObjectSetPropertyData(tap, &a, 0, nil, UInt32(MemoryLayout<CATapDescription>.size), &ref)
  if s != noErr { fail("update", s) }
  if showLevels { log("kept \(now.count)") }
}
print("ready")
if showLevels {
  log("kept \(kept.count)")
  Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in log("level \(peak.pointee)"); peak.pointee = 0 }
}
FileHandle.standardInput.readabilityHandler = { h in
  if h.availableData.isEmpty {
    AudioDeviceStop(device, proc)
    AudioHardwareDestroyAggregateDevice(device)
    AudioHardwareDestroyProcessTap(tap)
    exit(0)
  }
}
RunLoop.main.run()
