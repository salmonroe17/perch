// Windows helper behind app/mute.js. Mutes every app's sound except Perch's own,
// and undoes exactly that when its input closes, even if Perch crashes.
//   mute-others.exe <perch process id>    mute until stdin closes
//   mute-others.exe list                  print each app's process id and mute state
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator { }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDevices { [PreserveSig] int EnumAudioEndpoints(int flow, int states, out IDeviceList list); }
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDeviceList { [PreserveSig] int GetCount(out int n); [PreserveSig] int Item(int i, out IDevice device); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDevice { [PreserveSig] int Activate(ref Guid iid, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object made); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface ISessions { void Unused1(); void Unused2(); [PreserveSig] int GetSessionEnumerator(out ISessionList list); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface ISessionList { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object session); }
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface ISession {
  void Unused1(); void Unused2(); void Unused3(); void Unused4(); void Unused5(); void Unused6(); void Unused7(); void Unused8(); void Unused9(); void Unused10();
  [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetProcessId(out int pid);
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IVolume {
  void Unused1(); void Unused2();
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}

static class MuteOthers {
  static Guid none = Guid.Empty;

  // Every app's sound on every output: speakers, headphones, HDMI.
  static IEnumerable<KeyValuePair<string, object>> Sessions() {
    var found = new List<KeyValuePair<string, object>>();
    IDeviceList devices;
    if (((IDevices)new DeviceEnumerator()).EnumAudioEndpoints(0, 1, out devices) != 0) return found;
    int n;
    devices.GetCount(out n);
    for (int i = 0; i < n; i++) {
      IDevice device; object manager; ISessionList list; int count;
      Guid iid = typeof(ISessions).GUID;
      if (devices.Item(i, out device) != 0 || device.Activate(ref iid, 23, IntPtr.Zero, out manager) != 0) continue;
      if (((ISessions)manager).GetSessionEnumerator(out list) != 0) continue;
      list.GetCount(out count);
      for (int j = 0; j < count; j++) {
        object session; string id;
        if (list.GetSession(j, out session) != 0 || ((ISession)session).GetSessionInstanceIdentifier(out id) != 0) continue;
        found.Add(new KeyValuePair<string, object>(id, session));
      }
    }
    return found;
  }
  static int Pid(object session) { int pid; ((ISession)session).GetProcessId(out pid); return pid; }
  static string Program(int pid) {
    try { return Process.GetProcessById(pid).MainModule.FileName; } catch { return ""; }
  }

  [MTAThread]
  static int Main(string[] args) {
    if (args.Length != 1) return 2;
    if (args[0] == "list") {
      foreach (var s in Sessions()) { bool on; ((IVolume)s.Value).GetMute(out on); Console.WriteLine(Pid(s.Value) + " " + (on ? "muted" : "audible")); }
      return 0;
    }
    // Perch is several processes, all started from the same program file.
    int own = int.Parse(args[0]);
    string perch = Program(own);
    var quiet = new Dictionary<string, object>();
    var seen = new HashSet<string>();
    var done = new ManualResetEvent(false);
    new Thread(() => { while (Console.In.Read() >= 0) { } done.Set(); }) { IsBackground = true }.Start();
    bool said = false;
    do {
      // Apps that start making sound later are caught on the next round.
      foreach (var s in Sessions()) {
        if (!seen.Add(s.Key)) continue;
        int pid = Pid(s.Value);
        if (pid == own || (perch != "" && string.Equals(Program(pid), perch, StringComparison.OrdinalIgnoreCase))) continue;
        bool already;
        var volume = (IVolume)s.Value;
        if (volume.GetMute(out already) != 0 || already) continue; // leave alone what was muted before
        if (volume.SetMute(true, ref none) == 0) quiet[s.Key] = s.Value;
      }
      if (!said) { said = true; Console.WriteLine("ready"); Console.Out.Flush(); }
    } while (!done.WaitOne(300));
    foreach (var s in quiet.Values) ((IVolume)s).SetMute(false, ref none);
    return 0;
  }
}
