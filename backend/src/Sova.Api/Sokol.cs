using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>
/// The search over the whole file server. SOKOL only knows names (it never opens a file); what is found is opened by SOVA, from a folder this server
/// can read itself: the orders folder, which is found in SOKOL's list without anybody setting anything, or one an admin wrote beside SOKOL's folder.
/// SOKOL 0.3 has no key and answers everybody in the company network; one that has keys gets the key an admin wrote here. Only drawings (DWG, DXF, PDF) and 3D models (STEP) are shown and given.
/// The same as in DETEL (Sokol.cs there), which has no models in it: a fix in one belongs in the other.
/// </summary>
public sealed class Sokol(IHttpClientFactory http, NpgsqlDataSource ds, ILogger<Sokol> log)
{
    private static readonly string[] Ends = [".dwg", ".dxf", ".pdf", ".step", ".stp"];
    private const int Most = 200;
    private static readonly JsonSerializerOptions Web = JsonSerializerOptions.Web;

    // ---- asking SOKOL --------------------------------------------------------------------------------------------
    private readonly record struct Link(string Url, string Key);

    private async Task<JsonElement> Ask(Link at, string path, object body, CancellationToken ct)
    {
        var url = at.Url;
        if (!at.Key.All(ch => ch is > ' ' and < (char)127)) throw new Refused("sokolKey");
        for (var again = false; ; again = true)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, url + path) { Content = new StringContent(JsonSerializer.Serialize(body, Web), Encoding.UTF8, "application/json") };
                if (at.Key.Length > 0) req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", at.Key);
                using var res = await http.CreateClient("sokol").SendAsync(req, ct);
                if (res.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) throw new Refused("sokolKey");
                if (res.StatusCode == HttpStatusCode.ServiceUnavailable) { if (again) throw new Refused("sokolBusy"); await Task.Delay(300, ct); continue; }
                if (res.StatusCode != HttpStatusCode.OK) throw new Refused("sokolNot");
                using var j = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
                return j.RootElement.ValueKind == JsonValueKind.Object ? j.RootElement.Clone() : throw new Refused("sokolNot");
            }
            catch (JsonException) { throw new Refused("sokolNot"); }
            // a connection that was kept open and closed over there just now: a search can be asked again without harm
            catch (HttpRequestException e) when (!again && e.HttpRequestError is not (HttpRequestError.ConnectionError or HttpRequestError.NameResolutionError or HttpRequestError.SecureConnectionError)) { }
            catch (HttpRequestException e) { log.LogWarning("SOKOL at {Url} does not answer: {Why}", url, e.Message); throw new Refused("sokolAway", new { url }); }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("sokolAway", new { url }); }
        }
    }

    private record Item(string Folder, string Share, string Path, bool IsFolder, long Size, DateTime At);
    private record Answer(long Found, bool Listing, List<(string Name, string Share)> Folders, List<Item> Items);

    private async Task<Answer> Search(Link url, string q, string kind, string[] hide, int limit, CancellationToken ct)
    {
        var r = await Ask(url, "/api/search", new { q, kind, limit, hide }, ct);
        try
        {
            var folders = r.GetProperty("folders").EnumerateArray().Select(x => (Name: Texts.Of(x.GetProperty("name")), Share: x.TryGetProperty("share", out var h) && h.ValueKind == JsonValueKind.String ? Texts.Of(h) : "")).ToList();
            var items = new List<Item>();
            foreach (var x in r.GetProperty("items").EnumerateArray())
            {
                var f = folders[x.GetProperty("f").GetInt32()];
                var dir = x.TryGetProperty("d", out var d) && d.ValueKind == JsonValueKind.True;
                items.Add(new(f.Name, f.Share, Texts.Of(x.GetProperty("p")), dir, x.TryGetProperty("s", out var s) ? s.GetInt64() : 0,
                    x.TryGetProperty("t", out var t) && DateTime.TryParse(t.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var at) ? at : default));
            }
            return new(r.GetProperty("found").GetInt64(), r.TryGetProperty("listing", out var l) && l.ValueKind == JsonValueKind.True, folders, items);
        }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException or FormatException or ArgumentOutOfRangeException) { throw new Refused("sokolNot"); }
    }

    // ---- where SOKOL's files are on this server ------------------------------------------------------------------
    private record Orders(string Folder, string Prefix);
    private (Link Url, string Root, Orders? Found, DateTime Until)? _orders;

    /// <summary>The orders folder inside SOKOL's list: the place where most of its own newest folders are. Two places that fit equally well (a copy) are not guessed between.</summary>
    private async Task<Orders?> FindOrders(Link url, string root, bool anew, CancellationToken ct)
    {
        if (!anew && _orders is { } o && o.Url == url && o.Root == root && o.Until > DateTime.UtcNow) return o.Found;
        List<string> names;
        try
        {
            names = await Task.Run(() => new DirectoryInfo(root).EnumerateDirectories("*", new EnumerationOptions { IgnoreInaccessible = true, AttributesToSkip = 0 })
                .Where(d => d.Name.Length > 2 && d.Name.IndexOfAny(['"', '*', '?', '!', '\\']) < 0).OrderByDescending(d => d.LastWriteTimeUtc).Take(6).Select(d => d.Name).ToList(), ct).WaitAsync(TimeSpan.FromSeconds(20), ct);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TimeoutException) { return null; }
        var votes = new Dictionary<Orders, int>();
        foreach (var n in names)
            foreach (var k in (await Search(url, $"\"{n}\"", "folder", [], 1000, ct)).Items.Where(x => x.IsFolder && Name(x.Path).Equals(n, StringComparison.OrdinalIgnoreCase)).Select(x => new Orders(x.Folder, Dir(x.Path))).Distinct())
                votes[k] = votes.GetValueOrDefault(k) + 1;
        var best = votes.OrderByDescending(x => x.Value).Take(2).ToList();
        var found = best.Count > 0 && best[0].Value * 2 > names.Count && (best.Count == 1 || best[1].Value < best[0].Value) ? best[0].Key : null;
        _orders = (url, root, found, DateTime.UtcNow.AddMinutes(found is null ? 1 : 15));
        return found;
    }

    private static string Name(string p) => p[(p.LastIndexOf('/') + 1)..];
    private static string Dir(string p) => p.LastIndexOf('/') is > 0 and var i ? p[..i] : "";

    private record Places(Link Url, string? Root, Orders? Orders, Dictionary<string, string> Own)
    {
        /// <summary>The folder on this server and the path in it; null: SOVA cannot read there.</summary>
        public (string Base, string Under)? Of(string folder, string path)
        {
            if (Own.TryGetValue(folder, out var own)) return (own, path);
            if (Root is null || Orders is null || Orders.Folder != folder) return null;
            return Orders.Prefix.Length == 0 ? (Root, path) : path.StartsWith(Orders.Prefix + "/", StringComparison.OrdinalIgnoreCase) ? (Root, path[(Orders.Prefix.Length + 1)..]) : null;
        }
    }

    private static Dictionary<string, string> Own(string? s) => s is null ? [] : JsonSerializer.Deserialize<Dictionary<string, string>>(s)!;

    private async Task<Places> Where(CancellationToken ct)
    {
        Link url; string? root; Dictionary<string, string> own;
        await using (var c = await ds.OpenConnectionAsync(ct))
        {
            url = new(await c.Setting("sokol.url") ?? throw new Refused("sokolNotSet"), await c.Setting("sokol.key") ?? "");
            root = await c.Setting("drawings.root");
            own = Own(await c.Setting("sokol.folders"));
        }
        return new(url, root, root is null ? null : await FindOrders(url, root, false, ct), own);
    }

    // ---- searching -----------------------------------------------------------------------------------------------
    /// <summary>Small letters and digits only, without the marks on č, š, ž: 1606-10-02 and 1606 10 02 are the same.</summary>
    private static string Bare(string s) => string.Concat(s.Normalize(NormalizationForm.FormD).Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant));

    public async Task<object> Find(string? q, string? kind, CancellationToken ct)
    {
        q = Texts.Plain(q ?? "").Trim();
        if (q.Length > 300) throw new Refused("badRequest");
        var w = await Where(ct);
        (string Kind, string[] Hide)[] ask = kind switch
        {
            null or "" => [("cad", []), ("pdf", []), ("step", [])],
            "dwg" => [("cad", ["dxf"])],
            "dxf" => [("cad", ["dwg"])],
            "pdf" => [("pdf", [])],
            "step" => [("step", [])],
            _ => throw new Refused("badRequest"),
        };
        var asked = await Task.WhenAll(ask.Select(a => Search(w.Url, q, a.Kind, a.Hide, Most, ct)));
        // the lists, each with the best first, become one in SOKOL's order: the name is exactly this, the words are in the name, the rest; then the newest
        var words = q.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Where(x => x[0] != '!').Select(Bare).Where(x => x.Length > 0).ToArray();
        var all = string.Concat(words);
        int Rank(string p) { var n = Name(p); return all.Length == 0 ? 0 : Bare(Path.GetFileNameWithoutExtension(n)) == all || Bare(n) == all ? 0 : words.All(Bare(n).Contains) ? 1 : 2; }
        var items = asked.SelectMany(a => a.Items).Where(x => !x.IsFolder && Ends.Contains(Path.GetExtension(x.Path).ToLowerInvariant()));
        if (kind is "dwg" or "dxf") items = items.Where(x => x.Path.EndsWith("." + kind, StringComparison.OrdinalIgnoreCase));   // a SOKOL older than 0.3.0 does not know "hide"
        if (asked.Length > 1) items = items.OrderBy(x => Rank(x.Path)).ThenByDescending(x => x.At);
        return new
        {
            found = asked.Sum(a => a.Found), listing = asked.Any(a => a.Listing), many = asked[0].Folders.Count > 1,
            items = items.Take(Most).Select(x => new { f = x.Folder, p = x.Path, share = x.Share, size = x.Size, at = x.At, can = w.Of(x.Folder, x.Path) is not null }),
        };
    }

    /// <summary>The file on this server. Only drawings and models, and never outside of the folder it belongs to.</summary>
    public async Task<(string Path, Drawings.DrawingFile File)> Open(string? f, string? p, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(f) || string.IsNullOrEmpty(p) || p.Length > 2000 || p.Contains('\0') || !Ends.Contains(Path.GetExtension(p).ToLowerInvariant()) || p.Split('/').Any(x => x is "" or "." or "..")) throw new Refused("fileGone", null, 404);
        var at = (await Where(ct)).Of(f, p) ?? throw new Refused("sokolFolder");
        try
        {
            return await Task.Run(() =>
            {
                if (!Directory.Exists(at.Base)) throw new Refused("drawingsFolder", new { path = at.Base });
                var full = at.Base;
                foreach (var x in at.Under.Split('/'))
                {
                    full = Path.Combine(full, x);
                    if (new FileInfo(full).LinkTarget is not null) throw new Refused("fileGone", null, 404);   // a link could lead anywhere
                }
                var i = new FileInfo(full);
                return i.Exists ? (full, new Drawings.DrawingFile(p, Path.GetExtension(p).ToLowerInvariant() switch { ".pdf" => "pdf", ".step" or ".stp" => "step", _ => "cad" }, i.Length, i.LastWriteTimeUtc)) : throw new Refused("fileGone", null, 404);
            }, ct).WaitAsync(TimeSpan.FromSeconds(20), ct);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TimeoutException) { log.LogWarning(e, "A file found by SOKOL cannot be read"); throw new Refused("drawingsFolder", new { path = at.Base }); }
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record SokolSet(string? Url, string? Key, Dictionary<string, string?>? Folders);
    public record Query(string? Q, string? Kind);

    public static void MapSokol(WebApplication app)
    {
        app.MapPost("/api/sokol/search", async (Query q, Sokol me, CancellationToken ct) => Results.Ok(await me.Find(q.Q, q.Kind, ct)));
        app.MapGet("/api/sokol/file", async (string? f, string? p, Sokol me, HttpContext x, CancellationToken ct) => { var (path, file) = await me.Open(f, p, ct); return Drawings.Send(x, path, file); });
        // of one file, without reading it: a tab that was open the last time knows only its name
        app.MapGet("/api/sokol/info", async (string? f, string? p, Sokol me, CancellationToken ct) => { var (_, file) = await me.Open(f, p, ct); return Results.Ok(new { name = file.Name, kind = file.Kind, size = file.Size, at = file.At, marks = 0 }); });
        app.MapGet("/api/sokol/sheets", async (string? f, string? p, Sokol me, Drawings d, CancellationToken ct) =>
        {
            var (path, file) = await me.Open(f, p, ct);
            return file.Kind == "cad" ? Results.File(await d.Prepared(path, file, ct), "application/json") : throw new Refused("badRequest");
        });

        var g = app.MapGroup("/api/settings/sokol").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (Sokol me, NpgsqlDataSource ds, CancellationToken ct) =>
        {
            string? url, key, root; Dictionary<string, string> own;
            await using (var c = await ds.OpenConnectionAsync(ct)) { url = await c.Setting("sokol.url"); key = await c.Setting("sokol.key"); root = await c.Setting("drawings.root"); own = Own(await c.Setting("sokol.folders")); }
            var hasKey = key is not null;
            if (url is null) return Results.Ok(new { url = "", hasKey, problem = (string?)null, folders = Array.Empty<object>() });
            try
            {
                var orders = root is null ? null : await me.FindOrders(new(url, key ?? ""), root, true, ct);
                var a = await me.Search(new(url, key ?? ""), "", "", [], 1, ct);
                return Results.Ok(new { url, hasKey, problem = (string?)null, folders = a.Folders.Select(x => new { name = x.Name, share = x.Share, path = own.GetValueOrDefault(x.Name, ""), orders = orders?.Folder == x.Name ? "/" + orders.Prefix : null }) });
            }
            catch (Refused r) { return Results.Ok(new { url, hasKey, problem = r.Code, folders = own.Select(x => new { name = x.Key, share = "", path = x.Value, orders = (string?)null }) }); }
        });
        g.MapPut("", async (SokolSet s, Sokol me, NpgsqlDataSource ds, Live live, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            me._orders = null;
            if (string.IsNullOrWhiteSpace(s.Url))
            {
                await c.SetSetting("sokol.url", null); await c.SetSetting("sokol.key", null); await c.SetSetting("sokol.folders", null);
                live.Bump();
                return Results.NoContent();
            }
            var url = Kos.CleanUrl(s.Url);
            // the saved key goes only to the address it was saved for
            var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : await c.Setting("sokol.url") == url ? await c.Setting("sokol.key") ?? "" : "";
            var a = await me.Search(new(url, key), "", "", [], 1, ct);
            var own = new Dictionary<string, string>();
            foreach (var (name, v) in s.Folders ?? [])
            {
                var p = v?.Trim().TrimEnd('/') ?? "";
                if (p.Length == 0 || !a.Folders.Any(x => x.Name == name)) continue;
                if (!Path.IsPathRooted(p) || p.StartsWith(@"\\", StringComparison.Ordinal) || p.Contains('\0')) throw new Refused("drawingsPath");
                try { if (!await Task.Run(() => Directory.Exists(p), ct).WaitAsync(TimeSpan.FromSeconds(20), ct)) throw new Refused("drawingsFolder", new { path = p }); }
                catch (TimeoutException) { throw new Refused("drawingsFolder", new { path = p }); }
                own[name] = p;
            }
            await c.SetSetting("sokol.url", url); await c.SetSetting("sokol.key", key);
            await c.SetSetting("sokol.folders", own.Count == 0 ? null : JsonSerializer.Serialize(own));
            live.Bump();
            return Results.NoContent();
        });
    }
}
