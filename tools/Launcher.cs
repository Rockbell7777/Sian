using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

// The same entry point serves the desktop shortcut, command line and stdio MCP.
// Only the launcher's own console may be hidden. A terminal belonging to the
// caller must remain visible, and binary MCP pipes must not be transcoded.
internal static class Launcher {
    [DllImport("kernel32.dll")] static extern IntPtr GetConsoleWindow();
    [DllImport("kernel32.dll")] static extern uint GetConsoleProcessList([Out] uint[] processes, uint length);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
    private static string Quote(string argument) {
        var s = new StringBuilder("\"");
        int slashes = 0;
        foreach (var c in argument) {
            if (c == '\\') { ++slashes; continue; }
            if (c == '"') s.Append('\\', 2 * slashes + 1);
            else s.Append('\\', slashes);
            s.Append(c);
            slashes = 0;
        }
        return s.Append('\\', 2 * slashes).Append('"').ToString();
    }

    private static string ChildPath(string parent, string name) {
        var root = Path.GetFullPath(parent).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, name));
        if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase) || name.Contains(":") || Path.IsPathRooted(name))
            throw new InvalidDataException("설치 파일 경로를 확인해 주세요.");
        return path;
    }

    private static bool Ready(string dir) {
        string marker = Path.Combine(dir, ".ready");
        return File.Exists(marker) && File.ReadAllText(marker) == Product.Hash &&
            File.Exists(Path.Combine(dir, "node.exe")) && File.Exists(Path.Combine(dir, "review.mjs"));
    }

    private static string Runtime() {
        string root = Environment.GetEnvironmentVariable("SIAN_RUNTIME_DIR");
        if (String.IsNullOrWhiteSpace(root)) root = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sian", "runtime");
        root = Path.GetFullPath(root);
        Directory.CreateDirectory(root);
        var target = ChildPath(root, Product.Hash.Substring(0, 20));
        if (Ready(target)) return target;
        var staging = ChildPath(root, "install-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("runtime.zip")) {
                using (var sha = SHA256.Create()) {
                    string digest = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "");
                    if (!String.Equals(digest, Product.Hash, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("실행 파일이 손상되었어요. 원본을 다시 받아 주세요.");
                }
                stream.Position = 0;
                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read)) {
                    foreach (var entry in archive.Entries) {
                        string file = ChildPath(staging, entry.FullName);
                        Directory.CreateDirectory(Path.GetDirectoryName(file));
                        using (var src = entry.Open())
                        using (var dst = new FileStream(file, FileMode.CreateNew, FileAccess.Write))
                            src.CopyTo(dst);
                    }
                }
            }
            File.WriteAllText(Path.Combine(staging, ".ready"), Product.Hash);
            // A desktop launch and an MCP client may arrive at the same time.
            // Both paths are direct children of the runtime cache, never data/.
            try { Directory.Move(staging, target); }
            catch (IOException) { if (!Ready(target)) throw; }
        } finally {
            // Only a private, randomly generated, incomplete install is disposable.
            if (Directory.Exists(staging) && Path.GetDirectoryName(staging) == Path.GetDirectoryName(target)
                && Path.GetFileName(staging).StartsWith("install-", StringComparison.Ordinal)
                && (File.GetAttributes(staging) & FileAttributes.ReparsePoint) == 0) {
                try { Directory.Delete(staging, true); } catch (IOException) { }
            }
        }
        return target;
    }

    private static async Task Feed(Process child) {
        // A client waits for the first reply before sending the next line.
        // FileStream on .NET Framework can otherwise keep short requests buffered.
        try {
            var input = Console.OpenStandardInput();
            var output = child.StandardInput.BaseStream;
            var buffer = new byte[16384];
            int count;
            while ((count = await input.ReadAsync(buffer, 0, buffer.Length)) != 0) {
                await output.WriteAsync(buffer, 0, count);
                await output.FlushAsync();
            }
        }
        catch (IOException) { }
        catch (ObjectDisposedException) { }
        finally { try { child.StandardInput.Close(); } catch (InvalidOperationException) { } }
    }

    private static int Run(string[] args, bool desktop, bool open) {
        string root = Runtime();
        var input = new StringBuilder(Quote(Path.Combine(root, "review.mjs")));
        foreach (string arg in args) input.Append(' ').Append(Quote(arg));
        var start = new ProcessStartInfo(Path.Combine(root, "node.exe"), input.ToString()) {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        start.EnvironmentVariables["SIAN_EXE"] = Assembly.GetExecutingAssembly().Location;
        // The embedded runtime is self contained. It needs no global Node hooks.
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        using (var child = Process.Start(start)) {
            if (args.Length > 0 && args[0] == "mcp") {
                Task.Run(() => Feed(child));
            } else child.StandardInput.Close();
            if (desktop) {
                var output = child.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
                var errorText = child.StandardError.ReadToEndAsync();
                child.WaitForExit();
                output.Wait();
                if (child.ExitCode != 0) {
                    var message = errorText.Result.Trim();
                    MessageBox.Show(message.Length > 0 ? message : "시안을 열 수 없어요.", Product.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            } else {
                var output = child.StandardOutput.BaseStream.CopyToAsync(Console.OpenStandardOutput());
                var errors = child.StandardError.BaseStream.CopyToAsync(Console.OpenStandardError());
                child.WaitForExit();
                Task.WaitAll(output, errors);
            }
            return child.ExitCode;
        }
    }

    [STAThread]
    public static int Main(string[] args) {
        bool open = args.Length == 0 || args[0] == "open" || args[0].EndsWith(".html", StringComparison.OrdinalIgnoreCase)
            || args[0].EndsWith(".htm", StringComparison.OrdinalIgnoreCase) || args[0].EndsWith(".sian", StringComparison.OrdinalIgnoreCase);
        IntPtr console = GetConsoleWindow();
        bool desktop = open && !Console.IsOutputRedirected && !Console.IsErrorRedirected &&
            (console == IntPtr.Zero || GetConsoleProcessList(new uint[2], 2) == 1);
        if (desktop && console != IntPtr.Zero) ShowWindow(console, 0);
        try { return Run(args, desktop, open); }
        catch (Exception error) {
            if (desktop) MessageBox.Show(error.Message, Product.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            else Console.Error.WriteLine(Product.Name + " / " + error.Message);
            return 1;
        }
    }
}
