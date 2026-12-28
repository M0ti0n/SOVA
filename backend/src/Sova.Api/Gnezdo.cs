using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Sova.Api;

/// <summary>
/// GNEZDO, the nesting program: how far the laser and plasma parts of every order are (its status API, docs/STATUS-API.md there). A project in GNEZDO
/// starts with the number of the order in KOS, and something can follow it ("N26-0879", "N26-879 MACHINE 1"). SOVA asks once a minute and only reads. What GNEZDO says is cut is confirmed in SOVA by itself, unless a person says
/// otherwise; it moves nothing. When GNEZDO is away for a while, what was known last stays. "Sova:GnezdoCheck": seconds between two looks.
/// </summary>
public sealed partial class Gnezdo(IHttpClientFactory http, NpgsqlDataSource ds, Live live, Away away, IConfiguration config, ILogger<Gnezdo> log) : BackgroundService
{
    public const string Name = "GNEZDO";
    private readonly SemaphoreSlim _kick = new(0, 1), _one = new(1);
    /// <summary>Why the last reading failed; null when it went well.</summary>
    public string? Problem { get => away.Gnezdo; private set => away.Gnezdo = value; }

    /// <summary>Asks again now: an order came, was read again, or something was undone.</summary>
    public void Kick() { try { _kick.Release(); } catch (SemaphoreFullException) { } }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var every = double.TryParse(config["Sova:GnezdoCheck"], CultureInfo.InvariantCulture, out var n) && n > 0 ? n : 60;
        while (!stop.IsCancellationRequested)
        {
            try { await Sync(stop); Problem = null; }
            catch (Refused r) { if (Problem != r.Code) log.LogWarning("The state of the parts cannot be read from GNEZDO: {Code}", r.Code); Problem = r.Code; }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogWarning(e, "The state of the parts in GNEZDO could not be kept"); }   // whatever it is: asked again, and SOVA goes on
            try { await _kick.WaitAsync(TimeSpan.FromSeconds(every), stop); } catch (OperationCanceledException) { }
        }
    }

    // ---- what GNEZDO says ----------------------------------------------------------------------------------------
    /// <summary>A part in GNEZDO. No: its drawing, only letters and digits; Pos: the position without P and zeros in front ("3", "3A"), "" for the whole drawing.</summary>
    private sealed record There(string No, string Pos, int Have, int Nested, int Sent, int Cut, bool Cutting, string[] Sheets);

    [GeneratedRegex(@"^P?(?:O[SZ])?0*(\d+)([A-Z]*)$")] private static partial Regex PosRx();
    [GeneratedRegex(@"[_-]\d+\s*(?:kos|kom|pcs)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex PiecesRx();
    [GeneratedRegex(@"^\s*([A-Z]*)\s*(\d+)\s*([-–_/. ])\s*0*(\d+)(?!\d|\s*[-–_/.]\s*\d)")] private static partial Regex OrderRx();
    /// <summary>As order_key() in 008-gnezdo.sql.</summary>
    private static string OrderKey(string s) => OrderRx().Match(s.ToUpperInvariant()) is { Success: true } m ? $"{m.Groups[1].Value}{m.Groups[2].Value}-{m.Groups[4].Value}" : Same(s);
    private static string Same(string s) => new([.. s.Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant)]);
    /// <summary>KOS says "3", GNEZDO "P3".</summary>
    private static string Position(string s) { var x = Same(s); return PosRx().Match(x) is { Success: true } m ? m.Groups[1].Value + m.Groups[2].Value : x; }

    private async Task<JsonDocument?> Ask(string url, string key, string path, CancellationToken ct)
    {
        if (!key.All(ch => ch is > ' ' and < (char)127)) throw new Refused("gnezdoKey");
        using var req = new HttpRequestMessage(HttpMethod.Get, url + "/api/v1" + path);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key.Length > 0 ? key : "-");
        try
        {
            using var res = await http.CreateClient("gnezdo").SendAsync(req, ct);
            if (res.StatusCode == HttpStatusCode.Unauthorized) throw new Refused("gnezdoKey");
            if (res.StatusCode == HttpStatusCode.NotFound && path.Length > 0) return null;
            if (!res.IsSuccessStatusCode) throw new Refused(res.StatusCode == HttpStatusCode.NotFound ? "gnezdoNot" : "gnezdoAway", new { url });
            return JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { log.LogWarning(e, "The certificate of GNEZDO at {Url} is not accepted", url); throw new Refused("gnezdoCertificate", new { url }); }
        catch (HttpRequestException) { throw new Refused("gnezdoAway", new { url }); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("gnezdoAway", new { url }); }
        catch (JsonException) { throw new Refused("gnezdoNot"); }
    }

    /// <summary>Is it GNEZDO, and does it take the key?</summary>
    private async Task Look(string url, string key, CancellationToken ct)
    {
        using var j = await Ask(url, key, "", ct);
        if (j is null || j.RootElement.ValueKind != JsonValueKind.Object || !S(j.RootElement, "name").StartsWith(Name, StringComparison.OrdinalIgnoreCase)) throw new Refused("gnezdoNot");
    }

    /// <summary>The projects of GNEZDO by the order they belong to; null: this GNEZDO cannot list them.</summary>
    private async Task<ILookup<string, string>?> Projects(string url, string key, CancellationToken ct)
    {
        using var j = await Ask(url, key, "/projects", ct);
        Lists = j is not null;
        if (j is null) return null;
        return j.RootElement.ValueKind == JsonValueKind.Object && j.RootElement.TryGetProperty("projects", out var l) && l.ValueKind == JsonValueKind.Array
            ? l.EnumerateArray().Select(p => S(p, "code")).Where(x => x.Length > 0).ToLookup(OrderKey) : throw new Refused("gnezdoNot");
    }
    /// <summary>False: GNEZDO cannot list its projects, so one with a name behind the number is found only when the name is that of the order in KOS.</summary>
    public bool Lists { get; private set; } = true;

    /// <summary>The parts of an order: of all its projects together. null: GNEZDO has none.</summary>
    private async Task<List<There>?> OfOrder(string url, string key, ILookup<string, string>? all, string number, string name, CancellationToken ct)
    {
        var k = OrderKey(number);
        IEnumerable<string> codes = all?[k] ?? [];
        if (all is null)
        {
            // the ways to write the number, alone and with the order's name behind it
            string[] ways = OrderRx().Match(number.ToUpperInvariant()) is { Success: true } m
                ? [.. new[] { m.Groups[4].Value, m.Groups[4].Value.PadLeft(4, '0') }.Select(n => $"{m.Groups[1].Value}{m.Groups[2].Value}{m.Groups[3].Value}{n}")] : [];
            codes = new[] { number.Trim() }.Concat(ways).Distinct().SelectMany(n => name.Length > 0 ? new[] { n, $"{n} {name}" } : [n]);
        }
        List<There>? r = null;
        foreach (var code in codes.ToList())
            if (await Project(url, key, code, ct) is { } l) (r ??= []).AddRange(l);
        return r;
    }

    /// <summary>The parts of a project; null: GNEZDO has no such project.</summary>
    private async Task<List<There>?> Project(string url, string key, string number, CancellationToken ct)
    {
        using var j = await Ask(url, key, "/projects/" + Uri.EscapeDataString(number), ct);
        if (j is null) return null;
        try
        {
            return [.. Objects(j.RootElement.GetProperty("parts")).Select(p =>
            {
                var jobs = p.TryGetProperty("jobs", out var l) && l.ValueKind == JsonValueKind.Array ? Objects(l).ToList() : [];
                var sheets = jobs.SelectMany(x => x.TryGetProperty("sheets", out var s) && s.ValueKind == JsonValueKind.Array ? Objects(s) : []).ToList();
                var pos = Position(S(p, "position"));
                return new There(Same(pos.Length > 0 ? S(p, "drawing") : PiecesRx().Replace(S(p, "drawing"), "")), pos, Math.Max(I(p, "qty"), I(p, "inJobs")), I(p, "nested"), I(p, "sent"), I(p, "cut"),
                    sheets.Any(s => s.TryGetProperty("isCutting", out var c) && c.ValueKind == JsonValueKind.True),
                    [.. (sheets.Count > 0 ? sheets.Select(s => Path.GetFileNameWithoutExtension(S(s, "file"))) : jobs.Select(x => S(x, "name"))).Where(x => x.Length > 0).Distinct()]);
            })];
        }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException or FormatException) { throw new Refused("gnezdoNot"); }
    }
    private static IEnumerable<JsonElement> Objects(JsonElement list) => list.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.Object);
    private static string S(JsonElement e, string n) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? Texts.Plain(v).Trim() : "";
    private static int I(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) ? (int)Math.Clamp(d, 0, 1e9) : 0;

    // ---- whose part is it ----------------------------------------------------------------------------------------
    private sealed record Here(long Id, long Item, string DrawingNo, string PosText, string No, string Pos, int Need, int Bad);
    private sealed record Row(Here P, string Status, int Need, int Have, int Nested, int Sent, int Cut, bool IsCut, bool IsNested, string Shared, string Sheets);

    /// <summary>For each part of the BOMs, where it stands in GNEZDO.</summary>
    private static List<Row> Match(List<Here> parts, List<There>? project)
    {
        var there = (project ?? []).ToLookup(x => x.No);
        var found = new List<(Here P, There[] L, bool Unclear)>();
        // the parts of a mirrored drawing (…ZR) are usually cut under its base drawing, the pieces together
        foreach (var g in parts.GroupBy(p => there.Contains(p.No) || !p.No.EndsWith("ZR", StringComparison.Ordinal) ? p.No : p.No[..^2]))
        {
            var left = there[g.Key].ToList();
            var open = new List<Here>();
            var exact = left.ToLookup(x => x.Pos);
            foreach (var p in g)
                if (p.Pos.Length > 0 && exact.Contains(p.Pos)) { found.Add((p, [.. exact[p.Pos]], false)); left.RemoveAll(x => x.Pos == p.Pos); }
                else open.Add(p);
            foreach (var p in open)
            {
                // position 3 cut as 3A and 3B, or the other way round
                static string Digits(string s) => new([.. s.TakeWhile(char.IsAsciiDigit)]);
                var alike = Digits(p.Pos) is { Length: > 0 } n ? left.Where(x => Digits(x.Pos) == n && (x.Pos == n || p.Pos == n)).ToArray() : [];
                // the only part of the drawing, named without its position in one of the two
                if (alike.Length == 0 && left.Count > 0 && g.Select(x => x.Pos).Distinct().Count() == 1 && left.All(x => x.Pos.Length == 0 || p.Pos.Length == 0)) alike = [.. left];
                found.Add((p, alike, alike.Length == 0 && left.Any(x => x.Pos.Length == 0)));   // the drawing is there, but not which position
            }
        }
        var rows = new List<Row>();
        foreach (var (p, _, unclear) in found.Where(x => x.L.Length == 0)) rows.Add(new(p, unclear ? "unclear" : "missing", p.Need, 0, 0, 0, 0, false, false, "", ""));
        // several parts here can be one there: a mirrored drawing, or the same drawing in two sklopi
        foreach (var pool in found.Where(x => x.L.Length > 0).GroupBy(x => string.Join(',', x.L.Select(y => (y.No, y.Pos)).Distinct())))
        {
            var l = pool.First().L; var ps = pool.Select(x => x.P).ToList();
            int have = l.Sum(x => x.Have), nested = l.Sum(x => x.Nested), sent = l.Sum(x => x.Sent), need = ps.Sum(x => x.Need), bad = ps.Max(x => x.Bad), cut = Math.Max(0, l.Sum(x => x.Cut) - bad);
            var where = string.Join(", ", l.SelectMany(x => x.Sheets).Distinct().Take(6));
            var cutting = l.Any(x => x.Cutting);
            // not enough for all of them: the first ones have theirs, and what is short is seen at the others
            var each = ps.Count > 1 && have < need;
            foreach (var p in ps)
            {
                var want = each ? p.Need : need;
                int Take(ref int all) { var n = each ? Math.Min(want, all) : all; if (each) all -= n; return n; }
                int h = Take(ref have), n = Take(ref nested), s = Take(ref sent), c = Take(ref cut);
                var isCut = c >= want;
                rows.Add(new(p, isCut ? "cut" : cutting ? "cutting" : c > 0 ? "partlyCut" : s >= want ? "sent" : s > 0 ? "partlySent" : n > 0 ? "nested" : where.Length > 0 ? "inJob" : "imported",
                    want, h, n, s, c, isCut, Math.Max(n, Math.Max(s, c)) >= want, each ? "" : string.Join(", ", ps.Where(x => x.Id != p.Id && x.DrawingNo != p.DrawingNo).Select(x => x.DrawingNo).Distinct().Take(4)), where));
            }
        }
        return rows;
    }

    // ---- kept, and confirmed on the floor ------------------------------------------------------------------------
    private async Task Sync(CancellationToken ct)
    {
        await _one.WaitAsync(ct);
        try
        {
            string? url; string key; List<(long Id, string Number, string Name)> orders;
            await using (var c = await ds.OpenConnectionAsync(ct))
            {
                if ((url = await c.Setting("gnezdo.url")) is null) return;
                key = await c.Setting("gnezdo.key") ?? "";
                orders = await Orders(c);
            }
            await Look(url, key, ct);
            var all = await Projects(url, key, ct);
            foreach (var o in orders) await Keep(o.Id, o.Number, await OfOrder(url, key, all, o.Number, o.Name, ct));
            await using var c2 = await ds.OpenConnectionAsync(ct);
            await c2.Exec("DELETE FROM nested n WHERE NOT EXISTS (SELECT 1 FROM part p WHERE p.id = n.part_id AND p.kind IN ('L', 'X'))");
        }
        finally { _one.Release(); }
    }

    private static Task<List<(long, string, string)>> Orders(NpgsqlConnection c) => c.Rows("""
        SELECT id, number, name FROM ord o WHERE NOT archived AND number <> '' AND EXISTS (SELECT 1 FROM item i JOIN drawing d ON d.item_id = i.id JOIN part p ON p.drawing_id = d.id WHERE i.ord_id = o.id AND p.kind IN ('L', 'X')) ORDER BY id
        """, r => (r.GetInt64(0), r.GetString(1), r.GetString(2).Trim()));

    private async Task Keep(long ord, string number, List<There>? project)
    {
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await Floor.Lock(c);
        // a piece reported as unusable is not there, until it is cut again
        var parts = await c.Rows("""
            SELECT p.id, d.item_id, d.no, p.pos, p.qty, coalesce((SELECT jsonb_agg(jsonb_build_array(b.pos, b.n)) FROM bad_part b WHERE order_key(b.order_no) = order_key($2)
                AND upper(regexp_replace(b.drawing, '[^[:alnum:]]', '', 'g')) = upper(regexp_replace(d.no, '[^[:alnum:]]', '', 'g'))), '[]')::text
            FROM part p JOIN drawing d ON d.id = p.drawing_id JOIN item i ON i.id = d.item_id JOIN ord o ON o.id = i.ord_id
            WHERE i.ord_id = $1 AND NOT o.archived AND p.kind IN ('L', 'X') ORDER BY i.sort, i.id, p.sort, p.id
            """, r =>
        {
            string no = r.GetString(2), pos = r.GetString(3);
            using var j = JsonDocument.Parse(r.GetString(5));
            var bad = j.RootElement.EnumerateArray().Where(b => Position(b[0].GetString()!) is var x && (x == Position(pos) || x.Length == 0)).Sum(b => b[1].GetInt32());
            return new Here(r.GetInt64(0), r.GetInt64(1), no, pos, Same(no), Position(pos), (int)Math.Clamp(Math.Ceiling(r.GetDecimal(4)), 1, 100_000_000), bad);
        }, ord, number);
        if (parts.Count == 0) return;
        if (project is null && !Lists)
        {
            // it can be there under a name that cannot be guessed: nothing is known, so nothing is said to be missing
            var gone = await c.Exec("DELETE FROM nested WHERE part_id = ANY($1)", parts.ConvertAll(p => p.Id).ToArray());
            await tx.CommitAsync();
            if (gone > 0) live.Bump();
            return;
        }
        var ids = parts.ConvertAll(p => p.Id).ToArray();
        // sheet metal, all of it nested: then nesting is done; said once, when it becomes so
        const string AllNested = """
            SELECT d.item_id FROM part p JOIN drawing d ON d.id = p.drawing_id LEFT JOIN nested n ON n.part_id = p.id WHERE p.id = ANY($1) GROUP BY d.item_id HAVING bool_and(coalesce(n.is_nested, false))
            """;
        var was = (await c.Rows(AllNested, r => r.GetInt64(0), ids)).ToHashSet();
        var changed = 0;
        foreach (var x in Match(parts, project))
            changed += await c.Exec("""
                INSERT INTO nested (part_id, status, need, have, nested, sent, cut, is_cut, is_nested, shared, sheets) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                ON CONFLICT (part_id) DO UPDATE SET status = $2, need = $3, have = $4, nested = $5, sent = $6, cut = $7, is_cut = $8, is_nested = $9, shared = $10, sheets = $11
                WHERE (nested.status, nested.need, nested.have, nested.nested, nested.sent, nested.cut, nested.is_cut, nested.is_nested, nested.shared, nested.sheets) IS DISTINCT FROM ($2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                """, x.P.Id, x.Status, x.Need, x.Have, x.Nested, x.Sent, x.Cut, x.IsCut, x.IsNested, x.Shared, x.Sheets);
        var now = (await c.Rows(AllNested, r => r.GetInt64(0), ids)).Where(i => !was.Contains(i)).ToArray();

        // cut in GNEZDO: the part is confirmed; marked as not cut there after all: open again. A job deleted there changes nothing.
        var cut = await c.Rows("SELECT p.id FROM part p JOIN nested n ON n.part_id = p.id WHERE p.id = ANY($1) AND n.is_cut AND NOT p.done AND NOT EXISTS (SELECT 1 FROM not_cut h WHERE h.id = p.id AND h.cut >= n.cut)", r => r.GetInt64(0), ids);
        var back = await c.Rows("SELECT p.id FROM part p JOIN nested n ON n.part_id = p.id WHERE p.id = ANY($1) AND p.done AND p.done_by = $2 AND NOT n.is_cut AND n.is_nested", r => r.GetInt64(0), ids, Name);
        await Said("gnezdo.cut", [.. cut], [], async () =>
        {
            await c.Exec("UPDATE part SET done = true, done_by = $2, done_at = now() WHERE id = ANY($1)", cut.ToArray(), Name);
            // as when a person confirms the last part
            await c.Exec("""
                UPDATE item i SET done = i.done || jsonb_build_object('cut', now()) || CASE WHEN 'nest' = ANY(i.route) AND NOT i.done ? 'nest' THEN jsonb_build_object('nest', now()) ELSE '{}' END
                WHERE i.id IN (SELECT d.item_id FROM part p JOIN drawing d ON d.id = p.drawing_id WHERE p.id = ANY($1)) AND 'cut' = ANY(i.route) AND NOT i.done ? 'cut'
                  AND NOT EXISTS (SELECT 1 FROM drawing d WHERE d.item_id = i.id AND NOT (d.confirmed OR (d.has_bom AND NOT parts_open(d.id, i.route, 'cut'))))
                """, cut.ToArray());
        });
        await Said("gnezdo.back", [.. back], [], async () =>
        {
            await c.Exec("UPDATE part SET done = false, done_by = NULL, done_at = NULL WHERE id = ANY($1)", back.ToArray());
            await Floor.Reopen(c, [.. parts.Where(p => back.Contains(p.Id)).Select(p => p.Item).Distinct()]);
        });
        var nest = now.Length == 0 ? [] : (await c.Rows("SELECT id FROM item WHERE id = ANY($1) AND 'nest' = ANY(route) AND NOT done ? 'nest'", r => r.GetInt64(0), now)).ToArray();
        await Said("gnezdo.nest", null, nest, () => c.Exec("UPDATE item SET done = done || jsonb_build_object('nest', now()) WHERE id = ANY($1)", nest));
        await tx.CommitAsync();
        if (changed > 0) live.Bump();

        // one line in the history, by GNEZDO; nobody can undo it, and it does not stand in the way of undoing what a person did (undo_event)
        async Task Said(string act, long[]? partIds, long[] items, Func<Task> what)
        {
            var l = partIds is null ? [.. parts.Where(p => items.Contains(p.Item))] : parts.Where(p => partIds.Contains(p.Id)).ToList();
            if (l.Count == 0) return;
            var names = partIds is null ? l.Select(p => p.DrawingNo).Distinct().ToList()
                : l.GroupBy(p => p.DrawingNo).Select(g => g.Any(p => p.PosText.Length > 0) ? $"{g.Key} ({string.Join(", ", g.Select(p => p.PosText).Take(12))}{(g.Count() > 12 ? " …" : "")})" : g.Key).ToList();
            var e = await c.One<long>("INSERT INTO event (user_name, act, ord_id, items, args, undoable) VALUES ($1, $2, $3, $4, $5, false) RETURNING id", Name, act, ord, l.Select(p => p.Item).Distinct().ToArray(),
                Json.Of(new { order = number, n = l.Count, list = string.Join(", ", names.Take(8)) + (names.Count > 8 ? " …" : "") }));
            await c.Exec("SELECT set_config('sova.event', $1, true)", e.ToString(CultureInfo.InvariantCulture));
            await what();
            await c.Exec("SELECT set_config('sova.event', '', true)");
        }
    }

    // ---- settings ------------------------------------------------------------------------------------------------
    public record GnezdoSettings(string? Url, string? Key);

    public static void MapGnezdo(WebApplication app)
    {
        var g = app.MapGroup("/api/settings/gnezdo").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (NpgsqlDataSource ds, Gnezdo me) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok(new { url = await c.Setting("gnezdo.url") ?? "", hasKey = await c.Setting("gnezdo.key") is not null, problem = me.Problem, lists = me.Lists });
        });
        // saved only when GNEZDO answers with it; "orders": those on the floor GNEZDO has a project for, "of": all that have laser parts
        g.MapPut("", async (GnezdoSettings s, NpgsqlDataSource ds, Gnezdo me, Live live, CancellationToken ct) =>
        {
            int found = 0, of = 0; me.Lists = true;
            await me._one.WaitAsync(ct);
            try
            {
                await using var c = await ds.OpenConnectionAsync(ct);
                if (string.IsNullOrWhiteSpace(s.Url))
                {
                    // what was confirmed stays confirmed
                    await c.SetSetting("gnezdo.url", null); await c.SetSetting("gnezdo.key", null);
                    await c.Exec("DELETE FROM nested");
                }
                else
                {
                    var url = Kos.CleanUrl(s.Url);
                    var had = await c.Setting("gnezdo.url");
                    // the saved key goes only to the address it was saved for
                    var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : had == url ? await c.Setting("gnezdo.key") ?? "" : "";
                    await me.Look(url, key, ct);
                    await c.SetSetting("gnezdo.url", url); await c.SetSetting("gnezdo.key", key);
                    var all = await me.Projects(url, key, ct);
                    foreach (var (id, number, name) in await Orders(c))
                    {
                        var p = await me.OfOrder(url, key, all, number, name, ct);
                        of++; if (p is not null) found++;
                        await me.Keep(id, number, p);
                    }
                }
                me.Problem = null;
                live.Bump();
            }
            finally { me._one.Release(); }
            return Results.Ok(new { orders = found, of });
        });
    }
}
