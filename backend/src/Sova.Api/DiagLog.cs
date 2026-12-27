using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Sova.Api;

/// <summary>Nastavitve → Diagnostični dnevnik, as in GNEZDO and KOS: what happened on the server and in the browsers, one JSON line per event in a file
/// per day (data/logs/sova-2026-12-27.log), so that a problem can be looked at afterwards. Kept 30 days and at most 200 MB; it can be switched off (the
/// switch lies in the same folder, so it holds for the whole server and after a restart). Writing never stops SOVA: a line that cannot be written is
/// skipped. Names of orders, drawings and users are in it; passwords, keys, contents of files and why somebody is absent never are.</summary>
public sealed class DiagLog
{
    public const int KeepDays = 30;
    private const long MaxBytes = 200L * 1024 * 1024, MaxDay = MaxBytes / 2;   // a day that goes wrong over and over does not push out all the others
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly Lock _gate = new();
    private readonly TimeZoneInfo _zone;
    private readonly string _dir;
    private string _day = "";
    private long _size;
    private volatile bool _enabled;

    public string Dir => _dir;
    public bool Enabled => _enabled;
    private string Switch => Path.Combine(_dir, "diagnostics.json");
    private DateTimeOffset Now => TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, _zone);
    private static string Day(DateTimeOffset t) => t.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private string FileOf(string day) => Path.Combine(_dir, $"sova-{day}.log");

    public DiagLog(string dir, string zone)
    {
        _dir = Path.GetFullPath(dir);
        _zone = TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var z) ? z : TimeZoneInfo.Local;
        try
        {
            Directory.CreateDirectory(_dir);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(_dir, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        try { _enabled = JsonNode.Parse(File.ReadAllText(Switch))?["enabled"]?.GetValue<bool>() ?? true; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException) { _enabled = true; }   // on by default
        Cleanup();
    }

    public void SetEnabled(bool on, string by)
    {
        if (on == _enabled) return;
        if (!on) Write("log", $"Diagnostic log switched off by {by}");
        _enabled = on;
        try { File.WriteAllText(Switch, new JsonObject { ["enabled"] = on, ["by"] = by, ["at"] = Now.ToString("O", CultureInfo.InvariantCulture) }.ToJsonString()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (on) Write("log", $"Diagnostic log switched on by {by}");
    }

    private sealed record Entry(string T, string? ClientT, string Kind, string Msg, string? User, string? Browser, string? Client, object? Data);

    /// <summary>One event. kind: api, error, auth, server, ui:…, REPORT, log; user, browser, client: whose it is.</summary>
    public void Write(string kind, string msg, object? data = null, string? user = null, string? browser = null, string? client = null, string? at = null)
    {
        if (!_enabled) return;
        var now = Now;
        string line;
        try { line = JsonSerializer.Serialize(new Entry(now.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture), at, kind, Cut(msg, 4000), user, browser, client, data), Json); }
        catch (Exception e) when (e is NotSupportedException or JsonException) { return; }
        lock (_gate)
        {
            try
            {
                var day = Day(now);
                if (day != _day) { Cleanup(); _day = day; _size = new FileInfo(FileOf(day)) is { Exists: true } f ? f.Length : 0; }
                if (_size > MaxDay) return;
                File.AppendAllText(FileOf(day), line + "\n");
                _size += line.Length + 1;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    public static string Cut(string? s, int max) => s is null ? "" : s.Length <= max ? s : s[..max] + "…";
    private static string? Opt(string? s, int max) => string.IsNullOrWhiteSpace(s) ? null : Cut(s, max);

    private List<FileInfo> Files()
    {
        try { return [.. new DirectoryInfo(_dir).EnumerateFiles("sova-*.log").OrderBy(f => f.Name, StringComparer.Ordinal)]; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
    }

    /// <summary>Older than 30 days, then the oldest while over 200 MB: deleted (the newest always stays).</summary>
    private void Cleanup()
    {
        try
        {
            var files = Files();
            var from = Path.GetFileName(FileOf(Day(Now.AddDays(-KeepDays))));
            foreach (var f in files.Where(f => string.CompareOrdinal(f.Name, from) < 0).ToList()) { f.Delete(); files.Remove(f); }
            for (var total = files.Sum(f => f.Length); total > MaxBytes && files.Count > 1; files.RemoveAt(0)) { total -= files[0].Length; files[0].Delete(); }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private object Summary()
    {
        var files = Files();
        return new { enabled = _enabled, dir = _dir, files = files.Count, bytes = files.Sum(f => f.Length), oldest = files.FirstOrDefault()?.Name[5..^4], keepDays = KeepDays };
    }

    private byte[] Zip(int days)
    {
        var from = Path.GetFileName(FileOf(Day(Now.AddDays(1 - days))));
        using var m = new MemoryStream();
        using (var zip = new ZipArchive(m, ZipArchiveMode.Create, true))
            foreach (var f in Files().Where(f => string.CompareOrdinal(f.Name, from) >= 0))
            {
                using var w = zip.CreateEntry(f.Name).Open();
                using var r = new FileStream(f.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                r.CopyTo(w);
            }
        return m.ToArray();
    }

    // ---- what the server does ------------------------------------------------------------------------------------
    /// <summary>What a call wants to add to its line: the act, for example.</summary>
    public static void Note(HttpContext x, string what, string? data = null) { x.Items["diag"] = what; if (data is not null) x.Items["diagData"] = Cut(data, 1000); }

    private static (string? User, string? Browser, string? Client) Who(HttpContext x) =>
        (x.User.Identity?.IsAuthenticated == true ? x.User.Identity.Name : null, Opt(x.Request.Headers["X-Sova-Browser"].FirstOrDefault(), 40), x.Connection.RemoteIpAddress is { } a ? (a.IsIPv4MappedToIPv6 ? a.MapToIPv4() : a).ToString() : null);

    /// <summary>Calls that change something, fail or take over 2 seconds. Reading, the live connection and the log's own calls only when they fail.</summary>
    public static void UseDiagLog(WebApplication app)
    {
        var log = app.Services.GetRequiredService<DiagLog>();
        app.Use(async (x, next) =>
        {
            var path = x.Request.Path.Value ?? "";
            if (!log.Enabled || !path.StartsWith("/api", StringComparison.OrdinalIgnoreCase)) { await next(x); return; }
            var t = Stopwatch.StartNew();
            var line = $"{x.Request.Method} {path}{Uri.UnescapeDataString(x.Request.QueryString.Value ?? "")}";
            try { await next(x); }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                var (u, b, c) = Who(x);
                log.Write("error", $"{line} failed: {e.Message}", new { error = Cut(e.ToString(), 6000) }, u, b, c);
                throw;
            }
            var status = x.Response.StatusCode;
            var live = path.StartsWith("/api/live", StringComparison.OrdinalIgnoreCase);
            var quiet = HttpMethods.IsGet(x.Request.Method) || path.StartsWith("/api/logs", StringComparison.OrdinalIgnoreCase);
            if (status >= 400 || (!live && (!quiet || t.ElapsedMilliseconds > 2000)))
            {
                var (u, b, c) = Who(x);
                var what = x.Items["diag"] is string w ? $" [{w}]" : "";
                var code = x.Items["code"] is string k ? $" {k}" : "";
                log.Write(status >= 500 ? "error" : "api", $"{line}{what} {status}{code} {t.ElapsedMilliseconds} ms", x.Items["diagData"] is string d ? new { sent = d } : null, u, b, c);
            }
        });
    }

    /// <summary>What SOVA's own program reports (KOS does not answer, a drawing could not be read, an AI's call …) and any error of the server goes into the log too.</summary>
    public sealed class Provider(DiagLog log) : ILoggerProvider
    {
        public ILogger CreateLogger(string category) => new Writer(log, category);
        public void Dispose() { }

        private sealed class Writer(DiagLog log, string category) : ILogger
        {
            // a call that failed has its own line already
            private readonly bool _own = category.StartsWith("Sova", StringComparison.Ordinal), _skip = category.StartsWith("Microsoft.AspNetCore.Server.Kestrel", StringComparison.Ordinal);
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel l) => l != LogLevel.None && !_skip && l >= (_own ? LogLevel.Information : LogLevel.Error);
            public void Log<TState>(LogLevel l, EventId id, TState state, Exception? e, Func<TState, Exception?, string> text)
            {
                if (IsEnabled(l)) log.Write(l >= LogLevel.Error ? "error" : "server", $"{category.Replace("Sova.Api.", "", StringComparison.Ordinal)}: {text(state, e)}", e is null ? null : new { error = Cut(e.ToString(), 6000) });
            }
        }
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record Event(string? T, string? Kind, string? Msg, JsonNode? Data);
    public record Batch(List<Event>? Events);
    public record Report(string? Text, JsonNode? Context);
    public record Setting(bool Enabled);

    private static JsonNode? Small(JsonNode? n) => n is null || n.ToJsonString() is { Length: <= 8000 } ? n : JsonValue.Create(Cut(n.ToJsonString(), 8000));

    public static void MapLog(WebApplication app)
    {
        app.MapGet("/api/logs/settings", (DiagLog log) => Results.Ok(log.Summary()));
        app.MapPut("/api/logs/settings", (Setting s, HttpContext x, DiagLog log) =>
        {
            if (!x.IsAdmin()) throw new Refused("adminOnly", null, 403);
            log.SetEnabled(s.Enabled, x.User.Identity?.Name ?? "?");
            return Results.Ok(log.Summary());
        });
        // what the browsers did and what went wrong there
        app.MapPost("/api/logs/client", (Batch b, HttpContext x, DiagLog log) =>
        {
            var (u, br, c) = Who(x);
            foreach (var e in (b.Events ?? []).Where(e => e is not null).Take(500)) log.Write($"ui:{Opt(e.Kind, 30) ?? "?"}", Cut(e.Msg, 2000), Small(e.Data), u, br, c, Opt(e.T, 40));
            return Results.NoContent();
        });
        app.MapPost("/api/logs/report", (Report r, HttpContext x, DiagLog log) =>
        {
            if (Texts.Plain(r.Text ?? "").Trim() is not { Length: > 0 } text) throw new Refused("reportEmpty");
            if (!log.Enabled) throw new Refused("logOff");
            var (u, b, c) = Who(x);
            log.Write("REPORT", $"PROBLEM REPORTED: {Cut(text, 3000)}", Small(r.Context), u, b, c);
            return Results.NoContent();
        });
        app.MapGet("/api/logs/download", (string? days, DiagLog log) =>
        {
            var d = Math.Clamp(int.TryParse(days, CultureInfo.InvariantCulture, out var n) ? n : 3, 1, KeepDays);
            return Results.File(log.Zip(d), "application/zip", $"sova-dnevnik-{log.Now.ToString("yyyyMMdd-HHmm", CultureInfo.InvariantCulture)}-{d}d.zip");
        });
    }
}
