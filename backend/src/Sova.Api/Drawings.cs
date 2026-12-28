using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Sova.Api;

/// <summary>The drawings of the orders, straight from the orders folder on the file server. SOVA only ever reads there.
/// The rules are those KOS prints by (kos/risbe.py): orders folder / folder starting with the order number / RISBE / file starting with the drawing number.</summary>
public sealed partial class Drawings(NpgsqlDataSource ds, IConfiguration cfg, ILogger<Drawings> log)
{
    private static readonly Dictionary<string, string> Kinds = new(StringComparer.OrdinalIgnoreCase)
    {
        [".dwg"] = "cad", [".dxf"] = "cad", [".pdf"] = "pdf", [".png"] = "image", [".jpg"] = "image", [".jpeg"] = "image", [".tif"] = "other", [".tiff"] = "other",
        [".step"] = "step", [".stp"] = "step",   // a 3D model: read by the browser (frontend/src/step)
    };
    private static readonly EnumerationOptions Deep = new() { RecurseSubdirectories = true, MaxRecursionDepth = 5, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
    private static readonly EnumerationOptions Flat = new() { IgnoreInaccessible = true, AttributesToSkip = 0 };
    private readonly SemaphoreSlim _two = new(2);   // drawings prepared at the same time
    private readonly string _cache = Path.Combine(cfg["Sova:DataDir"] is { Length: > 0 } d ? d : Path.Combine(AppContext.BaseDirectory, "data"), "cache");

    public record DrawingFile(string Name, string Kind, long Size, DateTime At);

    // ---- names ---------------------------------------------------------------------------------------------------
    [GeneratedRegex(@"[^\W\d_]+|\d+")] private static partial Regex Pieces();
    [GeneratedRegex(@"^\s*[^\W\d_]*\d+\s?[-_]\s?\d+")] private static partial Regex AnOrder();
    [GeneratedRegex(@"^\s*(19|20)\d\d[-_ ]+(19|20)\d\d\b")] private static partial Regex Years();   // 2025-2026
    [GeneratedRegex(@"[\s_\-.]+")] private static partial Regex Separators();
    [GeneratedRegex(@"^(.*?\d[0-9A-Z]*?)[\s_\-]*ZR$", RegexOptions.IgnoreCase)] private static partial Regex Mirrored();

    /// <summary>N26-834 is also N26-0834: numbers are compared without the zeros in front.</summary>
    public static string OrderKey(string s) => string.Concat(Pieces().Matches(s).Select(m => char.IsDigit(m.Value[0]) ? (m.Value.TrimStart('0') is { Length: > 0 } n ? n : "0") : m.Value.ToUpperInvariant()).SelectMany(x => new[] { x, "|" }));
    private static string Norm(string s) => Separators().Replace(s.ToUpperInvariant(), "-").Trim('-');

    /// <summary>The drawing's files, the best first: exactly the number before 'number something', DWG, DXF, PDF, pictures, newest.
    /// A mirrored part (…ZR) is made from the drawing of its base number.</summary>
    public static List<DrawingFile> FilesFor(string no, IEnumerable<DrawingFile> files)
    {
        var all = files as IReadOnlyCollection<DrawingFile> ?? files.ToList();
        List<DrawingFile> Find(string n)
        {
            var k = Norm(n);
            if (k.Length == 0) return [];
            string[] order = [".dwg", ".dxf", ".pdf"];
            return all.Select(f => (f, stem: Norm(Path.GetFileNameWithoutExtension(f.Name)))).Where(x => x.stem == k || x.stem.StartsWith(k + "-", StringComparison.Ordinal))
                .OrderBy(x => x.stem != k).ThenBy(x => Array.IndexOf(order, Path.GetExtension(x.f.Name).ToLowerInvariant()) is >= 0 and var i ? i : 9).ThenByDescending(x => x.f.At).Select(x => x.f).ToList();
        }
        var own = Find(no);
        return own.Count == 0 && Mirrored().Match(no.Trim()) is { Success: true } m ? Find(m.Groups[1].Value) : own;
    }

    // ---- the folder ----------------------------------------------------------------------------------------------
    private async Task<string?> Root()
    {
        await using var c = await ds.OpenConnectionAsync();
        return await c.Setting("drawings.root");
    }

    private static string? OrderFolder(string root, string number)
    {
        var k = OrderKey(number);
        if (k.Length == 0) return null;
        DirectoryInfo? Newest(IEnumerable<DirectoryInfo> l) => l.Where(d => OrderKey(d.Name.TrimStart().Split((char[])[' ', '\t'], 2)[0]) == k).MaxBy(d => d.LastWriteTimeUtc);
        var top = new DirectoryInfo(root).EnumerateDirectories("*", Flat).ToList();
        // not there: the orders may be sorted into folders, one for each year for example; those of other orders are not searched
        var dir = Newest(top) ?? top.Where(d => Years().IsMatch(d.Name) || !AnOrder().IsMatch(d.Name)).OrderByDescending(d => d.Name, StringComparer.OrdinalIgnoreCase).Take(60)
            .Select(g => Newest(g.EnumerateDirectories("*", Flat))).FirstOrDefault(d => d is not null);
        return dir?.EnumerateDirectories("*", Flat).FirstOrDefault(d => d.Name.Trim().Equals("RISBE", StringComparison.OrdinalIgnoreCase))?.FullName;
    }

    /// <summary>The order's RISBE folder and what is in it. The folder is null when the order has none.</summary>
    public async Task<(string? Folder, List<DrawingFile> Files)> Files(long ord, CancellationToken ct)
    {
        await using var c = await ds.OpenConnectionAsync(ct);
        var number = await c.One<string>("SELECT number FROM ord WHERE id = $1", ord) ?? throw new Refused("notFound", null, 404);
        var root = await c.Setting("drawings.root") ?? throw new Refused("drawingsNotSet");
        try
        {
            // a file server that is away can keep a call waiting for long: not on the thread that answers
            return await Task.Run(() =>
            {
                if (!Directory.Exists(root)) throw new Refused("drawingsFolder", new { path = root });
                if (OrderFolder(root, number) is not { } dir) return ((string?)null, new List<DrawingFile>());
                return (dir, new DirectoryInfo(dir).EnumerateFiles("*", Deep).Where(f => Kinds.ContainsKey(f.Extension) && !f.Name.StartsWith('~') && !f.Name.StartsWith('.'))
                    .Select(f => new DrawingFile(Path.GetRelativePath(dir, f.FullName).Replace('\\', '/'), Kinds[f.Extension], f.Length, f.LastWriteTimeUtc)).OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase).Take(3000).ToList());
            }, ct).WaitAsync(TimeSpan.FromSeconds(20), ct);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TimeoutException)
        {
            log.LogWarning(e, "The orders folder cannot be read");
            throw new Refused("drawingsFolder", new { path = root });
        }
    }

    /// <summary>Only a file that is in the order's own list can be opened, so a name cannot lead anywhere else.</summary>
    private async Task<(string Path, DrawingFile File)> Open(long ord, string? name, CancellationToken ct)
    {
        var (dir, files) = await Files(ord, ct);
        var f = files.Find(x => x.Name == name);
        return dir is null || f is null ? throw new Refused("fileGone", null, 404) : (Path.Combine(dir, f.Name), f);
    }

    // ---- DWG and DXF ---------------------------------------------------------------------------------------------
    private static readonly string OwnPython = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "risbe-env", "bin", "python"));   // risbe/setup.sh makes it
    private string Python => cfg["Sova:Python"] is { Length: > 0 } p ? p : File.Exists(OwnPython) ? OwnPython : "python3";
    private string Script => cfg["Sova:DrawingReader"] is { Length: > 0 } p ? p : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "risbe", "risba.py"));

    private async Task<(int Code, string Out, string Err)> Run(string[] args, int seconds, CancellationToken ct)
    {
        var i = new ProcessStartInfo(Python) { RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var a in args.Prepend(Script)) i.ArgumentList.Add(a);
        i.Environment["PYTHONDONTWRITEBYTECODE"] = "1";
        i.Environment["XDG_CACHE_HOME"] = _cache;   // its list of fonts
        i.Environment["XDG_CONFIG_HOME"] = _cache;
        using var p = Process.Start(i)!;
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
        stop.CancelAfter(TimeSpan.FromSeconds(seconds));
        try
        {
            var o = p.StandardOutput.ReadToEndAsync(stop.Token);
            var e = p.StandardError.ReadToEndAsync(stop.Token);
            await p.WaitForExitAsync(stop.Token);
            return (p.ExitCode, await o, await e);
        }
        catch (OperationCanceledException) { p.Kill(true); if (ct.IsCancellationRequested) throw; return (-1, "", "took too long"); }
    }

    /// <summary>The prepared drawing (sheets, lines, scales) as a file; made once for each version of the drawing.</summary>
    internal async Task<string> Prepared(string path, DrawingFile f, CancellationToken ct)
    {
        Directory.CreateDirectory(_cache);
        var key = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"4|{Program.Version}|{path}|{f.Size}|{f.At.Ticks}")))[..32];
        var res = Path.Combine(_cache, key + ".json");
        if (File.Exists(res)) { File.SetLastWriteTimeUtc(res, DateTime.UtcNow); return res; }
        await _two.WaitAsync(ct);
        try
        {
            if (File.Exists(res)) return res;
            foreach (var old in new DirectoryInfo(_cache).EnumerateFiles("*.json").Where(x => x.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-120))) old.Delete();
            var (code, _, err) = await Run([path, res], 240, ct);
            if (code == 0 && File.Exists(res)) return res;
            log.LogWarning("Drawing {File} could not be prepared: {Error}", f.Name, err.Length > 1500 ? err[^1500..] : err);
            throw new Refused(err.Contains("No module named", StringComparison.Ordinal) ? "noEzdxf" : "unreadable");
        }
        catch (System.ComponentModel.Win32Exception) { throw new Refused("noEzdxf"); }
        finally { _two.Release(); }
    }

    /// <summary>What the drawing's own file says, as text for the AI helper: names of layers, texts, whether there are bend lines.
    /// Empty when there is no folder, no file, or a file that cannot be read; the helper then has only the bill of materials.</summary>
    public async Task<string> Facts(long ord, string no, CancellationToken ct)
    {
        try
        {
            var (dir, files) = await Files(ord, ct);
            if (dir is null || FilesFor(no, files).Find(f => Path.GetExtension(f.Name).ToLowerInvariant() is ".dwg" or ".dxf") is not { } f) return "";
            await _two.WaitAsync(ct);
            try { var (code, o, _) = await Run(["--facts", Path.Combine(dir, f.Name)], 180, ct); return code == 0 ? o.Trim() : ""; }
            finally { _two.Release(); }
        }
        catch (Exception e) when (e is Refused or System.ComponentModel.Win32Exception or IOException) { return ""; }
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record Folder(string? Path);
    public record NewMarks(string File, int Page, List<JsonElement> Marks);

    private async Task<object> Tools(CancellationToken ct)
    {
        try
        {
            var (code, o, _) = await Run(["--check"], 30, ct);
            if (code == 0) { using var j = JsonDocument.Parse(o); return new { dxf = true, dwg = j.RootElement.GetProperty("oda").GetBoolean() }; }
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or JsonException or KeyNotFoundException) { log.LogWarning(e, "The drawing reader does not start"); }
        return new { dxf = false, dwg = false };
    }

    /// <summary>A drawing or a model as it is; what a browser cannot show, and with ?save everything, is downloaded.</summary>
    internal static IResult Send(HttpContext x, string path, DrawingFile f)
    {
        var type = Path.GetExtension(path).ToLowerInvariant() switch { ".pdf" => "application/pdf", ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", ".step" or ".stp" => "model/step", _ => "application/octet-stream" };
        x.Response.Headers.CacheControl = "private, no-cache";
        return Results.File(path, type, x.Request.Query.ContainsKey("save") || type == "application/octet-stream" ? Path.GetFileName(path) : null, f.At, enableRangeProcessing: true);
    }

    public static void MapDrawings(WebApplication app)
    {
        var admin = app.MapGroup("/api/settings/drawings").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        admin.MapGet("", async (Drawings d, CancellationToken ct) => Results.Ok(new { path = await d.Root() ?? "", tools = await d.Tools(ct) }));
        admin.MapPut("", async (Folder f, NpgsqlDataSource ds, Live live, CancellationToken ct) =>
        {
            var p = f.Path?.Trim() ?? "";
            var n = 0;
            if (p.Length > 0)
            {
                if (!Path.IsPathRooted(p) || p.StartsWith(@"\\", StringComparison.Ordinal)) throw new Refused("drawingsPath");
                try { n = await Task.Run(() => Directory.Exists(p) ? new DirectoryInfo(p).EnumerateDirectories("*", Flat).Count() : throw new IOException(p), ct).WaitAsync(TimeSpan.FromSeconds(20), ct); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or TimeoutException) { throw new Refused("drawingsFolder", new { path = p }); }
            }
            await using var c = await ds.OpenConnectionAsync(ct);
            await c.SetSetting("drawings.root", p);
            live.Bump();
            return Results.Ok(new { folders = n });
        });

        // which file belongs to which drawing, what is missing, and what is left over (scan001.pdf)
        app.MapGet("/api/orders/{id:long}/files", async (long id, Drawings d, NpgsqlDataSource ds, CancellationToken ct) =>
        {
            var (dir, files) = await d.Files(id, ct);
            await using var c = await ds.OpenConnectionAsync(ct);
            var nos = await c.Rows("SELECT DISTINCT d.no FROM drawing d JOIN item i ON i.id = d.item_id WHERE i.ord_id = $1 ORDER BY 1", r => r.GetString(0), id);
            var marks = (await c.Rows("SELECT file, count(*)::int FROM mark WHERE ord_id = $1 GROUP BY 1", r => (r.GetString(0), r.GetInt32(1)), id)).ToDictionary();
            // a 3D model does not stand in for a drawing that is missing
            Dictionary<string, List<string>> Match(IReadOnlyCollection<DrawingFile> l) => nos.ToDictionary(n => n, n => FilesFor(n, l).Select(f => f.Name).ToList());
            var of = Match(files.Where(f => f.Kind != "step").ToList());
            var models = Match(files.Where(f => f.Kind == "step").ToList()).Where(x => x.Value.Count > 0).ToDictionary();
            var used = of.Values.Concat(models.Values).SelectMany(x => x).ToHashSet();
            return Results.Ok(new
            {
                folder = dir is not null,
                files = files.Select(f => new { name = f.Name, kind = f.Kind, size = f.Size, at = f.At, marks = marks.GetValueOrDefault(f.Name) }),
                of, models, missing = nos.Where(n => of[n].Count == 0), other = files.Where(f => !used.Contains(f.Name)).Select(f => f.Name),
            });
        });
        app.MapGet("/api/orders/{id:long}/file", async (long id, string? name, Drawings d, HttpContext x, CancellationToken ct) =>
        {
            var (path, f) = await d.Open(id, name, ct);
            return Send(x, path, f);
        });
        app.MapGet("/api/orders/{id:long}/sheets", async (long id, string? name, Drawings d, CancellationToken ct) =>
        {
            var (path, f) = await d.Open(id, name, ct);
            return f.Kind == "cad" ? Results.File(await d.Prepared(path, f, ct), "application/json") : throw new Refused("badRequest");
        });

        app.MapGet("/api/orders/{id:long}/marks", async (long id, string? name, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Text(await c.One<string>("SELECT coalesce(jsonb_agg(data || jsonb_build_object('id', id, 'page', page, 'by', user_name, 'at_', at) ORDER BY id), '[]')::text FROM mark WHERE ord_id = $1 AND file = $2", id, name ?? ""), "application/json");
        });
        app.MapPost("/api/orders/{id:long}/marks", async (long id, NewMarks m, HttpContext x, NpgsqlDataSource ds) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            if (m.File is not { Length: > 0 and < 1000 } || m.Page is < 0 or > 5000 || m.Marks is not { Count: > 0 and <= 200 } || m.Marks.Any(j => j.ValueKind != JsonValueKind.Object || j.GetRawText().Length > 8000)) throw new Refused("badRequest");
            await using var c = await ds.OpenConnectionAsync();
            await using var tx = await c.BeginTransactionAsync();
            if (!await c.One<bool>("SELECT EXISTS (SELECT 1 FROM ord WHERE id = $1)", id)) throw new Refused("notFound", null, 404);
            if (await c.One<long>("SELECT count(*) FROM mark WHERE ord_id = $1 AND file = $2", id, m.File) + m.Marks.Count > 1000) throw new Refused("tooManyMarks");
            foreach (var j in m.Marks)
                await c.Exec("INSERT INTO mark (ord_id, file, page, data, user_name) VALUES ($1, $2, $3, $4, $5)", id, m.File, m.Page, new Json(j.GetRawText()), x.Who().Name);
            await tx.CommitAsync();
            return Results.NoContent();
        });
        app.MapDelete("/api/marks/{id:long}", async (long id, HttpContext x, NpgsqlDataSource ds) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            await using var c = await ds.OpenConnectionAsync();
            return await c.Exec("DELETE FROM mark WHERE id = $1", id) == 1 ? Results.NoContent() : throw new Refused("notFound", null, 404);
        });
    }
}
