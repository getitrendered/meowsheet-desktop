using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("MeowSheet Studio")]
[assembly: AssemblyProduct("MeowSheet Studio")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class Launcher
{
    private static string Quote(string value) { return "\"" + value + "\""; }

    [STAThread]
    private static void Main()
    {
        using (var windowLock = new Mutex(false, @"Local\MeowSheetStudioDesktop"))
        {
            if (!windowLock.WaitOne(0))
            {
                MessageBox.Show("MeowSheet is already running.", "MeowSheet Studio");
                return;
            }
            try { while (RunDesktop()) { } }
            catch (Exception error) { MessageBox.Show(error.Message, "MeowSheet Studio", MessageBoxButtons.OK, MessageBoxIcon.Error); }
            finally { windowLock.ReleaseMutex(); }
        }
    }

    private static bool RunDesktop()
    {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var program = Path.Combine(root, "app", "node.exe");
        var script = Path.Combine(root, "app", "bootstrap.cjs");
        if (!File.Exists(program) || !File.Exists(script))
            throw new InvalidOperationException("Extract the full MeowSheet ZIP before starting the app.");

        var edge = new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                           Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                           Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) }
            .Select(p => Path.Combine(p, @"Microsoft\Edge\Application\msedge.exe")).FirstOrDefault(File.Exists);
        if (edge == null) throw new InvalidOperationException("Microsoft Edge is required for the MeowSheet desktop window.");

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
        var profile = Path.Combine(appData, "DesktopProfile");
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
                var url = "http://127.0.0.1:" + port + "/?launch=" + key;
                var browser = new ProcessStartInfo(edge,
                    "--user-data-dir=" + Quote(profile) + " --no-first-run --no-default-browser-check --disable-background-mode --window-size=1480,950 --app=" + Quote(url)) {
                    UseShellExecute = false
                };
                using (var desktop = Process.Start(browser))
                {
                    var closed = Task.Run(() => desktop.WaitForExit());
                    var command = bridge.StandardOutput.ReadLineAsync();
                    if (Task.WaitAny(closed, command) != 1 || command.Result != "RESTART") {
                        desktop.WaitForExit();
                        return false;
                    }
                    if (!desktop.HasExited)
                    {
                        desktop.CloseMainWindow();
                        if (!desktop.WaitForExit(6000)) desktop.Kill();
                        desktop.WaitForExit();
                    }
                    return true;
                }
            }
            finally
            {
                if (!bridge.HasExited) bridge.Kill();
            }
        }
    }
}
