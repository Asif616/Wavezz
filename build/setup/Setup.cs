using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup
{
    // The GUID electron-builder already derives for app.wavezz.desktop.
    private const string InstallKey = @"Software\a2f7f650-f247-5749-8cf4-82faf74a50bf";
    private const string UninstallerName = "Uninstall Wavezz.exe";
    private const int PayloadSuccess = 42;
    internal static readonly string Version = FileVersionInfo.GetVersionInfo(Application.ExecutablePath).ProductVersion;

    [STAThread]
    private static int Main(string[] args)
    {
#if WAVEZZ_UNINSTALLER
        if (args.Length != 2) return 1;
        var hive = args[0] == "all" ? RegistryHive.LocalMachine : RegistryHive.CurrentUser;
        var location = RegisteredLocation(hive);
        if (location == null || !SamePath(location, args[1])) return 1;
#else
        if (args.Length > 0 && HasArg(args, "/S"))
        {
            try
            {
                bool restart = HasArg(args, "/restart");
                string installed = Install(null, HasArg(args, "/machine"), restart);
                if (restart) LaunchInstalled(installed);
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }
#endif
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
#if WAVEZZ_UNINSTALLER
        Application.Run(new SetupWindow(location, () => Remove(hive, location)));
#else
        Application.Run(new SetupWindow(ExistingLocation()));
#endif
        return 0;
    }

    private static string RegisteredLocation(RegistryHive hive)
    {
        using (var root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
        using (var key = root.OpenSubKey(InstallKey))
            return key == null ? null : key.GetValue("InstallLocation") as string;
    }

    private static bool SamePath(string first, string second)
    {
        return String.Equals(Path.GetFullPath(first).TrimEnd('\\'), Path.GetFullPath(second).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
    }

    internal static string ExistingLocation()
    {
        return RegisteredLocation(RegistryHive.CurrentUser) ?? RegisteredLocation(RegistryHive.LocalMachine);
    }

    internal static string DefaultLocation()
    {
        // The same per-user Programs known folder used by NSIS, without creating it during preview.
        Guid userProgramFiles = new Guid("5CD7AEE2-2219-4A67-B85D-6C9CE15660CB");
        IntPtr result;
        var status = SHGetKnownFolderPath(ref userProgramFiles, 0x4000, IntPtr.Zero, out result);
        try
        {
            var programs = status == 0 ? Marshal.PtrToStringUni(result) : null;
            if (String.IsNullOrEmpty(programs))
                programs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs");
            return Path.Combine(programs, "Wavezz");
        }
        finally
        {
            if (result != IntPtr.Zero) Marshal.FreeCoTaskMem(result);
        }
    }

    private static bool HasArg(string[] args, string name)
    {
        for (int i = 0; i < args.Length; i++)
        {
            if (String.Equals(args[i], name, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private static void LaunchInstalled(string path)
    {
        if (path == null) return;
        try
        {
            Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
        }
        catch
        {
            // The install succeeded; the user can still launch Wavezz manually.
        }
    }

    private static void WaitForWavezzExit(int timeoutSeconds)
    {
        DateTime deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (DateTime.UtcNow < deadline)
        {
            Process[] running = Process.GetProcessesByName("Wavezz");
            bool any = false;
            foreach (Process process in running)
            {
                any = true;
                process.Dispose();
            }
            if (!any) return;
            Thread.Sleep(250);
        }
    }

    private static bool IsAdministrator()
    {
        using (var identity = WindowsIdentity.GetCurrent())
            return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
    }

    private static void RequireWavezzClosed()
    {
        var running = Process.GetProcessesByName("Wavezz");
        foreach (var process in running) process.Dispose();
        if (running.Length > 0)
            throw new InvalidOperationException("Close the player, then try again.");
    }

    internal static string Install(string destination, bool machine = false, bool waitForExit = false)
    {
        if (waitForExit) WaitForWavezzExit(30);
        RequireWavezzClosed();
        var userLocation = RegisteredLocation(RegistryHive.CurrentUser);
        var machineLocation = RegisteredLocation(RegistryHive.LocalMachine);
        machine = machine || (userLocation == null && machineLocation != null);
        if (machine && !IsAdministrator())
        {
            using (var elevated = Process.Start(new ProcessStartInfo(Application.ExecutablePath, "/S /machine" + (waitForExit ? " /restart" : ""))
            {
                UseShellExecute = true,
                Verb = "runas"
            }))
            {
                elevated.WaitForExit();
                if (elevated.ExitCode != 0) throw new InvalidOperationException("The update could not finish. Try again.");
            }
            return InstalledExecutable(true);
        }

        if (destination != null && userLocation == null && machineLocation == null)
        {
            if (File.Exists(destination) ||
                (Directory.Exists(destination) &&
                 ((File.GetAttributes(destination) & FileAttributes.ReparsePoint) != 0 ||
                  Directory.GetFileSystemEntries(destination).Length != 0)))
                throw new InvalidOperationException("Choose a parent folder without an existing Wavezz folder.");
        }
        else destination = null;

        var scratch = CreateScratch();
        var payload = Path.Combine(scratch, "WavezzInstaller.exe");
        try
        {
            using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream("Wavezz.Installer"))
            {
                if (source == null) throw new InvalidOperationException("This installer is incomplete. Download a fresh copy.");
                using (var target = new FileStream(payload, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    source.CopyTo(target);
            }
            var switches = machine ? "/S /allusers" : "/S /currentuser";
            // NSIS requires an unquoted /D switch at the end, even when it contains spaces.
            if (destination != null) switches += " /D=" + destination;
            var code = RunQuietly(payload, switches, scratch);
            if (code != PayloadSuccess)
                throw new InvalidOperationException("Installation didn’t finish (code " + code + "). Try again.");
            return InstalledExecutable(machine);
        }
        finally
        {
            CleanScratch(scratch, payload);
        }
    }

    private static void Remove(RegistryHive hive, string location)
    {
        RequireWavezzClosed();
        var registered = RegisteredLocation(hive);
        if (registered == null || !SamePath(registered, location))
            throw new InvalidOperationException("This installation could not be found.");
        var machine = hive == RegistryHive.LocalMachine;
        if (machine && !IsAdministrator())
            throw new InvalidOperationException("Run the uninstaller as an administrator, then try again.");

        var scratch = CreateScratch();
        var payload = Path.Combine(scratch, "WavezzUninstaller.exe");
        try
        {
            File.Copy(Path.Combine(registered, UninstallerName), payload);
            // Run the real uninstaller from outside the app folder and let it keep app data.
            var switches = machine ? "/S /allusers" : "/S /currentuser";
            var code = RunQuietly(payload, switches + " _?=" + registered, scratch);
            if (code != 0 || RegisteredLocation(hive) != null || File.Exists(Path.Combine(registered, "Wavezz.exe")))
                throw new InvalidOperationException("Some files couldn’t be removed. Close the player and try again.");
        }
        finally
        {
            CleanScratch(scratch, payload);
        }
    }

    private static string CreateScratch()
    {
        return Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "WavezzSetup-" + Guid.NewGuid().ToString("N"))).FullName;
    }

    private static void CleanScratch(string scratch, string payload)
    {
        try { File.Delete(payload); Directory.Delete(scratch); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static int RunQuietly(string executable, string args, string scratch)
    {
        using (var child = Process.Start(new ProcessStartInfo(executable, args)
        {
            UseShellExecute = false,
            WorkingDirectory = scratch
        }))
        {
            child.WaitForExit();
            return child.ExitCode;
        }
    }

    private static string InstalledExecutable(bool machine)
    {
        var location = RegisteredLocation(machine ? RegistryHive.LocalMachine : RegistryHive.CurrentUser);
        var path = location == null ? null : Path.Combine(location, "Wavezz.exe");
        if (path == null || !File.Exists(path))
            throw new InvalidOperationException("The app wasn’t found after setup. Try again.");
        return path;
    }

    [DllImport("shell32.dll")]
    private static extern int SHGetKnownFolderPath(ref Guid folderId, uint flags, IntPtr token, out IntPtr path);
}
