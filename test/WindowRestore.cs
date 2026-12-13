using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

// Only exercise the named host in this test's private runtime. A hidden
// window has no MainWindowHandle in Process, so keep its original HWND.
internal static class WindowRestore {
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint id);
    const int Hide = 0, Minimize = 6, Restore = 9;

    static bool Own(IntPtr hwnd, Process host) {
        uint id;
        return !host.HasExited && GetWindowThreadProcessId(hwnd, out id) != 0 && id == host.Id;
    }
    static void Wait(IntPtr hwnd, Process host, bool visible, bool minimized) {
        for (int i = 0; i < 60 && Own(hwnd,host); i++) {
            if (IsWindowVisible(hwnd) == visible && IsIconic(hwnd) == minimized) return;
            Thread.Sleep(50);
        }
        throw new Exception("Unexpected window state. Visible=" + IsWindowVisible(hwnd) + ", minimized=" + IsIconic(hwnd));
    }
    static void Check(Process host, IntPtr hwnd, string launcher, string session, int command) {
        Wait(hwnd,host,true,false);
        try {
            ShowWindowAsync(hwnd,command);
            Wait(hwnd,host,command != Hide,command == Minimize);
            var info = new ProcessStartInfo(launcher, "open --session " + session) {
                UseShellExecute = false, CreateNoWindow = true
            };
            using (var retry = Process.Start(info)) {
                if (!retry.WaitForExit(15000) || retry.ExitCode != 0)
                    throw new Exception("Reopen did not finish");
            }
            Wait(hwnd,host,true,false);
            Console.WriteLine("OK same window restored from " + (command == Hide ? "hidden" : "minimized"));
        } finally {
            if (Own(hwnd,host) && (!IsWindowVisible(hwnd) || IsIconic(hwnd))) {
                ShowWindowAsync(hwnd,Restore);
                Wait(hwnd,host,true,false);
            }
        }
    }
    static int Main(string[] args) {
        try {
            string root = Environment.GetEnvironmentVariable("SIAN_RUNTIME_DIR");
            using (var host = Process.GetProcessById(Int32.Parse(args[0]))) {
                string path = host.MainModule.FileName;
                if (String.IsNullOrEmpty(root) || !path.StartsWith(Path.GetFullPath(root) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
                    || Path.GetFileName(path) != "SianView.exe" || !host.MainWindowTitle.StartsWith("시안 · Sian"))
                    throw new Exception("Not the isolated Sian test host");
                var hwnd = host.MainWindowHandle;
                Check(host,hwnd,args[1],args[2],Minimize);
                Check(host,hwnd,args[1],args[2],Hide);
            }
            return 0;
        } catch (Exception e) {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
