using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

// Optional on interactive desktops. No focus changes, screen capture or
// reporting of other windows. Match the test process and unique HTML name.
internal static class Taskbar {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindow(string className, string windowName);

    [MTAThread]
    static int Main(string[] args) {
        var shell = FindWindow("Shell_TrayWnd", null);
        if (shell == IntPtr.Zero) return 2;
        var tray = AutomationElement.FromHandle(shell);
        var buttons = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
        using (var app = Process.GetProcessById(Int32.Parse(args[0]))) {
            if (!app.MainWindowTitle.StartsWith(args[1] + args[2], StringComparison.Ordinal)) return 1;
            for (int i = 0; i < 6; ++i) {
                if (app.HasExited) return 1;
                foreach (AutomationElement button in tray.FindAll(TreeScope.Descendants, buttons)) {
                    try {
                        string text = button.Current.Name;
                        if (!String.IsNullOrEmpty(text) && text.Contains(args[2])) {
                            return text.Contains(args[1] + args[2]) ? 0 : 1;
                        }
                    } catch (ElementNotAvailableException) { }
                }
                Thread.Sleep(300);
            }
        }
        return 2;
    }
}
