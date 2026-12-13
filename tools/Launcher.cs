using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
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
    // When a coding assistant captures stdout, the long-lived editor must not
    // inherit ANY of the caller's pipes. .NET Framework Process.Start may pass
    // extra copies even with all three standard streams redirected. Restrict
    // this launch to three fresh pipes and relay the short JSON reply.
    private static class WindowReply {
        [StructLayout(LayoutKind.Sequential)]
        struct StartupInfoEx {
            public int cb;
            public IntPtr reserved, desktop, title;
            public int x, y, width, height, columns, rows, fill, flags;
            public short show, reservedBytes;
            public IntPtr reservedData, input, output, error, attributes;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct ProcessInfo {
            public IntPtr process, thread;
            public int pid, tid;
        }
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr bytes);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool UpdateProcThreadAttribute(IntPtr list, int flags, IntPtr key, IntPtr values, IntPtr bytes, IntPtr old, IntPtr length);
        [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
        [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
        static extern bool CreateProcessW(string file, StringBuilder command, IntPtr processAttrs, IntPtr threadAttrs,
            bool inherit, int flags, IntPtr environment, string directory, ref StartupInfoEx startup, out ProcessInfo child);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
        [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr handle, out int code);

        private static IntPtr Start(string file, string arguments, StartupInfoEx info) {
            const int HANDLE_LIST = 0x20002, EXTENDED_STARTUPINFO_PRESENT = 0x80000, CREATE_NO_WINDOW = 0x8000000;
            var size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
            if (size == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
            var bytes = new IntPtr(IntPtr.Size * 3);
            var values = Marshal.AllocHGlobal(bytes);
            var initialized = false;
            try {
                Marshal.Copy(new IntPtr[] { info.input, info.output, info.error }, 0, values, 3);
                info.attributes = Marshal.AllocHGlobal(size);
                initialized = InitializeProcThreadAttributeList(info.attributes, 1, 0, ref size);
                if (!initialized || !UpdateProcThreadAttribute(info.attributes, 0, new IntPtr(HANDLE_LIST), values, bytes, IntPtr.Zero, IntPtr.Zero))
                    throw new System.ComponentModel.Win32Exception();
                ProcessInfo child;
                var cmd = new StringBuilder(Quote(file) + " " + arguments);
                if (!CreateProcessW(file, cmd, IntPtr.Zero, IntPtr.Zero, true, CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT,
                    IntPtr.Zero, null, ref info, out child)) throw new System.ComponentModel.Win32Exception();
                CloseHandle(child.thread);
                return child.process;
            } finally {
                if (initialized) DeleteProcThreadAttributeList(info.attributes);
                Marshal.FreeHGlobal(info.attributes);
                Marshal.FreeHGlobal(values);
            }
        }
        internal static int Run(string file, string arguments) {
            const int STARTF_USESTDHANDLES = 0x100;
            using (var input = new AnonymousPipeServerStream(PipeDirection.Out, HandleInheritability.Inheritable))
            using (var output = new AnonymousPipeServerStream(PipeDirection.In, HandleInheritability.Inheritable))
            using (var errors = new AnonymousPipeServerStream(PipeDirection.In, HandleInheritability.Inheritable)) {
                var process = Start(file, arguments, new StartupInfoEx {
                    cb = Marshal.SizeOf(typeof(StartupInfoEx)), flags = STARTF_USESTDHANDLES,
                    input = input.ClientSafePipeHandle.DangerousGetHandle(), output = output.ClientSafePipeHandle.DangerousGetHandle(),
                    error = errors.ClientSafePipeHandle.DangerousGetHandle()
                });
                try {
                    input.DisposeLocalCopyOfClientHandle();
                    output.DisposeLocalCopyOfClientHandle();
                    errors.DisposeLocalCopyOfClientHandle();
                    input.Close();
                    var stdout = output.CopyToAsync(Console.OpenStandardOutput());
                    var stderr = errors.CopyToAsync(Console.OpenStandardError());
                    int code;
                    if (WaitForSingleObject(process, uint.MaxValue) != 0 || !GetExitCodeProcess(process, out code))
                        throw new System.ComponentModel.Win32Exception();
                    Task.WaitAll(stdout, stderr);
                    return code;
                } finally { CloseHandle(process); }
            }
        }
    }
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
        // Only this launcher process and its child see the runtime settings.
        Environment.SetEnvironmentVariable("SIAN_EXE", Assembly.GetExecutingAssembly().Location);
        Environment.SetEnvironmentVariable("NODE_OPTIONS", null);
        Environment.SetEnvironmentVariable("NODE_PATH", null);
        string node = Path.Combine(root, "node.exe");
        if (open && !desktop && Array.IndexOf(args, "--json") >= 0)
            return WindowReply.Run(node, input.ToString());
        var start = new ProcessStartInfo(node, input.ToString()) {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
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
        bool open = args.Length == 0 || args[0] == "open" || args[0] == "compare" || args[0].EndsWith(".html", StringComparison.OrdinalIgnoreCase)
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
