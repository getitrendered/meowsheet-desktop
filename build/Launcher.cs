using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.Versioning;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("MeowSheet Studio")]
[assembly: AssemblyProduct("MeowSheet Studio")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: TargetFramework(".NETFramework,Version=v4.8")]

internal static class Launcher
{
    private static string Quote(string value) { return "\"" + value + "\""; }

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var workspace = WorkspaceMutex();
        using (var windowLock = new Mutex(false, workspace))
        {
            bool ownsWindow;
            try { ownsWindow = windowLock.WaitOne(0); }
            catch (AbandonedMutexException) { ownsWindow = true; }
            if (!ownsWindow)
            {
                if (File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app", "supabase.json")) && !RestoreExistingWindow())
                {
                    MessageBox.Show("Another MeowSheet copy is already running. Choose Quit MeowSheet from its Windows tray menu, then open this configured copy again.",
                        "Open configured MeowSheet", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                EventWaitHandle activation;
                if (EventWaitHandle.TryOpenExisting(workspace + "-ShowWindow", out activation))
                {
                    using (activation) activation.Set();
                }
                RestoreExistingWindow();
                return;
            }
            try
            {
                using (var activation = new EventWaitHandle(false, EventResetMode.AutoReset, workspace + "-ShowWindow"))
                    while (RunDesktop(activation)) { }
            }
            catch (Exception error) { MessageBox.Show(error.Message, "MeowSheet Studio", MessageBoxButtons.OK, MessageBoxIcon.Error); }
            finally { windowLock.ReleaseMutex(); }
        }
    }

    private delegate bool WindowVisitor(IntPtr window, IntPtr state);
    [DllImport("user32.dll")]
    private static extern bool EnumWindows(WindowVisitor visitor, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder title, int capacity);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    private static bool RestoreExistingWindow()
    {
        // This also restores the previous launcher, which does not listen for the activation event.
        if (!String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("MEOWSHEET_DATA"))) return true;
        IntPtr match = IntPtr.Zero;
        EnumWindows((window, ignored) =>
        {
            var title = new StringBuilder(64);
            if (GetWindowText(window, title, title.Capacity) == 0 || title.ToString() != "MeowSheet") return true;
            uint processId;
            GetWindowThreadProcessId(window, out processId);
            try
            {
                using (var process = Process.GetProcessById((int)processId))
                {
                    if (String.Equals(process.MainModule.FileName, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase))
                    {
                        if (match != IntPtr.Zero) { match = IntPtr.Zero; return false; }
                        match = window;
                    }
                }
            }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
            return true;
        }, IntPtr.Zero);
        if (match == IntPtr.Zero) return false;
        ShowWindowAsync(match, IsIconic(match) ? 9 : 5);
        SetForegroundWindow(match);
        return true;
    }

    private static string WorkspaceMutex()
    {
        const string name = @"Local\MeowSheetStudioDesktop";
        var configured = Environment.GetEnvironmentVariable("MEOWSHEET_DATA");
        if (String.IsNullOrWhiteSpace(configured)) return name;
        var path = Path.GetFullPath(configured).TrimEnd(Path.DirectorySeparatorChar).ToUpperInvariant();
        using (var sha = SHA256.Create())
            return name + "-" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(path))).Replace("-", "");
    }

    private static bool RunDesktop(EventWaitHandle activation)
    {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var program = Path.Combine(root, "app", "node.exe");
        var script = Path.Combine(root, "app", "bootstrap.cjs");
        if (!File.Exists(program) || !File.Exists(script))
            throw new InvalidOperationException("Extract the full MeowSheet ZIP before starting the app.");

        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        var secret = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(secret);
        var key = BitConverter.ToString(secret).Replace("-", "").ToLowerInvariant();

        var appData = Environment.GetEnvironmentVariable("MEOWSHEET_DATA");
        if (String.IsNullOrEmpty(appData))
            appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MeowSheet");
        Directory.CreateDirectory(appData);
        try { SetLaunchAtStartup(false); }
        catch (UnauthorizedAccessException) { }
        catch (System.Security.SecurityException) { }
        var profile = Path.Combine(appData, "WebViewProfile");
        var bridgeInfo = new ProcessStartInfo(program, Quote(script) + " " + port + " " + key) {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
            WorkingDirectory = Path.Combine(root, "app")
        };
        bridgeInfo.EnvironmentVariables.Remove("NODE_OPTIONS");
        using (var bridge = Process.Start(bridgeInfo))
        {
            var errors = bridge.StandardError.ReadToEndAsync();
            try
            {
                var ready = bridge.StandardOutput.ReadLineAsync();
                if (!ready.Wait(TimeSpan.FromSeconds(10)) || ready.Result != "READY")
                {
                    var detail = errors.IsCompleted ? errors.Result.Trim() : "";
                    throw new InvalidOperationException("MeowSheet could not open its database." + (detail.Length > 0 ? Environment.NewLine + detail : ""));
                }
                var origin = new Uri("http://127.0.0.1:" + port);
                bool restart = false;
                using (var desktop = new DesktopWindow(origin, key, profile))
                {
                    desktop.Shown += async (sender, args) =>
                    {
                        if (await bridge.StandardOutput.ReadLineAsync() != "RESTART" || desktop.IsDisposed) return;
                        restart = true;
                        desktop.Quit();
                    };
                    RegisteredWaitHandle watch = null;
                    desktop.Shown += (sender, args) =>
                    {
                        watch = ThreadPool.RegisterWaitForSingleObject(activation, (state, timedOut) =>
                        {
                            try { desktop.BeginInvoke((Action)desktop.ShowFromTray); }
                            catch (InvalidOperationException) { }
                        }, null, Timeout.Infinite, false);
                    };
                    try { Application.Run(desktop); }
                    finally { if (watch != null) watch.Unregister(null); }
                }
                return restart;
            }
            finally
            {
                if (!bridge.HasExited) bridge.Kill();
            }
        }
    }

    internal static bool LaunchAtStartup()
    {
        if (!String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("MEOWSHEET_DATA"))) return false;
        using (var startup = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
            return startup != null && String.Equals(startup.GetValue("MeowSheetDesktop") as string,
                Quote(Application.ExecutablePath), StringComparison.OrdinalIgnoreCase);
    }

    internal static void SetLaunchAtStartup(bool enable)
    {
        if (!String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("MEOWSHEET_DATA"))) return;
        using (var startup = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
        {
            if (enable) startup.SetValue("MeowSheetDesktop", Quote(Application.ExecutablePath), RegistryValueKind.String);
            else if (LaunchAtStartup()) startup.DeleteValue("MeowSheetDesktop", false);
        }
    }

}

internal sealed class DesktopWindow : Form
{
    private readonly WebView2 web = new WebView2();
    private readonly NotifyIcon notifications = new NotifyIcon();
    private readonly System.Windows.Forms.Timer background = new System.Windows.Forms.Timer { Interval = 5000 };
    private readonly Uri origin;
    private readonly string key;
    private readonly string profile;
    private FormWindowState previousState;
    private bool fullScreen;
    private bool quitting;
    private bool checkingClose;
    private bool tabMode;
    private Rectangle regularBounds;
    private FormWindowState regularState;
    private string notificationPage = "notice";
    private StickerWindow stickerWindow;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    internal DesktopWindow(Uri origin, string key, string profile)
    {
        this.origin = origin;
        this.key = key;
        this.profile = profile;
        Text = "MeowSheet";
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        var artwork = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "MeowSheet.Brand.ico");
        Icon = File.Exists(artwork) ? new Icon(artwork) : System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        notifications.Icon = Icon;
        notifications.Text = "MeowSheet";
        notifications.Visible = true;
        notifications.BalloonTipClicked += OpenNotification;
        notifications.DoubleClick += (sender, args) => ShowFromTray();
        var tray = new ContextMenuStrip();
        tray.Items.Add("Open MeowSheet", null, (sender, args) => ShowFromTray());
        tray.Items.Add("Quit MeowSheet", null, (sender, args) => Quit());
        notifications.ContextMenuStrip = tray;
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1480, 950);
        MinimumSize = new Size(760, 480);
        BackColor = Color.FromArgb(248, 251, 248);
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Shown += Open;
    }

    protected override void OnHandleCreated(EventArgs args)
    {
        base.OnHandleCreated(args);
        int light = 0, background = 0x00f8f3ef, text = 0x00374829;
        DwmSetWindowAttribute(Handle, 20, ref light, sizeof(int));
        DwmSetWindowAttribute(Handle, 35, ref background, sizeof(int));
        DwmSetWindowAttribute(Handle, 36, ref text, sizeof(int));
    }

    protected override void OnLoad(EventArgs args)
    {
        base.OnLoad(args);
        var area = Screen.FromControl(this).WorkingArea;
        if (Width <= area.Width && Height <= area.Height) return;
        var width = Math.Min(Width, area.Width);
        var height = Math.Min(Height, area.Height);
        Bounds = new Rectangle(area.Left + (area.Width - width) / 2, area.Top + (area.Height - height) / 2, width, height);
    }

    private async void Open(object sender, EventArgs args)
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var core = web.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.NavigationStarting += (view, navigation) =>
            {
                Uri target;
                if (!Uri.TryCreate(navigation.Uri, UriKind.Absolute, out target) ||
                    target.GetLeftPart(UriPartial.Authority) != origin.GetLeftPart(UriPartial.Authority))
                    navigation.Cancel = true;
            };
            core.NewWindowRequested += (view, request) => request.Handled = true;
            core.WebMessageReceived += ReceiveNotification;
            core.NavigationCompleted += (view, completed) =>
            {
                if (!completed.IsSuccess) return;
                PublishStartupPreference();
                core.ExecuteScriptAsync("window.desktopTabModeAvailable?.()");
            };
            core.ContainsFullScreenElementChanged += (view, change) => SetFullScreen(core.ContainsFullScreenElement);
            background.Tick += CheckBackground;
            background.Start();
            core.Navigate(new Uri(origin, "/?launch=" + key).AbsoluteUri);
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            MessageBox.Show(this, error.Message, "Could not open MeowSheet", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private async void CheckBackground(object sender, EventArgs args)
    {
        if (web.CoreWebView2 == null || IsDisposed) return;
        var isHidden = !Visible || WindowState == FormWindowState.Minimized;
        var isBackground = isHidden || GetForegroundWindow() != Handle;
        try
        {
            await web.CoreWebView2.ExecuteScriptAsync("window.checkDesktopBackground && window.checkDesktopBackground(" +
                (isBackground ? "true" : "false") + "," + (isHidden ? "true" : "false") + ")");
        }
        catch (InvalidOperationException) { }
    }

    private async void PublishStartupPreference()
    {
        if (web.CoreWebView2 == null || IsDisposed) return;
        var enabled = Launcher.LaunchAtStartup() ? "true" : "false";
        try { await web.CoreWebView2.ExecuteScriptAsync("window.desktopStartupChanged && window.desktopStartupChanged(" + enabled + ")"); }
        catch (InvalidOperationException) { }
    }

    private async void ReceiveNotification(object sender, CoreWebView2WebMessageReceivedEventArgs notification)
    {
        Uri source;
        if (!Uri.TryCreate(notification.Source, UriKind.Absolute, out source) ||
            source.GetLeftPart(UriPartial.Authority) != origin.GetLeftPart(UriPartial.Authority)) return;
        string message;
        try { message = notification.TryGetWebMessageAsString(); }
        catch (ArgumentException) { return; }
        var fields = message.Split(new[] { '\n' }, 3);
        if (fields.Length != 3) return;
        if (fields[0] == "tab-mode" && (fields[1] == "on" || fields[1] == "off"))
        {
            SetTabMode(fields[1] == "on");
            try { await web.CoreWebView2.ExecuteScriptAsync("window.desktopTabModeChanged?.(" + (tabMode ? "true" : "false") + ")"); }
            catch (InvalidOperationException) { }
            return;
        }
        if (fields[0] == "startup" && fields[1] == "off")
        {
            try { Launcher.SetLaunchAtStartup(false); }
            catch (UnauthorizedAccessException) { }
            catch (System.Security.SecurityException) { }
            PublishStartupPreference();
            return;
        }
        if (fields[0] == "reaction" && Regex.IsMatch(fields[1], "^[a-z-]{3,40}$"))
        {
            if (stickerWindow != null && !stickerWindow.IsDisposed) stickerWindow.Close();
            stickerWindow = new StickerWindow(web.CoreWebView2.Environment,
                new Uri(origin, "/reactions/overlay?sticker=" + fields[1]));
            stickerWindow.Show();
            System.Media.SystemSounds.Asterisk.Play();
            return;
        }
        if (fields[0] != "notice" && fields[0] != "update") return;
        notificationPage = fields[0];
        var title = fields[1].Substring(0, Math.Min(fields[1].Length, 63));
        var body = fields[2].Trim();
        if (body.Length > 240) body = body.Substring(0, 237) + "...";
        notifications.ShowBalloonTip(7000, title, body, ToolTipIcon.None);
    }

    private async void OpenNotification(object sender, EventArgs args)
    {
        ShowFromTray();
        if (web.CoreWebView2 != null)
            await web.CoreWebView2.ExecuteScriptAsync("window.openDesktopNotification('" + notificationPage + "')");
    }

    internal void ShowFromTray()
    {
        if (quitting || IsDisposed) return;
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    internal void Quit()
    {
        quitting = true;
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        if (!quitting && args.CloseReason == CloseReason.UserClosing)
        {
            args.Cancel = true;
            CheckClose();
        }
        base.OnFormClosing(args);
    }

    private async void CheckClose()
    {
        if (checkingClose) return;
        checkingClose = true;
        try
        {
            var core = web.CoreWebView2;
            if (core != null && await core.ExecuteScriptAsync("window.canCloseMeowSheet?.() ?? true") == "false")
            {
                MessageBox.Show(this, "Finish or cancel your pending edit before closing MeowSheet.", "MeowSheet",
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
        }
        catch (InvalidOperationException) { }
        finally { checkingClose = false; }
        if (!IsDisposed) BeginInvoke((Action)Quit);
    }

    protected override void OnFormClosed(FormClosedEventArgs args)
    {
        background.Dispose();
        if (stickerWindow != null && !stickerWindow.IsDisposed) stickerWindow.Close();
        notifications.ContextMenuStrip.Dispose();
        notifications.Dispose();
        base.OnFormClosed(args);
    }

    private void SetFullScreen(bool enabled)
    {
        if (enabled == fullScreen) return;
        fullScreen = enabled;
        if (enabled)
        {
            previousState = WindowState;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = previousState;
        }
    }

    private void SetTabMode(bool enabled)
    {
        if (tabMode == enabled) return;
        if (fullScreen) SetFullScreen(false);
        tabMode = enabled;
        if (enabled)
        {
            regularState = WindowState;
            regularBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            WindowState = FormWindowState.Normal;
            var area = Screen.FromControl(this).WorkingArea;
            MinimumSize = new Size(320, 240);
            var size = new Size(Math.Min(480, area.Width), Math.Min(540, area.Height));
            Bounds = new Rectangle(area.Right - size.Width - 12, area.Top + 12, size.Width, size.Height);
            TopMost = true;
            Text = "MeowSheet · Tab mode";
        }
        else
        {
            TopMost = false;
            MinimumSize = new Size(760, 480);
            Bounds = regularBounds;
            WindowState = regularState;
            Text = "MeowSheet";
        }
    }
}

internal sealed class StickerWindow : Form
{
    private readonly WebView2 web = new WebView2();
    private readonly System.Windows.Forms.Timer dismiss = new System.Windows.Forms.Timer { Interval = 7000 };

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            var parameters = base.CreateParams;
            parameters.ExStyle |= 0x08000000; // WS_EX_NOACTIVATE
            return parameters;
        }
    }

    internal StickerWindow(CoreWebView2Environment environment, Uri url)
    {
        Text = "MeowSheet Cat Reaction Ping";
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        ClientSize = new Size(290, 280);
        var workArea = Screen.FromPoint(Cursor.Position).WorkingArea;
        Location = new Point(workArea.Right - Width - 18, workArea.Bottom - Height - 18);
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = Color.FromArgb(248, 251, 248);
        Controls.Add(web);
        dismiss.Tick += (sender, args) => Close();
        Shown += async (sender, args) =>
        {
            Location = new Point(workArea.Right - Width - 18, workArea.Bottom - Height - 18);
            dismiss.Start();
            try
            {
                await web.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var core = web.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.NavigationStarting += (view, nav) => { if (nav.Uri != url.AbsoluteUri) nav.Cancel = true; };
                core.NewWindowRequested += (view, popup) => popup.Handled = true;
                core.Navigate(url.AbsoluteUri);
            }
            catch (Exception) { if (!IsDisposed) Close(); }
        };
    }

    protected override void OnFormClosed(FormClosedEventArgs args)
    {
        dismiss.Dispose();
        base.OnFormClosed(args);
    }
}
