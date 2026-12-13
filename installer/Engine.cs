using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using Microsoft.Win32;

namespace VigilSetup
{
    /// <summary>Installation, mise à jour et désinstallation de Rempart (par utilisateur, sans droits administrateur).</summary>
    internal static class Engine
    {
        public const string AppName = "Rempart";
        public const string ExeName = "Rempart.exe";
        public const string UninstallerName = "Désinstaller Rempart.exe";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Rempart";
        // Ancien nom de l'application (jusqu'à la 1.0.2) : remplacé à la mise à jour.
        const string LegacyName = "Vigil";
        const string LegacyUninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Vigil";
        static readonly byte[] Magic = Encoding.ASCII.GetBytes("VIGILPK1");

        public static string Version
        {
            get
            {
                var v = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>();
                var s = v != null ? v.InformationalVersion : "2.0.0";
                var plus = s.IndexOf('+');
                return plus > 0 ? s.Substring(0, plus) : s;
            }
        }

        public static string SelfPath => Process.GetCurrentProcess().MainModule.FileName;

        public static string DefaultDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", AppName);

        public static string InstalledDir
        {
            get
            {
                try
                {
                    using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey))
                    {
                        var p = k?.GetValue("InstallLocation") as string;
                        if (!string.IsNullOrEmpty(p) && File.Exists(Path.Combine(p, ExeName))) return p;
                    }
                }
                catch { }
                return null;
            }
        }

        public static string UserDataDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), AppName);

        /* ───────── Charge utile (archive zip ajoutée à la fin de l'exécutable) ───────── */

        public static bool TryPayload(out long offset, out long length)
        {
            offset = length = 0;
            try
            {
                using (var fs = File.OpenRead(SelfPath))
                {
                    if (fs.Length < 16) return false;
                    fs.Seek(-16, SeekOrigin.End);
                    var tail = new byte[16];
                    fs.Read(tail, 0, 16);
                    if (!tail.Skip(8).SequenceEqual(Magic)) return false;
                    length = BitConverter.ToInt64(tail, 0);
                    offset = fs.Length - 16 - length;
                    return length > 0 && offset > 0;
                }
            }
            catch { return false; }
        }

        public static bool HasPayload => TryPayload(out _, out _);

        /* ───────── Installation ───────── */

        public static void Install(string dir, bool desktopShortcut, bool isUpdate, bool test, Action<double, string> progress, CancellationToken ct)
        {
            if (!TryPayload(out var offset, out var length)) throw new InvalidOperationException("Programme d'installation incomplet.");
            progress(0.01, "Préparation…");
            CloseRunning(dir);
            if (Directory.Exists(dir) && Directory.EnumerateFileSystemEntries(dir).Any() && !File.Exists(Path.Combine(dir, ExeName)))
                throw new InvalidOperationException("Ce dossier contient déjà d’autres fichiers. Choisissez un dossier vide ou un dossier « Rempart ».");
            Directory.CreateDirectory(dir);
            progress(0.03, "Nettoyage de l'ancienne version…");
            CleanDir(dir);

            using (var fs = File.OpenRead(SelfPath))
            using (var sub = new SubStream(fs, offset, length))
            using (var zip = new ZipArchive(sub, ZipArchiveMode.Read))
            {
                long total = zip.Entries.Sum(e => e.Length), done = 0;
                var buffer = new byte[1 << 16];
                var root = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
                foreach (var e in zip.Entries)
                {
                    ct.ThrowIfCancellationRequested();
                    var target = Path.GetFullPath(Path.Combine(dir, e.FullName));
                    if (!target.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                    if (string.IsNullOrEmpty(e.Name)) { Directory.CreateDirectory(target); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    using (var src = e.Open())
                    using (var dst = File.Create(target))
                    {
                        int n;
                        while ((n = src.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            dst.Write(buffer, 0, n);
                            done += n;
                            progress(0.05 + 0.88 * done / Math.Max(1, total), "Installation de " + Shorten(e.FullName));
                        }
                    }
                }
            }

            progress(0.95, "Finalisation…");
            WriteUninstaller(dir, offset);
            if (!test)
            {
                bool hadLegacyDesktop = File.Exists(LegacyLink(Environment.SpecialFolder.DesktopDirectory));
                CreateShortcut(StartMenuLink, Path.Combine(dir, ExeName), dir);
                if (desktopShortcut || hadLegacyDesktop) CreateShortcut(DesktopLink, Path.Combine(dir, ExeName), dir);
                Register(dir);
                RemoveLegacy(dir);
            }
            progress(1, "Terminé");
        }

        static string Shorten(string p)
        {
            var name = p.Replace('/', '\\');
            return name.Length > 44 ? "…" + name.Substring(name.Length - 43) : name;
        }

        static void WriteUninstaller(string dir, long stubLength)
        {
            var dest = Path.Combine(dir, UninstallerName);
            using (var src = File.OpenRead(SelfPath))
            using (var dst = File.Create(dest))
            {
                var buf = new byte[1 << 16];
                long left = stubLength;
                while (left > 0)
                {
                    int n = src.Read(buf, 0, (int)Math.Min(buf.Length, left));
                    if (n <= 0) break;
                    dst.Write(buf, 0, n);
                    left -= n;
                }
            }
        }

        public static void CloseRunning(string dir, int pid = 0, string process = AppName)
        {
            if (pid > 0)
            {
                try { var p = Process.GetProcessById(pid); if (!p.WaitForExit(15000)) p.Kill(); } catch { }
            }
            var full = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            foreach (var p in Process.GetProcessesByName(process))
            {
                try
                {
                    var path = p.MainModule.FileName;
                    if (!path.StartsWith(full, StringComparison.OrdinalIgnoreCase)) continue;
                    p.CloseMainWindow();
                    if (!p.WaitForExit(4000)) { p.Kill(); p.WaitForExit(4000); }
                }
                catch { }
            }
        }

        static void CleanDir(string dir)
        {
            foreach (var attempt in Enumerable.Range(0, 6))
            {
                try
                {
                    foreach (var f in Directory.GetFiles(dir)) File.Delete(f);
                    foreach (var d in Directory.GetDirectories(dir)) Directory.Delete(d, true);
                    return;
                }
                catch when (attempt < 5) { Thread.Sleep(600); }
            }
        }

        /* ───────── Ancienne installation « Vigil » ───────── */

        static string LegacyLink(Environment.SpecialFolder f) => Path.Combine(Environment.GetFolderPath(f), LegacyName + ".lnk");

        /// <summary>Ferme et supprime l'ancienne application (dossier, raccourcis, démarrage auto, inscription). Les données sont reprises par l'app.</summary>
        static void RemoveLegacy(string newDir)
        {
            string old = null;
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(LegacyUninstallKey))
                    old = k?.GetValue("InstallLocation") as string;
            }
            catch { }
            if (string.IsNullOrEmpty(old)) old = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", LegacyName);
            var same = string.Equals(Path.GetFullPath(old).TrimEnd('\\'), Path.GetFullPath(newDir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
            if (!same && File.Exists(Path.Combine(old, LegacyName + ".exe")))
            {
                CloseRunning(old, 0, LegacyName);
                try { CleanDir(old); Directory.Delete(old, true); } catch { }
            }
            foreach (var f in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory })
                try { var l = LegacyLink(f); if (File.Exists(l)) File.Delete(l); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(LegacyUninstallKey, false); } catch { }
            try
            {
                using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) k.DeleteValue(LegacyName, false);
                using (var k = Registry.CurrentUser.CreateSubKey(ApprovedKey)) k.DeleteValue(LegacyName, false);
            }
            catch { }
        }

        /* ───────── Raccourcis et inscription Windows ───────── */

        public static string StartMenuLink => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), AppName + ".lnk");
        public static string DesktopLink => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppName + ".lnk");

        static void CreateShortcut(string link, string target, string workDir)
        {
            var type = Type.GetTypeFromProgID("WScript.Shell");
            var shell = Activator.CreateInstance(type);
            try
            {
                var sc = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { link });
                var st = sc.GetType();
                st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
                st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
                st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { target + ",0" });
                st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "Rempart — bot Discord multi-serveurs" });
                st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
                System.Runtime.InteropServices.Marshal.FinalReleaseComObject(sc);
            }
            finally { System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell); }
        }

        static void Register(string dir)
        {
            long size = 0;
            try { size = new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024; } catch { }
            using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                var un = Path.Combine(dir, UninstallerName);
                k.SetValue("DisplayName", AppName);
                k.SetValue("DisplayVersion", Version);
                k.SetValue("Publisher", "PrimeSyntax");
                k.SetValue("DisplayIcon", Path.Combine(dir, ExeName) + ",0");
                k.SetValue("InstallLocation", dir);
                k.SetValue("UninstallString", "\"" + un + "\" --uninstall");
                k.SetValue("QuietUninstallString", "\"" + un + "\" --uninstall --silent");
                k.SetValue("URLInfoAbout", "https://github.com/PrimeSyntaxTiktok/VIGIL");
                k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, size), RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            SetAutostart(dir, true);
        }

        /* ───────── Démarrage avec Windows (obligatoire : le bot doit tourner) ───────── */

        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string ApprovedKey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

        static void SetAutostart(string dir, bool on)
        {
            try
            {
                using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    if (on) k.SetValue(AppName, "\"" + Path.Combine(dir, ExeName) + "\" --hidden");
                    else k.DeleteValue(AppName, false);
                }
                using (var k = Registry.CurrentUser.CreateSubKey(ApprovedKey))
                {
                    // 02 00 … = activé (une désactivation depuis le Gestionnaire des tâches écrit 03)
                    if (on) k.SetValue(AppName, new byte[] { 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 }, RegistryValueKind.Binary);
                    else k.DeleteValue(AppName, false);
                }
            }
            catch { }
        }

        /* ───────── Désinstallation ───────── */

        public static void Uninstall(string dir, bool removeData, Action<double, string> progress)
        {
            progress(0.1, "Fermeture de Rempart…");
            CloseRunning(dir);
            progress(0.3, "Suppression des fichiers…");
            if (File.Exists(Path.Combine(dir, ExeName)))
                try { CleanDir(dir); Directory.Delete(dir, true); } catch { }
            progress(0.7, "Suppression des raccourcis…");
            foreach (var l in new[] { StartMenuLink, DesktopLink }) try { if (File.Exists(l)) File.Delete(l); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); } catch { }
            SetAutostart(dir, false);
            if (removeData)
            {
                progress(0.85, "Suppression des données locales…");
                try { if (Directory.Exists(UserDataDir)) Directory.Delete(UserDataDir, true); } catch { }
            }
            progress(1, "Terminé");
        }

        /// <summary>Le désinstallateur se copie dans %TEMP% pour pouvoir supprimer son propre dossier.</summary>
        public static bool RelaunchFromTemp(string[] args)
        {
            var self = SelfPath;
            var temp = Path.GetTempPath();
            if (self.StartsWith(temp, StringComparison.OrdinalIgnoreCase)) return false;
            var dir = Path.GetDirectoryName(self);
            var copy = Path.Combine(temp, "Rempart-uninstall-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
            File.Copy(self, copy, true);
            var rest = string.Join(" ", args.Select(a => "\"" + a + "\""));
            Process.Start(new ProcessStartInfo(copy, rest + " --dir \"" + dir + "\"") { UseShellExecute = false });
            return true;
        }

        public static void ScheduleSelfDelete()
        {
            try
            {
                var self = SelfPath;
                if (!self.StartsWith(Path.GetTempPath(), StringComparison.OrdinalIgnoreCase)) return;
                Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 > nul & del /f /q \"" + self + "\"") { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden });
            }
            catch { }
        }

        public static void Launch(string dir)
        {
            try { Process.Start(new ProcessStartInfo(Path.Combine(dir, ExeName)) { WorkingDirectory = dir, UseShellExecute = true }); } catch { }
        }
    }

    /// <summary>Vue en lecture seule d'une portion d'un flux (la charge utile zip).</summary>
    internal sealed class SubStream : Stream
    {
        readonly Stream inner; readonly long start, len; long pos;
        public SubStream(Stream inner, long start, long len) { this.inner = inner; this.start = start; this.len = len; }
        public override bool CanRead => true;
        public override bool CanSeek => true;
        public override bool CanWrite => false;
        public override long Length => len;
        public override long Position { get => pos; set => pos = Math.Max(0, Math.Min(len, value)); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (pos >= len) return 0;
            count = (int)Math.Min(count, len - pos);
            inner.Seek(start + pos, SeekOrigin.Begin);
            int n = inner.Read(buffer, offset, count);
            pos += n;
            return n;
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            Position = origin == SeekOrigin.Begin ? offset : origin == SeekOrigin.Current ? pos + offset : len + offset;
            return pos;
        }
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
