using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// A window for exactly one editor. The only transport is the pair of pipes
// inherited from our parent process. There is no local HTTP or debugging port.
internal sealed class Desktop : Form {
    private const string Editor = "https://editor.sian.invalid/__sian__/index.html";
    private CoreWebView2Environment environment;
    private CoreWebView2Controller controller;
    private CoreWebView2 web;
    private CoreWebView2Frame live;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly Dictionary<int, TaskCompletionSource<string[]>> resources =
        new Dictionary<int, TaskCompletionSource<string[]>>();
    private int requestId;
    private bool stopping, started, loaded, closePending, flushing;
    private static readonly StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    private static readonly StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] private static extern short GetKeyState(int code);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr which, IntPtr icon);
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)] private static extern uint ExtractIconEx(string path, int index, out IntPtr large, out IntPtr small, uint count);

    [STAThread]
    private static int Main(string[] args) {
        if (args.Length != 1 || !Console.IsInputRedirected || !Console.IsOutputRedirected) return 2;
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var form = new Desktop(args[0])) Application.Run(form);
        return Environment.ExitCode;
    }
    private Desktop(string profile) {
        Text = "시안 · Sian";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(340, 420);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        Size = new Size(Math.Min(1520, area.Width), Math.Min(990, area.Height));
        BackColor = Color.FromArgb(246, 247, 251);
        Shown += async delegate {
            try {
                EnsureVisible(false);
                IntPtr large, small;
                if (ExtractIconEx(Application.ExecutablePath, 0, out large, out small, 1) > 0 && large != IntPtr.Zero && small != IntPtr.Zero) {
                    SendMessage(Handle, 0x80, IntPtr.Zero, small);
                    SendMessage(Handle, 0x80, new IntPtr(1), large);
                }
                environment = await CoreWebView2Environment.CreateAsync(null, profile);
                if (stopping) return;
                var options = environment.CreateCoreWebView2ControllerOptions();
                options.IsInPrivateModeEnabled = true;
                controller = await environment.CreateCoreWebView2ControllerAsync(Handle, options);
                if (stopping) { controller.Close(); return; }
                web = controller.CoreWebView2;
                Init();
                Send("ready", "0", json.Serialize(environment.BrowserVersionString));
                await Task.Run((Action)Read);
            } catch (Exception ex) { Fail(ex); }
        };
        Resize += delegate { Fit(); };
        Move += delegate { if (controller != null && !stopping) controller.NotifyParentWindowPositionChanged(); };
        Activated += delegate { FocusEditor(); };
        FormClosing += (s,e) => {
            // WinForms calls a direct WM_CLOSE (e.g. CloseMainWindow from a
            // local agent) TaskManagerClosing. Flush it just like the X button.
            bool requested = e.CloseReason == CloseReason.UserClosing || e.CloseReason == CloseReason.TaskManagerClosing;
            if (!stopping && requested) {
                e.Cancel = true;
                // The window is visible before the editor can flush its first
                // snapshot. Coalesce early close requests until it is ready.
                if (!loaded) { closePending = true; return; }
                if (!flushing) {
                    flushing = true;
                    Send("closing", "0", "null");
                }
                return;
            }
            stopping = true;
            foreach (var waiter in resources.Values) waiter.TrySetCanceled();
            if (controller != null) controller.Close();
        };
    }
    private void Fit() {
        if (controller == null || stopping) return;
        controller.IsVisible = WindowState != FormWindowState.Minimized;
        if (controller.IsVisible) controller.Bounds = ClientRectangle;
    }
    private void EnsureVisible(bool restore) {
        // STARTUPINFO or an external hide can leave the native HWND hidden
        // even when WinForms believes it has shown the form. Activate alone
        // cannot restore that state. Keep the same HWND and editor instance.
        const int SW_SHOW = 5, SW_RESTORE = 9;
        if (restore && IsIconic(Handle)) ShowWindow(Handle, SW_RESTORE);
        if (!IsWindowVisible(Handle)) ShowWindow(Handle, SW_SHOW);
        if (!IsWindowVisible(Handle) || (restore && IsIconic(Handle)))
            throw new InvalidOperationException("시안 창을 다시 표시하지 못했어요. / Could not show the Sian window.");
    }
    private void FocusEditor() {
        if (controller != null && !stopping && controller.IsVisible)
            controller.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
    }
    private void Init() {
        Fit();
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsSwipeNavigationEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsBuiltInErrorPageEnabled = false;
        controller.AcceleratorKeyPressed += (s,e) => {
            if ((e.VirtualKey == 37 || e.VirtualKey == 39) && (GetKeyState(18) & 0x8000) != 0) {
                // Suppress only the browser action. The editor may map this key.
                e.IsBrowserAcceleratorKeyEnabled = false;
            }
        };
        web.NavigationStarting += (s,e) => {
            e.Cancel = started || e.Uri != Editor;
            if (!e.Cancel) started = true;
        };
        web.NewWindowRequested += (s,e) => e.Handled = true;
        web.LaunchingExternalUriScheme += (s,e) => e.Cancel = true;
        web.DownloadStarting += (s,e) => e.Cancel = true;
        web.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
        web.DocumentTitleChanged += (s,e) => {
            if (web.Source == Editor && web.DocumentTitle.StartsWith("시안 · Sian", StringComparison.Ordinal))
                Text = web.DocumentTitle;
        };
        web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        web.WebResourceRequested += Resource;
        web.WebMessageReceived += (s,e) => {
            if (e.Source != Editor || web.Source != Editor) return;
            string message = e.TryGetWebMessageAsString();
            if (message == "pick") {
                var files = new System.Collections.Generic.List<string>();
                if (e.AdditionalObjects.Count <= 12) foreach (var value in e.AdditionalObjects) {
                    var file = value as CoreWebView2File;
                    if (file == null) { files.Clear(); break; }
                    files.Add(file.Path);
                }
                Send("file", "0", json.Serialize(files));
            } else Send("editor", "0", message);
        };
        web.FrameCreated += (s,e) => {
            var frame = e.Frame;
            frame.NavigationStarting += (sender,args) => {
                Uri u;
                if (args.Uri == "about:blank" || args.Uri == "about:srcdoc") return;
                if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out u) || u.Scheme != "https" ||
                    !u.Host.StartsWith("preview-", StringComparison.Ordinal) || !u.Host.EndsWith(".sian.invalid", StringComparison.Ordinal)) {
                    args.Cancel = true;
                    return;
                }
                live = frame;
            };
            frame.Destroyed += delegate { if (live == frame) live = null; };
            frame.WebMessageReceived += (sender,args) => {
                // Frame data may ONLY resolve a pending call from this preview.
                if (live != frame) return;
                try { Send("frame", new Uri(args.Source).GetLeftPart(UriPartial.Authority), args.TryGetWebMessageAsString()); }
                catch (ArgumentException) { }
                catch (InvalidOperationException) { }
                catch (UriFormatException) { }
            };
        };
        web.ProcessFailed += (s,e) => {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                Fail(new Exception("WebView2 stopped. Please reopen Sian."));
        };
    }

    private async void Resource(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
        var defer = e.GetDeferral();
        int id = ++requestId;
        try {
            var r = e.Request;
            Uri url = new Uri(r.Uri);
            bool document = e.ResourceContext == CoreWebView2WebResourceContext.Document;
            if (r.Method == "GET" && url.Scheme == "https" && url.Host.EndsWith(".sian.invalid", StringComparison.Ordinal)) {
                var response = new TaskCompletionSource<string[]>(TaskCreationOptions.RunContinuationsAsynchronously);
                resources[id] = response;
                Send(document ? "doc" : "get", id.ToString(), json.Serialize(r.Uri));
                if (await Task.WhenAny(response.Task, Task.Delay(20000)) == response.Task) {
                    var data = await response.Task;
                    if (stopping) return;
                    int status = Int32.Parse(data[2]);
                    var stream = new MemoryStream(Convert.FromBase64String(data[4]), false);
                    e.Response = environment.CreateWebResourceResponse(stream, status, status < 400 ? "OK" : "Unavailable", json.Deserialize<string>(data[3]));
                    return;
                }
            }
            e.Response = environment.CreateWebResourceResponse(null,403,"Forbidden","");
        } catch (Exception ex) {
            if (!stopping) Fail(ex);
        } finally {
            resources.Remove(id);
            if (!stopping) defer.Complete();
        }
    }
    private void Send(string type, string id, string payload) {
        if (stopping || payload == null || payload.Contains("\n") || payload.Contains("\r")) return;
        try { output.WriteLine(type + "\t" + id + "\t" + payload); }
        catch (IOException) { Shutdown(); }
    }
    private void Shutdown() {
        stopping = true;
        Close();
    }
    private void Fail(Exception ex) {
        if (stopping) return;
        Send("fatal", "0", json.Serialize(ex.GetBaseException().Message));
        Environment.ExitCode = 1;
        Shutdown();
    }
    private void Read() {
        try {
            string line;
            while ((line = input.ReadLine()) != null) {
                var fields = line.Split(new char[]{'\t'}, 5);
                BeginInvoke(new Action<string[]>(Receive), new object[]{fields});
            }
        } finally {
            if (!IsDisposed && IsHandleCreated) BeginInvoke((Action)Shutdown);
        }
    }
    private async void Receive(string[] data) {
        if (stopping) return;
        var id = data[1];
        try {
            switch(data[0]) {
                case "boot":
                    await web.AddScriptToExecuteOnDocumentCreatedAsync(json.Deserialize<string>(data[2]));
                    web.Navigate(Editor);
                    FocusEditor();
                    return;
                case "body":
                    TaskCompletionSource<string[]> target;
                    if (resources.TryGetValue(Int32.Parse(id),out target)) target.TrySetResult(data);
                    return;
                case "reply":
                    if (web.Source == Editor) web.PostWebMessageAsJson(data[2]);
                    return;
                case "raise":
                    EnsureVisible(true);
                    Activate();
                    FocusEditor();
                    break;
                case "editor":
                    if (web.Source != Editor) throw new Exception("Editor not ready");
                    await web.ExecuteScriptAsync(json.Deserialize<string>(data[2]));
                    return;
                case "frame":
                    if (live == null) throw new Exception("미리보기가 아직 준비되지 않았어요.");
                    await live.ExecuteScriptAsync(json.Deserialize<string>(data[2]));
                    return;
                case "import":
                    if (web.Source != Editor) throw new Exception("Editor not ready");
                    var doc = json.Deserialize<dynamic>(await web.CallDevToolsProtocolMethodAsync("DOM.getDocument", "{}"));
                    int root = doc["root"]["nodeId"];
                    var inputNode = json.Deserialize<dynamic>(await web.CallDevToolsProtocolMethodAsync("DOM.querySelector", json.Serialize(new { nodeId = root, selector = "#filePicker" })));
                    int node = inputNode["nodeId"];
                    var paths = json.Deserialize<string[]>(data[2]);
                    if (paths == null || paths.Length < 1 || paths.Length > 12) throw new Exception("Check the selected files.");
                    await web.CallDevToolsProtocolMethodAsync("DOM.setFileInputFiles", json.Serialize(new {nodeId = node, files = paths}));
                    break;
#if SIAN_TEST
                // Private test builds only. The shipped host has no input or
                // capture commands and does not open a debugging port.
                case "testCapture":
                    using (var buffer = new MemoryStream()) {
                        await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,buffer);
                        Send("ok",id,json.Serialize(Convert.ToBase64String(buffer.ToArray())));
                    }
                    return;
                case "testMouse":
                case "testKey":
                    await web.CallDevToolsProtocolMethodAsync(data[0]=="testMouse"?"Input.dispatchMouseEvent":"Input.dispatchKeyEvent",data[2]);
                    break;
#endif
                case "loaded":
                    loaded = true;
                    if (closePending) {
                        closePending = false;
                        Close();
                    }
                    return;
                case "unsaved":
                    flushing = false;
                    bool english = await web.ExecuteScriptAsync("document.documentElement.lang==='en'") == "true";
                    if (MessageBox.Show(this, english ? "Saving failed. Close without saving?" : "저장을 마치지 못했어요. 저장하지 않고 닫을까요?",
                        "Sian", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes) Shutdown();
                    return;
                case "close": Shutdown(); return;
                default: throw new InvalidDataException("Unknown request");
            }
            Send("ok",id,"true");
        } catch (Exception ex) {
            if (id == "0") Fail(ex);
            else Send("error",id,json.Serialize(ex.Message));
        }
    }
}
