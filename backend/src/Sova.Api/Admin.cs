using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using Npgsql;

namespace Sova.Api;

/// <summary>Administracija → Varnostna kopija: a copy of SOVA's database now, kept on the server and downloadable, as in GNEZDO.
/// The nightly copy (install.sh) is made by the server itself and lies elsewhere, where SOVA cannot read.</summary>
public static partial class Admin
{
    private const int Keep = 10;
    [GeneratedRegex(@"^sova-\d{4}-\d\d-\d\d-\d{6}\.dump$")] private static partial Regex Name();
    private static string Dir(IConfiguration cfg) => Path.Combine(cfg["Sova:DataDir"] is { Length: > 0 } d ? d : Path.Combine(AppContext.BaseDirectory, "data"), "backups");
    private static List<FileInfo> Files(string dir) => Directory.Exists(dir) ? new DirectoryInfo(dir).EnumerateFiles("sova-*.dump").Where(f => Name().IsMatch(f.Name)).OrderByDescending(f => f.Name, StringComparer.Ordinal).ToList() : [];
    private static object View(FileInfo f) => new { name = f.Name, size = f.Length, at = f.LastWriteTimeUtc };
    private static readonly SemaphoreSlim One = new(1);

    private static async Task<FileInfo> Backup(IConfiguration cfg, ILogger log, CancellationToken ct)
    {
        var dir = Directory.CreateDirectory(Dir(cfg)).FullName;
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(dir, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);   // passwords' hashes and the key of KOS are in it
        var pg = new NpgsqlConnectionStringBuilder(cfg.GetConnectionString("Sova"));
        await One.WaitAsync(ct);
        try
        {
            var file = Path.Combine(dir, $"sova-{DateTime.Now.ToString("yyyy-MM-dd-HHmmss", CultureInfo.InvariantCulture)}.dump");
            var i = new ProcessStartInfo("pg_dump") { RedirectStandardError = true };
            foreach (var a in new[] { "-Fc", "-w", "-f", file + ".part", "-h", pg.Host ?? "localhost", "-p", pg.Port.ToString(CultureInfo.InvariantCulture), "-U", pg.Username ?? "sova", pg.Database ?? "sova" }) i.ArgumentList.Add(a);
            i.Environment["PGPASSWORD"] = pg.Password;
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
            stop.CancelAfter(TimeSpan.FromMinutes(5));
            Process p;
            try { p = Process.Start(i)!; }
            catch (System.ComponentModel.Win32Exception e) { log.LogWarning(e, "pg_dump does not start"); throw new Refused("backupFailed", null, 500); }
            using (p)
            {
                string err;
                try { err = await p.StandardError.ReadToEndAsync(stop.Token); await p.WaitForExitAsync(stop.Token); }
                catch (OperationCanceledException) { p.Kill(true); File.Delete(file + ".part"); throw new Refused("backupFailed", null, 500); }
                if (p.ExitCode != 0) { log.LogWarning("The backup failed: {Error}", err); File.Delete(file + ".part"); throw new Refused("backupFailed", null, 500); }
            }
            File.Move(file + ".part", file, true);
            foreach (var old in Files(dir).Skip(Keep)) old.Delete();
            return new FileInfo(file);
        }
        finally { One.Release(); }
    }

    public static void MapAdmin(WebApplication app)
    {
        var g = app.MapGroup("/api/admin/backups").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", (IConfiguration cfg) => Results.Ok(new { folder = Dir(cfg), keep = Keep, files = Files(Dir(cfg)).Select(View) }));
        g.MapPost("", async (IConfiguration cfg, HttpContext x, ILoggerFactory lf, CancellationToken ct) =>
        {
            var log = lf.CreateLogger("Sova.Admin");
            var f = await Backup(cfg, log, ct);
            log.LogInformation("Backup {File} by {User}", f.Name, x.User.Identity?.Name);
            return Results.Ok(View(f));
        });
        g.MapGet("/{name}", (string name, IConfiguration cfg) =>
            Files(Dir(cfg)).Find(f => f.Name == name) is { } f ? Results.File(f.FullName, "application/octet-stream", f.Name) : throw new Refused("notFound", null, 404));
    }
}
