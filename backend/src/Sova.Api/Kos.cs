using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>KOS, through its read-only MCP connector: the orders, their drawings and bills of materials.
/// SOVA only reads; it has no call that changes anything in KOS.</summary>
public sealed class Kos(IHttpClientFactory http, NpgsqlDataSource ds, Live live, Away away, ILogger<Kos> log)
{
    private static readonly string[] Colors = ["#1e8db5", "#4c9a2a", "#d39b00", "#8a4fb3", "#d0503a", "#a8683a", "#2f9e8f", "#c2497f", "#5b6fc4", "#7d8a2e"];

    // ---- the connection ------------------------------------------------------------------------------------------
    public static string CleanUrl(string? s)
    {
        s = s?.Trim() ?? "";
        if (s.Length > 0 && !s.Contains("://", StringComparison.Ordinal)) s = "http://" + s;
        if (!Uri.TryCreate(s, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) throw new Refused("badAddress");
        return $"{u.Scheme}://{u.Authority}";
    }

    private async Task<(string Url, string Key)> Connection()
    {
        await using var c = await ds.OpenConnectionAsync();
        return _saved = (await c.Setting("kos.url") ?? throw new Refused("kosNotSet"), await c.Setting("kos.key") ?? "");
    }
    private (string Url, string Key) _saved;
    private sealed record Http(string Message);

    /// <summary>One question to KOS. Whether it can be read at all is kept for the warnings, for the connection that is saved.</summary>
    public async Task<JsonElement> Call((string Url, string Key) k, string tool, object args, CancellationToken ct, bool quiet = false)
    {
        try { var r = await Ask(k, tool, args, ct, quiet); if (k == _saved) away.Kos = null; return r; }
        catch (Refused r)
        {
            if (k == _saved) away.Kos = r.Code is "kosUnreachable" or "kosCertificate" or "kosKey" or "kosOff" or "kosNotKos" || r.Args is Http ? r.Code : null;
            throw;
        }
    }
    /// <summary>Whether KOS answers again, when it did not.</summary>
    public async Task Look(CancellationToken ct) { if (away.Kos is not null) await Call(await Connection(), "list_orders", new { limit = 1 }, ct, true); }

    private async Task<JsonElement> Ask((string Url, string Key) k, string tool, object args, CancellationToken ct, bool quiet = false)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, k.Url + "/mcp")
        {
            // as text, not JsonContent: KOS needs the Content-Length, which a streamed body does not have
            Content = new StringContent(JsonSerializer.Serialize(new { jsonrpc = "2.0", id = 1, method = "tools/call", @params = new { name = tool, arguments = args } }), System.Text.Encoding.UTF8, "application/json"),
        };
        if (k.Key.Length > 0) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", k.Key);
        try
        {
            using var res = await http.CreateClient("kos").SendAsync(req, ct);
            if (res.StatusCode == HttpStatusCode.Unauthorized) throw new Refused("kosKey");
            if (res.StatusCode == HttpStatusCode.NotFound) throw new Refused("kosOff");
            if (!res.IsSuccessStatusCode) throw new Refused("kosError", new Http($"HTTP {(int)res.StatusCode}"));
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new Refused("kosNotKos");
            if (doc.RootElement.TryGetProperty("error", out var e)) throw new Refused("kosError", new { message = S(e, "message") });
            var r = doc.RootElement.GetProperty("result");
            var text = r.GetProperty("content")[0].GetProperty("text").GetString() ?? "";
            if (r.TryGetProperty("isError", out var bad) && bad.ValueKind == JsonValueKind.True) throw new Refused("kosError", new { message = text });
            using var inner = JsonDocument.Parse(text);
            return inner.RootElement.ValueKind == JsonValueKind.Object ? inner.RootElement.Clone() : throw new Refused("kosNotKos");
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError)
        {
            if (!quiet) log.LogWarning(e, "The certificate of KOS at {Url} is not accepted", k.Url);
            throw new Refused("kosCertificate", new { url = k.Url });
        }
        catch (HttpRequestException e)
        {
            if (!quiet) log.LogWarning(e, "KOS does not answer at {Url}", k.Url);
            throw new Refused("kosUnreachable", new { url = k.Url });
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("kosUnreachable", new { url = k.Url }); }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException) { throw new Refused("kosNotKos"); }
    }

    private static string Short(string s) => s.Length > 60 ? s[..60] + "…" : s;
    private static string S(JsonElement e, string n) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(n, out var v) ? v.ValueKind switch { JsonValueKind.String => Texts.Of(v).Trim(), JsonValueKind.Number => v.GetRawText(), _ => "" } : "";
    private static long? L(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var r) ? r : null;
    /// <summary>A number of pieces or a size. One that cannot be true is not guessed: the order is refused, saying where it is.</summary>
    private static decimal? D(JsonElement e, string n, string drawing) => !e.TryGetProperty(n, out var v) || v.ValueKind != JsonValueKind.Number ? null
        : v.TryGetDecimal(out var r) && Math.Abs(r) < Most ? r : throw new Refused("kosNumber", new { drawing, value = Short(v.GetRawText()) });
    private const decimal Most = 1_000_000_000_000_000_000;
    private static decimal Times(decimal a, decimal b, string drawing) => b == 0 || Math.Abs(a) < Most / Math.Abs(b) ? a * b : throw new Refused("kosNumber", new { drawing, value = $"{N(a)} × {N(b)}" });
    private static IEnumerable<JsonElement> List(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Array ? v.EnumerateArray() : [];
    /// <summary>The lines of an order or a BOM. One that is no line would mean a drawing or a part lost without a word.</summary>
    private static List<JsonElement> Lines(JsonElement e, string n) => List(e, n).ToList() is var l && l.Find(x => x.ValueKind != JsonValueKind.Object) is { ValueKind: not JsonValueKind.Undefined } bad ? throw new Refused("kosAnswer", new { text = Short(bad.GetRawText()) }) : l;

    // ---- reading an order ----------------------------------------------------------------------------------------
    private sealed record Part(string Pos, char Kind, string Name, string Size, decimal Qty);
    private sealed class Drawing { public long? KosId; public required string No, Name, Url, Parent; public decimal Qty; public bool HasBom, HasSub; public List<Part> Parts = []; }
    private sealed record Order(long KosId, string Number, string Name, string Customer, string Url, List<(string Sklop, List<Drawing> Drawings)> Sklopi);

    private static string N(decimal d) => d.ToString("0.##", CultureInfo.InvariantCulture);

    private static Part ToPart(JsonElement l, string drawing)
    {
        // KOS counts a material by its length (A), its area (B) or by the piece (C)
        var kind = S(l, "type") == "material" ? S(l, "kind") switch { "A" => 'S', "B" => 'L', "C" => 'H', _ => 'X' } : 'X';
        decimal? len = D(l, "length_mm", drawing), wid = D(l, "width_mm", drawing), dia = D(l, "diameter_mm", drawing), inner = D(l, "inner_diameter_mm", drawing);
        var size = dia is > 0 ? "⌀" + N(dia.Value) + (inner is > 0 ? "/" + N(inner.Value) : "") : len is > 0 ? N(len.Value) + (wid is > 0 ? " × " + N(wid.Value) : "") : "";
        string name = S(l, "name"), mat = S(l, "mat");
        if (mat.Length > 0 && !name.Contains(mat, StringComparison.OrdinalIgnoreCase)) name = name.Length > 0 ? $"{name}, {mat}" : mat;
        return new Part(S(l, "pos"), kind, name, size, D(l, "qty", drawing) ?? 1);
    }

    /// <param name="known">BOMs that were read before; the new ones are added. Without it, all are asked for.</param>
    private async Task<Order> Read(long kosId, CancellationToken ct, Dictionary<long, JsonElement>? known = null)
    {
        var k = await Connection();
        var o = await Call(k, "get_order", new { id = kosId }, ct, known is not null);
        var boms = known ?? [];
        var sklopi = new List<(string, List<Drawing>)>();
        foreach (var name in List(o, "sklopi").Where(s => s.ValueKind == JsonValueKind.String).Select(s => Texts.Of(s).Trim())) sklopi.Add((name, []));
        var steps = 0;
        foreach (var line in Lines(o, "lines"))
        {
            var sk = S(line, "sklop");
            var i = sklopi.FindIndex(s => s.Item1 == sk);
            if (i < 0) { sklopi.Add((sk, [])); i = sklopi.Count - 1; }
            var no = First(S(line, "drawing_no"), S(line, "artikel_no"), S(line, "name"));
            await Add(sklopi[i].Item2, L(line, "artikel_id"), no, S(line, "name"), D(line, "qty", no) ?? 1, "", []);
        }
        sklopi.RemoveAll(s => s.Item2.Count == 0);
        foreach (var d in sklopi.SelectMany(s => s.Item2)) foreach (var p in d.Parts) Times(p.Qty, d.Qty, d.No);
        return new Order(kosId, S(o, "number"), S(o, "name"), S(o, "customer"), S(o, "url"), sklopi);

        static string First(params string[] v) => v.FirstOrDefault(x => x.Length > 0) ?? "?";

        // a drawing and, below it, the drawings of its sub-assemblies; the same drawing twice in a sklop counts together
        async Task Add(List<Drawing> to, long? id, string no, string name, decimal qty, string parent, long[] path)
        {
            if (id is { } a && path.Contains(a)) return;   // a drawing inside itself
            // as deep as it goes; a BOM that never ends is refused, not cut off
            if (++steps > 50_000) throw new Refused("kosEndless", new { drawing = no });
            var d = to.Find(x => id is not null ? x.KosId == id : x.KosId is null && x.No == no);
            if (d is null) to.Add(d = new Drawing { KosId = id, No = no, Name = name, Url = "", Parent = parent });
            d.Qty += qty;
            if (id is null) return;
            if (!boms.TryGetValue(id.Value, out var b)) boms[id.Value] = b = await Call(k, "get_artikel", new { id = id.Value }, ct, known is not null);
            d.Url = S(b, "url");
            if (d.Name.Length == 0) d.Name = S(b, "name");
            var lines = Lines(b, "lines");
            d.HasBom = lines.Count > 0;
            d.Parts = [.. lines.Where(l => S(l, "type") != "sub-assembly").Select(l => ToPart(l, d.No)).Where(p => p.Name.Length > 0 || p.Pos.Length > 0)];
            d.HasSub = lines.Any(l => S(l, "type") == "sub-assembly");
            foreach (var l in lines.Where(l => S(l, "type") == "sub-assembly"))
                await Add(to, L(l, "artikel_id"), First(S(l, "drawing_no"), S(l, "artikel_no"), S(l, "name")), S(l, "name"), Times(qty, D(l, "qty", d.No) ?? 1, d.No), d.No, [.. path, id.Value]);
        }
    }

    /// <summary>One made piece that belongs to no other drawing: there is nothing to put together or weld. (A sub-assembly is welded into its drawing.)</summary>
    private static bool Single(Drawing d) => !d.HasSub && d.Parent.Length == 0 && d.Parts.Where(p => p.Kind is 'L' or 'S' or 'X').ToList() is [{ Qty: <= 1 }];
    private static string[] Route(List<Floor.Stage> stages, Drawing d, string delivery) =>
        Floor.UsualRoute(stages, delivery, new(d.Parts.Count(p => p.Kind == 'L'), d.Parts.Count(p => p.Kind == 'S'), d.Parts.Count(p => p.Kind == 'X'), d.HasBom, Single(d)));

    // ---- adding and refreshing -----------------------------------------------------------------------------------
    public async Task<long> Import(Floor.Who who, long kosId, CancellationToken ct)
    {
        var o = await Read(kosId, ct);
        if (o.Sklopi.Count == 0) throw new Refused("orderEmpty", new { order = o.Number });
        await using var c = await ds.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await Floor.Lock(c);
        if (await c.One<bool>("SELECT EXISTS (SELECT 1 FROM ord WHERE kos_id = $1 AND NOT archived)", kosId)) throw new Refused("orderHere", new { order = o.Number });
        var n = await c.One<long>("SELECT count(*) FROM ord");
        var id = await c.One<long>("INSERT INTO ord (kos_id, number, name, customer, color, url) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            kosId, o.Number, o.Name, o.Customer, Colors[n % Colors.Length], o.Url);
        var sort = 0;
        var stages = await Floor.StagesAsync(c);
        foreach (var (sklop, drawings) in o.Sklopi) { for (var n1 = 0; n1 < drawings.Count; n1++) await NewDrawing(c, stages, id, sklop, drawings[n1], Route(stages, drawings[n1], "open"), sort++, n1); }
        await Log(c, who, "order.add", id, new { order = o.Number, drawings = o.Sklopi.Sum(s => s.Drawings.Count) });
        await tx.CommitAsync(ct);
        live.Bump();
        return id;
    }

    /// <summary>Every drawing is on its way by itself; the sklop only groups them.</summary>
    private static async Task NewDrawing(NpgsqlConnection c, List<Floor.Stage> stages, long ordId, string sklop, Drawing d, string[] route, int sort, int nr)
    {
        var item = await c.One<long>("INSERT INTO item (ord_id, sklop, route, sort) VALUES ($1, $2, $3, $4) RETURNING id", ordId, sklop, route, sort);
        var id = await c.One<long>("INSERT INTO drawing (item_id, kos_id, no, name, qty, parent, has_bom, single, url, sort) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id",
            item, d.KosId, d.No, d.Name, d.Qty, d.Parent, d.HasBom, Single(d), d.Url, nr);
        var n = 0;
        foreach (var p in d.Parts) await NewPart(c, id, p, p.Qty * d.Qty, n++);
        await c.Exec("UPDATE drawing SET sign = sign_of(id) WHERE id = $1", id);
        await c.Exec("UPDATE item SET route = $2 WHERE id = $1", item, await Advice.FromPast(c, stages, id, route));
    }

    private static Task NewPart(NpgsqlConnection c, long drawing, Part p, decimal qty, int sort) => c.Exec(
        "INSERT INTO part (drawing_id, pos, kind, name, size, qty, sort) VALUES ($1, $2, $3, $4, $5, $6, $7)", drawing, p.Pos, p.Kind.ToString(), p.Name, p.Size, qty, sort);

    private static Task Log(NpgsqlConnection c, Floor.Who who, string act, long ord, object args) => c.Exec(
        "INSERT INTO event (user_id, user_name, act, ord_id, args, undoable) VALUES ($1, $2, $3, $4, $5, false)", who.Id, who.Name, act, ord, Json.Of(args));

    private sealed record OldPart(long Id, long Drawing, string Pos, string Name, string Size, decimal Qty);

    private sealed record OldDrawing(long Id, string Sklop, long? Kos, string No, long Item, string Name, decimal Qty, string Parent, bool HasBom);

    private static async Task<(List<OldDrawing> Drawings, ILookup<long, OldPart> Parts)> Here(NpgsqlConnection c, long ordId) => (
        await c.Rows("SELECT d.id, i.sklop, d.kos_id, d.no, i.id, d.name, d.qty, d.parent, d.has_bom FROM drawing d JOIN item i ON i.id = d.item_id WHERE i.ord_id = $1 ORDER BY i.sort, i.id",
            r => new OldDrawing(r.GetInt64(0), r.GetString(1), r.Long(2), r.GetString(3), r.GetInt64(4), r.GetString(5), r.GetDecimal(6), r.GetString(7), r.GetBoolean(8)), ordId),
        (await c.Rows("SELECT p.id, p.drawing_id, p.pos, p.name, p.size, p.qty FROM part p JOIN drawing d ON d.id = p.drawing_id JOIN item i ON i.id = d.item_id WHERE i.ord_id = $1 ORDER BY p.sort, p.id",
            r => new OldPart(r.GetInt64(0), r.GetInt64(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetDecimal(5)), ordId)).ToLookup(p => p.Drawing));

    /// <summary>Which drawing here is which one in KOS. First those in the same sklop; then those KOS moved to another sklop, or whose sklop has another
    /// name now: they stay where they are on the floor, with all that is done. A number counts when the artikel was made anew in KOS.</summary>
    private static Dictionary<Drawing, OldDrawing> Match(Order o, List<OldDrawing> old)
    {
        var kept = new HashSet<long>();
        var known = new Dictionary<Drawing, OldDrawing>();
        foreach (var (same, byNo) in new[] { (true, false), (false, false), (true, true), (false, true) })
            foreach (var (sklop, drawings) in o.Sklopi)
                foreach (var d in drawings.Where(d => !known.ContainsKey(d)))
                    if (old.Find(x => !kept.Contains(x.Id) && (!same || x.Sklop == sklop) && (byNo || d.KosId is null ? x.No == d.No : x.Kos == d.KosId)) is { } x) { known[d] = x; kept.Add(x.Id); }
        return known;
    }

    /// <summary>The same drawing, but not the same as before: in another sklop, with another name, number of pieces or parent.</summary>
    private static bool Other(OldDrawing was, string sklop, Drawing d) =>
        was.Sklop != Texts.NoZero(sklop) || was.No != Texts.NoZero(d.No) || was.Name != Texts.NoZero(d.Name) || was.Qty != d.Qty || was.Parent != Texts.NoZero(d.Parent) || was.HasBom != d.HasBom;

    // ---- the note "changed in KOS" -------------------------------------------------------------------------------
    private sealed record Change(int Added, int Removed, int Changed);

    /// <summary>Notes whether a refresh of this order would change something; nothing else is written. True when the note is new, another one or gone.</summary>
    /// <param name="boms">BOMs that were read some time ago. A difference is believed only after they are read again.</param>
    public async Task<bool> Check(long ordId, long kosId, Dictionary<long, JsonElement> boms, CancellationToken ct)
    {
        var (now, was) = await Compare(ordId, await Read(kosId, ct, boms), ct);
        if (now == was) return false;
        if (now is not null)
        {
            var fresh = new Dictionary<long, JsonElement>();
            var o = await Read(kosId, ct, fresh);
            foreach (var (id, b) in fresh) boms[id] = b;
            (now, was) = await Compare(ordId, o, ct);
            if (now == was) return false;
        }
        await using var c = await ds.OpenConnectionAsync(ct);
        return now is null
            ? await c.Exec("DELETE FROM kos_change WHERE ord_id = $1", ordId) > 0
            : await c.Exec("""
                INSERT INTO kos_change (ord_id, added, removed, changed) SELECT id, $2, $3, $4 FROM ord WHERE id = $1 AND NOT archived
                ON CONFLICT (ord_id) DO UPDATE SET added = $2, removed = $3, changed = $4
                """, ordId, now.Added, now.Removed, now.Changed) > 0;
    }

    private async Task<(Change? Now, Change? Was)> Compare(long ordId, Order o, CancellationToken ct)
    {
        await using var c = await ds.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);   // all as at one moment
        var was = (await c.Rows("SELECT added, removed, changed FROM kos_change WHERE ord_id = $1", r => new Change(r.GetInt32(0), r.GetInt32(1), r.GetInt32(2)), ordId)).FirstOrDefault();
        var head = (await c.Rows("SELECT number, name, customer FROM ord WHERE id = $1", r => (r.GetString(0), r.GetString(1), r.GetString(2)), ordId)).FirstOrDefault();
        var (old, parts) = await Here(c, ordId);
        var known = Match(o, old);
        var changed = 0;
        foreach (var (sklop, drawings) in o.Sklopi)
            foreach (var d in drawings)
                if (known.TryGetValue(d, out var x) && (Other(x, sklop, d) || !SameParts(d, parts[x.Id]))) changed++;
        var now = new Change(o.Sklopi.Sum(s => s.Drawings.Count) - known.Count, old.Count - known.Count, changed);
        return (now is { Added: 0, Removed: 0, Changed: 0 } && head == (Texts.NoZero(o.Number), Texts.NoZero(o.Name), Texts.NoZero(o.Customer)) ? null : now, was);
    }

    /// <summary>The order of the parts does not matter.</summary>
    private static bool SameParts(Drawing d, IEnumerable<OldPart> old)
    {
        var left = old.Select(p => (p.Pos, p.Name, p.Size, p.Qty)).ToList();
        return d.Parts.All(p => left.Remove((Texts.NoZero(p.Pos), Texts.NoZero(p.Name), Texts.NoZero(p.Size), p.Qty * d.Qty))) && left.Count == 0;
    }

    /// <summary>Reads the order again. What is done stays done; a part whose material, size or number of pieces changed is open again.</summary>
    public async Task<object> Refresh(Floor.Who who, long ordId, CancellationToken ct)
    {
        long kosId;
        await using (var c0 = await ds.OpenConnectionAsync(ct))
            kosId = await c0.One<long>("SELECT kos_id FROM ord WHERE id = $1 AND NOT archived", ordId);
        if (kosId == 0) throw new Refused("notFound", null, 404);
        var o = await Read(kosId, ct);
        if (o.Sklopi.Count == 0) throw new Refused("orderEmpty", new { order = o.Number });

        await using var c = await ds.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await Floor.Lock(c);
        int added = 0, removed = 0, changed = 0;
        var delivery = await c.One<string>("SELECT delivery FROM ord WHERE id = $1", ordId) ?? "open";
        await c.Exec("UPDATE ord SET number = $2, name = $3, customer = $4, url = $5, synced_at = now() WHERE id = $1", ordId, o.Number, o.Name, o.Customer, o.Url);
        var stages = await Floor.StagesAsync(c);
        var (old, oldParts) = await Here(c, ordId);
        var known = Match(o, old);
        var kept = known.Values.Select(x => x.Id).ToHashSet();
        var sort = 0;
        foreach (var (sklop, drawings) in o.Sklopi)
        {
            for (var n = 0; n < drawings.Count; n++)
            {
                var d = drawings[n];
                if (!known.TryGetValue(d, out var was)) { await NewDrawing(c, stages, ordId, sklop, d, Route(stages, d, delivery), sort++, n); added++; continue; }
                await c.Exec("UPDATE drawing SET no = $2, name = $3, qty = $4, parent = $5, has_bom = $6, url = $7, sort = $8, single = $9, kos_id = $10 WHERE id = $1", was.Id, d.No, d.Name, d.Qty, d.Parent, d.HasBom, d.Url, n, Single(d), d.KosId);
                await c.Exec("UPDATE item SET sort = $2, sklop = $3 WHERE id = $1", was.Item, sort++, sklop);
                var parts = await Parts(was.Id, d);
                if (parts || Other(was, sklop, d)) changed++;
                if (!parts) continue;
                // made of something else now: what was suggested for it no longer counts
                await c.Exec("UPDATE drawing SET sign = sign_of(id) WHERE id = $1", was.Id);
                await c.Exec("DELETE FROM advice WHERE drawing_id = $1", was.Id);
                if (await c.One<bool>("SELECT zone_id IS NULL AND done = '{}' FROM item WHERE id = $1", was.Item))
                    await c.Exec("UPDATE item SET route = $2 WHERE id = $1", was.Item, await Advice.FromPast(c, stages, was.Id, Route(stages, d, delivery)));
            }
        }
        foreach (var x in old.Where(x => !kept.Contains(x.Id)))
        {
            await c.Exec("DELETE FROM part WHERE drawing_id = $1", x.Id);
            await c.Exec("DELETE FROM drawing WHERE id = $1", x.Id);
            await c.Exec("DELETE FROM advice WHERE drawing_id = $1", x.Id);
            removed++;
        }
        await c.Exec("DELETE FROM item i WHERE ord_id = $1 AND NOT EXISTS (SELECT 1 FROM drawing d WHERE d.item_id = i.id)", ordId);
        await Floor.Reopen(c, [.. await c.Rows("SELECT id FROM item WHERE ord_id = $1", r => r.GetInt64(0), ordId)]);
        await c.Exec("DELETE FROM kos_change WHERE ord_id = $1", ordId);
        await Log(c, who, "order.refresh", ordId, new { order = o.Number, added, removed, changed });
        await tx.CommitAsync(ct);
        live.Bump();
        return new { added, removed, changed };

        async Task<bool> Parts(long drawing, Drawing d)
        {
            var left = oldParts[drawing].ToList();
            var diff = false;
            for (var n = 0; n < d.Parts.Count; n++)
            {
                var p = d.Parts[n];
                var qty = p.Qty * d.Qty;
                var was = left.Find(x => x.Pos == p.Pos && x.Name == p.Name && x.Size == p.Size);
                if (was is null) { await NewPart(c, drawing, p, qty, n); diff = true; continue; }
                left.Remove(was);
                var more = qty > was.Qty;   // more pieces than before: not all are there
                if (qty != was.Qty) diff = true;
                await c.Exec("UPDATE part SET qty = $2, sort = $3, done = done AND NOT $4, done_by = CASE WHEN $4 THEN NULL ELSE done_by END, done_at = CASE WHEN $4 THEN NULL ELSE done_at END WHERE id = $1", was.Id, qty, n, more);
            }
            foreach (var x in left) { await c.Exec("DELETE FROM part WHERE id = $1", x.Id); diff = true; }
            return diff;
        }
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record KosSettings(string? Url, string? Key);
    public record AddOrder(long KosId);

    public static void MapKos(WebApplication app)
    {
        var admin = app.MapGroup("/api/settings/kos").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        admin.MapGet("", async (NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok(new { url = await c.Setting("kos.url") ?? "", hasKey = await c.Setting("kos.key") is not null });   // the key itself never leaves the server
        });
        // saved only when KOS answers with it
        admin.MapPut("", async (KosSettings s, NpgsqlDataSource ds, Kos kos, Live live, Away away, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            if (string.IsNullOrWhiteSpace(s.Url))
            {
                await c.SetSetting("kos.url", null); await c.SetSetting("kos.key", null);
                away.Kos = null;
                live.Bump();
                return Results.Ok(new { orders = 0 });
            }
            var url = CleanUrl(s.Url);
            var had = await c.Setting("kos.url");
            // the saved key goes only to the address it was saved for
            var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : had == url ? await c.Setting("kos.key") ?? "" : "";
            var r = await kos.Call((url, key), "list_orders", new { limit = 1 }, ct);
            await c.SetSetting("kos.url", url); await c.SetSetting("kos.key", key);
            away.Kos = null;
            live.Bump();
            return Results.Ok(new { orders = L(r, "found") ?? 0 });
        });

        app.MapGet("/api/kos/orders", async (string? q, HttpContext x, Kos kos, NpgsqlDataSource ds, CancellationToken ct) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            var r = await kos.Call(await kos.Connection(), "list_orders", new { query = q ?? "", limit = 50 }, ct);
            await using var c = await ds.OpenConnectionAsync(ct);
            var here = (await c.Rows("SELECT kos_id FROM ord WHERE NOT archived AND kos_id IS NOT NULL", y => y.GetInt64(0))).ToHashSet();
            return Results.Ok(new
            {
                found = L(r, "found") ?? 0,
                orders = List(r, "orders").Select(o => new { kosId = L(o, "id"), number = S(o, "number"), name = S(o, "name"), customer = S(o, "customer"), lines = L(o, "lines") ?? 0, confirmed = S(o, "status") == "potrjeno", here = L(o, "id") is { } i && here.Contains(i) }),
            });
        });
        app.MapPost("/api/orders", async (AddOrder o, HttpContext x, Kos kos, Gnezdo gnezdo, CancellationToken ct) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            var id = await kos.Import(x.Who(), o.KosId, ct);
            gnezdo.Kick();
            return Results.Ok(new { id });
        });
        app.MapPost("/api/orders/{id:long}/refresh", async (long id, HttpContext x, Kos kos, Gnezdo gnezdo, CancellationToken ct) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            var r = await kos.Refresh(x.Who(), id, ct);
            gnezdo.Kick();
            return Results.Ok(r);
        });
    }
}
