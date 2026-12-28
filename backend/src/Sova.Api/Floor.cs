using System.Globalization;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>Everything the dispatcher does. Each act is one transaction and one event; the changed rows are kept by the
/// database (see track() in 001-start.sql), so the event can be undone. One act at a time, so two people cannot mix.</summary>
public sealed class Floor(NpgsqlDataSource ds, Live live)
{
    /// <summary>A stage of work, set by the user. Whole: the sklop goes through it together. Ready: it needs complete drawings.
    /// Must: it is never left out silently. Rule: which new drawings have it in their route: all, sheet (metal), sawn (parts), never.</summary>
    public sealed record Stage(long Id, string Key, string Name, string Icon, bool Whole, bool Ready, string Rule, bool Must);
    /// <summary>Stages the program itself knows: parts are confirmed in cutting and sawing, the order's choice adds or drops the
    /// assembly, and dispatch is the end. They cannot be deleted.</summary>
    private static readonly string[] Fixed = ["nest", "cut", "saw", "post", "ship"];
    private static readonly string[] Rules = ["all", "sheet", "sawn", "never"];
    public static Task<List<Stage>> StagesAsync(NpgsqlConnection c) => c.Rows("SELECT id, key, name, icon, whole, ready, rule, must FROM stage ORDER BY sort, id",
        r => new Stage(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetBoolean(4), r.GetBoolean(5), r.GetString(6), r.GetBoolean(7)));

    /// <summary>What the bill of materials of a drawing says. Single: one made piece that belongs to no other drawing.</summary>
    public readonly record struct Made(int Sheet, int Sawn, int Unknown, bool HasBom, bool Single)
    {
        /// <summary>A drawing nothing is known about is taken for sheet metal; one made only of other drawings has nothing to cut.</summary>
        public bool IsSheet => Sheet > 0 || Sawn == 0 && (Unknown > 0 || !HasBom);
    }

    /// <summary>The usual route of a drawing, by the rules of the stages and what it is made of. A single piece is not put together
    /// with anything. The user changes it where needed.</summary>
    public static string[] UsualRoute(List<Stage> stages, string delivery, Made m) =>
        [.. stages.Where(s => s.Rule switch { "all" => true, "sheet" => m.IsSheet, "sawn" => m.Sawn > 0, _ => false }
            && !(s.Key is "pre" or "weld" && m.Single) && !(s.Key == "post" && delivery == "weld")).Select(s => s.Key)];

    /// <summary>Where a stage belongs in a route: before the first one that comes later.</summary>
    internal static void Insert(List<string> route, string key, List<Stage> stages)
    {
        int Nr(string k) => stages.FindIndex(s => s.Key == k);
        var at = route.FindIndex(k => Nr(k) > Nr(key));
        route.Insert(at < 0 ? route.Count : at, key);
    }

    private static bool Park(string? kind) => kind is "store" or "out";
    private static readonly string[] Stops = ["fault", "material", "people", "service", "other"];

    public sealed record Who(int Id, string Name);

    private sealed class Act(NpgsqlConnection c, JsonElement p, Who who)
    {
        public NpgsqlConnection C => c;
        public Who Who => who;
        public long? OrdId; public long[] Items = []; public List<Stage> Stages = [];
        public readonly Dictionary<string, object?> Args = [];

        private bool Get(string n, out JsonElement v) => p.TryGetProperty(n, out v) && v.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined);
        public bool Has(string n) => p.TryGetProperty(n, out _);
        public long? LongOr(string n) => Get(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var r) ? r : null;
        public long Long(string n) => LongOr(n) ?? throw new Refused("badRequest", new { field = n });
        public bool Flag(string n) => Get(n, out var v) && v.ValueKind == JsonValueKind.True;
        public string? Text(string n, int max = 200)
        {
            if (!Get(n, out var v) || v.ValueKind != JsonValueKind.String) return null;
            var s = Texts.Plain(v).Trim();
            return s.Length == 0 ? null : s.Length <= max ? s : throw new Refused("tooLong", new { max });
        }
        public double Num(string n, double min, double max) => Get(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d)
            ? Math.Clamp(Math.Round(d, 2), min, max) : throw new Refused("badRequest", new { field = n });
        public DateOnly? Date(string n) => Text(n) is not { } s ? null
            : DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : throw new Refused("badDate");
        /// <summary>Numbers of rows, each once.</summary>
        public long[] Ids(string n) => [.. List(n, e => e.ValueKind == JsonValueKind.Number && e.TryGetInt64(out var v) ? v : throw new Refused("badRequest", new { field = n })).Distinct()];
        public string OneOf(string n, params string[] ok) => Text(n) is { } s && ok.Contains(s) ? s : throw new Refused("badRequest", new { field = n });
        public List<T> List<T>(string n, Func<JsonElement, T> f) => Get(n, out var v) && v.ValueKind == JsonValueKind.Array ? [.. v.EnumerateArray().Select(f)] : throw new Refused("badRequest", new { field = n });
    }

    public Task Do(Who who, JsonElement p)
    {
        var act = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("act", out var a) && a.ValueKind == JsonValueKind.String ? Texts.Plain(a) : "";
        Func<Act, Task> f = act switch
        {
            "hall.add" => HallAdd, "hall.set" => HallSet, "hall.delete" => HallDelete,
            "zone.add" => ZoneAdd, "zone.set" => ZoneSet, "zone.stop" => ZoneStop, "zone.delete" => ZoneDelete,
            "person.add" => PersonAdd, "person.rename" => PersonRename, "person.delete" => PersonDelete, "person.zone" => PersonZone, "person.absence" => PersonAbsence,
            "item.move" => ItemMove, "item.start" => ItemStart, "advice.take" => x => AdviceUse(x, true), "advice.no" => x => AdviceUse(x, false), "item.confirm" => ItemConfirm, "item.sawn" => ItemSawn, "item.place" => ItemPlace, "item.route" => ItemRoute,
            "stage.add" => StageAdd, "stage.set" => StageSet, "stage.move" => StageMove, "stage.delete" => StageDelete, "stage.apply" => StageApply,
            "order.set" => OrderSet, "order.archive" => OrderArchive,
            "parts.done" => PartsDone, "part.kind" => PartKind, "drawing.confirm" => DrawingConfirm,
            _ => throw new Refused("badRequest", new { field = "act" }),
        };
        return Run(who, act, p, f);
    }

    private async Task Run(Who who, string act, JsonElement p, Func<Act, Task> f)
    {
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await Lock(c);
        var e = await c.One<long>("INSERT INTO event (user_id, user_name, act) VALUES ($1, $2, $3) RETURNING id", who.Id, who.Name, act);
        await c.Exec("SELECT set_config('sova.event', $1, true)", e.ToString(CultureInfo.InvariantCulture));
        var x = new Act(c, p, who) { Stages = await StagesAsync(c) };
        await f(x);
        if (x.Items.Length > 0) await Reopen(c, x.Items);
        // a person took back a part that is cut in GNEZDO: so it stays, until more of it is cut there (Gnezdo.cs)
        await c.Exec("""
            INSERT INTO not_cut (id, cut) SELECT DISTINCT p.id, n.cut FROM change h JOIN part p ON p.id = h.row_id JOIN nested n ON n.part_id = p.id
              WHERE h.event_id = $1 AND h.tbl = 'part' AND (h.before ->> 'done')::boolean AND NOT p.done AND n.is_cut ON CONFLICT (id) DO UPDATE SET cut = excluded.cut
            """, e);
        await c.Exec("DELETE FROM not_cut WHERE id IN (SELECT p.id FROM change h JOIN part p ON p.id = h.row_id WHERE h.event_id = $1 AND h.tbl = 'part' AND p.done)", e);
        if (!await c.One<bool>("SELECT EXISTS (SELECT 1 FROM change WHERE event_id = $1)", e)) return;   // nothing changed: no event either
        await c.Exec("UPDATE event SET ord_id = $2, items = $3, args = $4 WHERE id = $1", e, x.OrdId, x.Items, Json.Of(x.Args));
        await tx.CommitAsync();
        live.Bump();
    }

    /// <summary>One writer at a time.</summary>
    public static Task Lock(NpgsqlConnection c) => c.Exec("SELECT pg_advisory_xact_lock(7302)");

    /// <summary>Takes back the user's last act that is not taken back yet.</summary>
    public async Task Undo(Who who)
    {
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await Lock(c);
        var e = (await c.Rows("SELECT id, act, args::text, ord_id, items FROM event WHERE user_id = $1 AND undoable AND NOT undone ORDER BY id DESC LIMIT 1",
            r => (Id: r.GetInt64(0), Act: r.GetString(1), Args: r.GetString(2), Ord: r.Long(3), Items: r.GetFieldValue<long[]>(4)), who.Id)).FirstOrDefault();
        if (e.Id == 0) throw new Refused("nothingToUndo");
        // an order that was taken off and has been added again is here once already: then there is nothing to bring back
        try { if (!await c.One<bool>("SELECT undo_event($1)", e.Id)) throw new Refused("changedSince"); }
        catch (PostgresException x) when (x.SqlState is PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation) { throw new Refused("changedSince"); }
        await c.Exec("INSERT INTO event (user_id, user_name, act, ord_id, items, args, undoable) VALUES ($1, $2, 'undo', $3, $4, $5, false)",
            who.Id, who.Name, e.Ord, e.Items, new Json($$"""{"act":{{JsonSerializer.Serialize(e.Act)}},"args":{{e.Args}}}"""));
        try { await tx.CommitAsync(); }
        catch (PostgresException x) when (x.SqlState is PostgresErrorCodes.ForeignKeyViolation) { throw new Refused("changedSince"); }
        live.Bump();
    }

    // ---- buildings -----------------------------------------------------------------------------------------------
    private static async Task<string> GetHall(Act a, long id) => await a.C.One<string>("SELECT name FROM hall WHERE id = $1", id) ?? throw new Refused("notFound", null, 404);

    private static async Task HallAdd(Act a)
    {
        var name = a.Text("name", 60) ?? throw new Refused("nameNeeded");
        // the first free place on the site; when there is none, in the middle
        await a.C.Exec("""
            INSERT INTO hall (name, x, y, w, h)
            SELECT $1, coalesce(f.x, 34), coalesce(f.y, 34), 32, 32 FROM (SELECT 1) one LEFT JOIN
              (SELECT gx AS x, gy AS y FROM generate_series(4, 64, 3) gx, generate_series(6, 64, 2) gy
               WHERE NOT EXISTS (SELECT 1 FROM hall b WHERE gx < b.x + b.w + 2 AND b.x < gx + 34 AND gy < b.y + b.h + 2 AND b.y < gy + 34) ORDER BY gy, gx LIMIT 1) f ON true
            """, name);
        a.Args["hall"] = name;
    }

    private static async Task HallSet(Act a)
    {
        var id = a.Long("id"); var name = await GetHall(a, id);
        if (a.Has("x"))
        {
            double w = a.Num("w", 14, 100), h = a.Num("h", 14, 100);
            await a.C.Exec("UPDATE hall SET x = $2, y = $3, w = $4, h = $5 WHERE id = $1", id, a.Num("x", 0, 100 - w), a.Num("y", 0, 100 - h), w, h);
        }
        if (a.Has("name")) { name = a.Text("name", 60) ?? throw new Refused("nameNeeded"); await a.C.Exec("UPDATE hall SET name = $2 WHERE id = $1", id, name); }
        a.Args["hall"] = name;
    }

    private static async Task HallDelete(Act a)
    {
        var id = a.Long("id"); var name = await GetHall(a, id);
        var n = await a.C.One<long>("SELECT count(*) FROM zone WHERE hall_id = $1", id);
        if (n > 0) throw new Refused("hallNotEmpty", new { hall = name, n });
        if (await a.C.One<long>("SELECT count(*) FROM hall") < 2) throw new Refused("lastHall");
        await a.C.Exec("DELETE FROM hall WHERE id = $1", id);
        a.Args["hall"] = name;
    }

    // ---- zones ---------------------------------------------------------------------------------------------------
    private sealed record Zone(long Id, string Kind, string Name);
    private static async Task<Zone> GetZone(Act a, long id) =>
        (await a.C.Rows("SELECT id, kind, name FROM zone WHERE id = $1", r => new Zone(r.GetInt64(0), r.GetString(1), r.GetString(2)), id)).FirstOrDefault() ?? throw new Refused("notFound", null, 404);

    private static async Task ZoneAdd(Act a)
    {
        var kind = a.OneOf("kind", [.. a.Stages.Select(s => s.Key), "store", "out"]);
        var name = a.Text("name", 60) ?? throw new Refused("nameNeeded");
        var hall = a.Long("hallId");
        await GetHall(a, hall);
        await a.C.Exec("INSERT INTO zone (hall_id, kind, name, x, y, w, h) VALUES ($1, $2, $3, 38, 36, 24, 28)", hall, kind, name);
        a.Args["zone"] = name;
    }

    private static async Task ZoneSet(Act a)
    {
        var z = await GetZone(a, a.Long("id"));
        if (a.Has("x"))
        {
            double w = a.Num("w", 8, 100), h = a.Num("h", 10, 100);
            await a.C.Exec("UPDATE zone SET x = $2, y = $3, w = $4, h = $5 WHERE id = $1", z.Id, a.Num("x", 0, 100 - w), a.Num("y", 0, 100 - h), w, h);
        }
        if (a.LongOr("hallId") is { } hall) { await GetHall(a, hall); await a.C.Exec("UPDATE zone SET hall_id = $2 WHERE id = $1", z.Id, hall); }
        if (a.Has("capacity")) await a.C.Exec("UPDATE zone SET capacity = $2 WHERE id = $1", z.Id, a.LongOr("capacity") is { } n and > 0 ? (int)Math.Min(n, 9999) : null);
        if (a.Has("name")) await a.C.Exec("UPDATE zone SET name = $2 WHERE id = $1", z.Id, a.Text("name", 60) ?? throw new Refused("nameNeeded"));
        a.Args["zone"] = a.Text("name", 60) ?? z.Name;
    }

    private static async Task ZoneStop(Act a)
    {
        var z = await GetZone(a, a.Long("id"));
        var stop = a.Text("stop") is null ? null : a.OneOf("stop", Stops);
        var note = stop is null ? "" : a.Text("note") ?? "";
        await a.C.Exec("UPDATE zone SET stop = $2, note = $3 WHERE id = $1", z.Id, stop, note);
        a.Args["zone"] = z.Name; a.Args["stop"] = stop; a.Args["note"] = note;
    }

    private static async Task ZoneDelete(Act a)
    {
        var z = await GetZone(a, a.Long("id"));
        var n = await a.C.One<long>("SELECT count(*) FROM item i JOIN ord o ON o.id = i.ord_id WHERE i.zone_id = $1 AND NOT o.archived", z.Id);
        if (n > 0) throw new Refused("zoneNotEmpty", new { zone = z.Name, n });
        await a.C.Exec("UPDATE item SET zone_id = NULL, state = 'wait', location = '' WHERE zone_id = $1", z.Id);   // of archived orders
        await a.C.Exec("UPDATE person SET zone_id = NULL WHERE zone_id = $1", z.Id);
        await a.C.Exec("DELETE FROM zone WHERE id = $1", z.Id);
        a.Args["zone"] = z.Name;
    }

    // ---- people --------------------------------------------------------------------------------------------------
    private static async Task<string> GetPerson(Act a) => await a.C.One<string>("SELECT name FROM person WHERE id = $1", a.Long("id")) ?? throw new Refused("notFound", null, 404);

    private static async Task PersonAdd(Act a)
    {
        var name = a.Text("name", 60) ?? throw new Refused("nameNeeded");
        await a.C.Exec("INSERT INTO person (name) VALUES ($1)", name);
        a.Args["person"] = name;
    }

    private static async Task PersonRename(Act a)
    {
        a.Args["from"] = await GetPerson(a);
        var name = a.Text("name", 60) ?? throw new Refused("nameNeeded");
        await a.C.Exec("UPDATE person SET name = $2 WHERE id = $1", a.Long("id"), name);
        a.Args["person"] = name;
    }

    private static async Task PersonDelete(Act a)
    {
        a.Args["person"] = await GetPerson(a);
        await a.C.Exec("DELETE FROM person WHERE id = $1", a.Long("id"));
    }

    private static async Task PersonZone(Act a)
    {
        a.Args["person"] = await GetPerson(a);
        var z = a.LongOr("zoneId") is { } id ? await GetZone(a, id) : null;
        await a.C.Exec("UPDATE person SET zone_id = $2 WHERE id = $1", a.Long("id"), z?.Id);
        a.Args["zone"] = z?.Name;
    }

    private static async Task PersonAbsence(Act a)
    {
        a.Args["person"] = await GetPerson(a);
        var kind = a.Text("kind") is null ? null : a.OneOf("kind", "vacation", "absent");
        DateOnly? from = null, to = null;
        if (kind is not null)
        {
            from = a.Date("from") ?? throw new Refused("badDate");
            to = a.Date("to");
            if (to < from) throw new Refused("endBeforeStart");
        }
        await a.C.Exec("UPDATE person SET abs_kind = $2, abs_from = $3, abs_to = $4 WHERE id = $1", a.Long("id"), kind, from, to);
        a.Args["kind"] = kind; a.Args["from"] = from; a.Args["to"] = to;
    }

    // ---- stages --------------------------------------------------------------------------------------------------
    private static Stage GetStage(Act a) { var id = a.Long("id"); return a.Stages.Find(s => s.Id == id) ?? throw new Refused("notFound", null, 404); }
    private static string? Icon(Act a) => a.Text("icon", 20) is not { } i ? null : i.All(char.IsAsciiLetterLower) ? i : throw new Refused("badRequest", new { field = "icon" });
    private static string StageName(Act a, long except = 0)
    {
        var name = a.Text("name", 40) ?? throw new Refused("nameNeeded");
        return a.Stages.Any(s => s.Id != except && string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)) ? throw new Refused("stageExists", new { name }) : name;
    }

    private static async Task StageAdd(Act a)
    {
        var name = StageName(a);
        var last = a.Stages.FindIndex(s => s.Whole);   // before the stages of the whole sklop, or at the end when it is one of them
        var id = await a.C.One<long>("SELECT nextval(pg_get_serial_sequence('stage', 'id'))");
        await a.C.Exec("INSERT INTO stage (id, key, name, icon, sort, whole, ready, rule, must) VALUES ($1, 's' || $1, $2, $3, 0, $4, $5, $6, $7)", id, name, Icon(a) ?? "mach", a.Flag("whole"), a.Flag("ready"), a.Has("rule") ? a.OneOf("rule", Rules) : "never", a.Flag("must"));
        var ship = a.Stages.FindIndex(s => s.Key == "ship");
        var at = a.Flag("whole") || last < 0 ? (ship < 0 ? a.Stages.Count : ship) : last;
        await Sort(a, [.. a.Stages.Take(at).Select(s => s.Id), id, .. a.Stages.Skip(at).Select(s => s.Id)]);
        a.Args["stage"] = name;
    }

    private static async Task Sort(Act a, List<long> ids)
    {
        for (var n = 0; n < ids.Count; n++) await a.C.Exec("UPDATE stage SET sort = $2 WHERE id = $1 AND sort <> $2", ids[n], n + 1);
    }

    private static async Task StageSet(Act a)
    {
        var s = GetStage(a);
        await a.C.Exec("UPDATE stage SET name = $2, icon = $3, whole = $4, ready = $5, rule = $6, must = $7 WHERE id = $1", s.Id, a.Has("name") ? StageName(a, s.Id) : s.Name, Icon(a) ?? s.Icon,
            a.Has("whole") ? a.Flag("whole") : s.Whole, a.Has("ready") ? a.Flag("ready") : s.Ready, a.Has("rule") ? a.OneOf("rule", Rules) : s.Rule, a.Has("must") ? a.Flag("must") : s.Must);
        a.Args["stage"] = a.Text("name", 40) ?? s.Name;
    }

    /// <summary>One place up (by = -1) or down (1).</summary>
    private static async Task StageMove(Act a)
    {
        var s = GetStage(a);
        var ids = a.Stages.Select(x => x.Id).ToList();
        var at = ids.IndexOf(s.Id);
        ids.RemoveAt(at);
        ids.Insert(Math.Clamp(at + (int)a.Num("by", -50, 50), 0, ids.Count), s.Id);
        await Sort(a, ids);
        a.Args["stage"] = s.Name;
    }

    private static async Task StageDelete(Act a)
    {
        var s = GetStage(a);
        if (Fixed.Contains(s.Key)) throw new Refused("stageFixed", new { stage = s.Name });
        var zones = await a.C.Rows("SELECT name FROM zone WHERE kind = $1 ORDER BY id", r => r.GetString(0), s.Key);
        if (zones.Count > 0) throw new Refused("stageInUse", new { stage = s.Name, zones = string.Join(", ", zones) });
        await a.C.Exec("UPDATE item SET route = array_remove(route, $1), done = done - $1 WHERE $1 = ANY(route)", s.Key);
        await a.C.Exec("DELETE FROM stage WHERE id = $1", s.Id);
        await Sort(a, [.. a.Stages.Where(x => x.Id != s.Id).Select(x => x.Id)]);
        a.Args["stage"] = s.Name;
    }

    /// <summary>Gives the usual route, as the stages are now, to every drawing nobody has started yet.</summary>
    private static async Task StageApply(Act a)
    {
        var all = await a.C.Rows("""
            SELECT i.id, o.delivery, count(p.id) FILTER (WHERE p.kind = 'L'), count(p.id) FILTER (WHERE p.kind = 'S'), count(p.id) FILTER (WHERE p.kind = 'X'), d.has_bom, d.single, d.id FROM item i
            JOIN ord o ON o.id = i.ord_id AND NOT o.archived JOIN drawing d ON d.item_id = i.id LEFT JOIN part p ON p.drawing_id = d.id
            WHERE i.zone_id IS NULL AND i.done = '{}' GROUP BY i.id, o.delivery, d.id
            """, r => (Id: r.GetInt64(0), Delivery: r.GetString(1), Made: new Made((int)r.GetInt64(2), (int)r.GetInt64(3), (int)r.GetInt64(4), r.GetBoolean(5), r.GetBoolean(6)), Drawing: r.GetInt64(7)));
        foreach (var i in all) await a.C.Exec("UPDATE item SET route = $2 WHERE id = $1", i.Id, await Advice.FromPast(a.C, a.Stages, i.Drawing, UsualRoute(a.Stages, i.Delivery, i.Made)));
        a.Args["n"] = all.Count;
    }

    // ---- drawings on the floor -----------------------------------------------------------------------------------
    /// <summary>One drawing on its way. The sklop is only its group.</summary>
    private sealed class Item
    {
        public long Id, OrdId; public required string Sklop, State, Delivery, No; public required List<string> Route;
        public required Dictionary<string, DateTime> Done; public long? ZoneId; public string? Kind, ZoneName; public string Location = "";
        public Hold? Hold;
    }
    private sealed record Hold(string Step, string State);

    private const string ItemSql = """
        SELECT i.id, i.ord_id, i.sklop, i.state, o.delivery, i.route, i.done::text, i.zone_id, z.kind, z.name, i.location, i.hold::text, coalesce((SELECT min(no) FROM drawing WHERE item_id = i.id), '')
        FROM item i JOIN ord o ON o.id = i.ord_id LEFT JOIN zone z ON z.id = i.zone_id
        """;
    private static Item MapItem(NpgsqlDataReader r) => new()
    {
        Id = r.GetInt64(0), OrdId = r.GetInt64(1), Sklop = r.GetString(2), State = r.GetString(3), Delivery = r.GetString(4), Route = [.. r.GetFieldValue<string[]>(5)],
        Done = JsonSerializer.Deserialize<Dictionary<string, DateTime>>(r.GetString(6))!, ZoneId = r.Long(7), Kind = r.Str(8), ZoneName = r.Str(9), Location = r.GetString(10),
        Hold = r.Str(11) is { } h ? JsonSerializer.Deserialize<Hold>(h, JsonSerializerOptions.Web) : null, No = r.GetString(12),
    };

    private static Task<List<Item>> Read(Act a, long[] ids) => a.C.Rows($"{ItemSql} WHERE i.id = ANY($1) AND NOT o.archived ORDER BY i.sort, i.id", MapItem, ids);

    /// <summary>The drawings an act is about: "ids", all of one order.</summary>
    private static async Task<List<Item>> GetItems(Act a, params long[] these)
    {
        var ids = these.Length > 0 ? these : a.Ids("ids");
        var l = await Read(a, ids);
        if (l.Count == 0 || l.Count != ids.Length) throw new Refused("notFound", null, 404);
        if (l.Any(i => i.OrdId != l[0].OrdId)) throw new Refused("badRequest", new { field = "ids" });
        a.Items = [.. l.Select(i => i.Id)]; a.OrdId = l[0].OrdId;
        a.Args["order"] = await a.C.One<string>("SELECT number FROM ord WHERE id = $1", l[0].OrdId);
        a.Args["sklop"] = string.Join(", ", l.Select(i => i.Sklop).Distinct());
        a.Args["n"] = l.Count;
        if (l.Count == 1) a.Args["drawing"] = l[0].No;
        return l;
    }
    private static string? Names(IEnumerable<string?> v) => string.Join(", ", v.Where(x => x is not null).Distinct()) is { Length: > 0 } s ? s : null;

    private static Task Save(Act a, Item i, bool moved = false) => a.C.Exec(
        $"UPDATE item SET route = $2, done = $3, zone_id = $4, location = $5, state = $6, hold = $7{(moved ? ", since = now()" : "")} WHERE id = $1",
        i.Id, i.Route.ToArray(), Json.Of(i.Done), i.ZoneId, i.Location, i.State, i.Hold is null ? null : Json.Of(i.Hold));

    private static async Task ItemMove(Act a)
    {
        var z = a.LongOr("zoneId") is { } zid ? await GetZone(a, zid) : null;
        var l = (await GetItems(a)).Where(i => i.ZoneId != z?.Id).ToList();
        if (l.Count == 0) return;
        a.Args["from"] = Names(l.Select(i => i.ZoneName)); a.Args["to"] = z?.Name;
        var was = l.ToDictionary(i => i.Id, i => (i.Kind, Done: i.Done.Keys.ToHashSet()));

        // not needed here at all: off the route, instead of skipped
        if (a.Has("drop"))
        {
            var drop = a.List("drop", e => e.ValueKind == JsonValueKind.String ? Texts.Plain(e) : "").Where(x => x != z?.Kind).ToList();
            foreach (var i in l) { i.Route.RemoveAll(drop.Contains); foreach (var x in drop) i.Done.Remove(x); await Save(a, i); }
            a.Args["dropped"] = Names(drop.Select(x => a.Stages.Find(y => y.Key == x)?.Name));
        }
        if (a.Flag("confirm"))
        {
            var here = l.Where(i => i.Kind is { } k && i.Route.Contains(k)).ToList();
            await PartsOf(a, [.. here.Where(i => i.Kind is "cut" or "saw" && !i.Done.ContainsKey(i.Kind)).Select(i => (i, i.Kind!))]);   // the same as confirming it there
            foreach (var i in here) if (i.Done.TryAdd(i.Kind!, DateTime.UtcNow)) await Save(a, i);
        }
        // assembled here or not: said now, or decided by taking it to the assembly
        var decide = a.Text("delivery") is not null ? a.OneOf("delivery", "asm", "weld") : z?.Kind == "post" && l[0].Delivery == "open" ? "asm" : null;
        if (decide is not null) { await SetDelivery(a, l[0].OrdId, decide); l = await Read(a, [.. l.Select(i => i.Id)]); }

        foreach (var i in l)
        {
            if (i.Kind is not null && !Park(i.Kind)) i.Hold = new Hold(i.Kind, i.State);
            var from = i.Kind;
            i.State = "wait"; i.Location = ""; i.ZoneId = z?.Id;
            if (z is not null && Park(z.Kind)) { i.Location = a.Text("location", 120) ?? ""; a.Args["location"] = i.Location; }
            else if (z is not null)
            {
                Follow(a, i, from, z.Kind);
                foreach (var s in i.Route.Skip(i.Route.IndexOf(z.Kind)))
                    if (!(s == "saw" && z.Kind != "saw" && i.Route.Contains("cut"))) i.Done.Remove(s);   // from here on it is done again; sawing goes on beside the cutting
                if (z.Kind == "cut" && i.Route.Contains("nest")) i.Done.TryAdd("nest", DateTime.UtcNow);   // nothing is cut before it is nested
                if (Park(from) && i.Hold?.Step == z.Kind) i.State = i.Hold.State;             // back from storage: goes on where it stopped
            }
            await Save(a, i, moved: true);
        }

        // for the history: the stage that is finished by going on, and those that had to be done and were not
        string? Of(Func<Item, IEnumerable<string>> f) => Names(l.SelectMany(f).Distinct().OrderBy(s => a.Stages.FindIndex(x => x.Key == s)).Select(s => a.Stages.Find(x => x.Key == s)?.Name));
        if (Of(i => was[i.Id].Kind is { } k && i.Done.ContainsKey(k) && !was[i.Id].Done.Contains(k) ? [k] : []) is { } finished) a.Args["finished"] = finished;
        if (z is null || Park(z.Kind)) return;
        IEnumerable<string> Jumped(Item i)
        {
            int at = was[i.Id].Kind is { } k ? Math.Max(0, i.Route.IndexOf(k)) : 0, to = i.Route.IndexOf(z.Kind);
            return i.Route.Take(to).Skip(at).Where(s => !i.Done.ContainsKey(s) && !(s == "saw" && i.Route.Contains("cut")) && a.Stages.Find(x => x.Key == s)?.Must == true);
        }
        if (Of(Jumped) is { } skipped) a.Args["skipped"] = skipped;
    }

    /// <summary>The route is a suggestion: it follows where the drawing really goes. Taken on from a stage, that stage is finished;
    /// what was jumped over was not needed; a stage nobody planned is added. Stages that must be done stay in the route as skipped
    /// (the web app asks about them), and cutting and sawing go by their parts.</summary>
    private static void Follow(Act a, Item i, string? from, string to)
    {
        int Nr(string s) => a.Stages.FindIndex(x => x.Key == s);
        bool Free(string s) => s is not ("nest" or "cut" or "saw") && a.Stages.Find(x => x.Key == s) is { Must: false };
        var k = Park(from) ? i.Hold?.Step : from;                       // from storage: the stage it was in before
        if (k == to && i.Route.Contains(to)) return;
        var at = k is null ? -1 : i.Route.IndexOf(k);
        var there = i.Route.IndexOf(to);
        var on = there >= 0 ? there > at : k is null || i.Done.ContainsKey(k) || Nr(to) > Nr(k);
        if (!on)
        {
            if (there < 0) { Insert(i.Route, to, a.Stages); if (at >= 0 && i.Route.IndexOf(to) > i.Route.IndexOf(k!)) { i.Route.Remove(to); i.Route.Insert(i.Route.IndexOf(k!), to); } }
            return;
        }
        if (k is not null && at >= 0 && Free(k)) i.Done.TryAdd(k, DateTime.UtcNow);
        if (there < 0)
        {
            if (k is not null && Nr(to) < Nr(k)) there = at + 1;        // done, and now something more
            else { there = i.Route.FindIndex(at + 1, s => Nr(s) > Nr(to)); if (there < 0) there = i.Route.Count; }
            i.Route.Insert(there, to);
        }
        for (var n = there - 1; n > at; n--) if (!i.Done.ContainsKey(i.Route[n]) && Free(i.Route[n])) i.Route.RemoveAt(n);
    }

    // ---- what the AI helper proposes -------------------------------------------------------------------------------
    /// <summary>Taken or not, for some drawings at once.</summary>
    private static async Task AdviceUse(Act a, bool take)
    {
        var ids = a.Ids("ids");
        var l = await a.C.Rows("SELECT v.id, d.item_id, v.add_, v.remove_ FROM advice v JOIN drawing d ON d.id = v.drawing_id WHERE v.source = 'ai' AND v.state = 'new' AND d.id = ANY($1)",
            r => (Id: r.GetInt64(0), Item: r.GetInt64(1), Add: r.GetFieldValue<string[]>(2), Remove: r.GetFieldValue<string[]>(3)), ids);
        if (l.Count == 0) throw new Refused("notFound", null, 404);
        var items = (await GetItems(a, [.. l.Select(x => x.Item).Distinct()])).ToDictionary(i => i.Id);
        foreach (var x in l)
        {
            if (take)
            {
                var i = items[x.Item];
                i.Route.RemoveAll(s => x.Remove.Contains(s) && s != i.Kind && !i.Done.ContainsKey(s));
                foreach (var s in x.Add.Where(s => !i.Route.Contains(s) && a.Stages.Any(y => y.Key == s))) Insert(i.Route, s, a.Stages);
                await Save(a, i);
            }
            await a.C.Exec("UPDATE advice SET state = $2 WHERE id = $1", x.Id, take ? "used" : "no");
        }
    }

    private static async Task ItemStart(Act a)
    {
        var l = (await GetItems(a)).Where(i => i.Kind is not null && !Park(i.Kind) && !i.Done.ContainsKey(i.Kind)).ToList();
        if (l.Count == 0) throw new Refused("cannotStart");
        foreach (var i in l) { i.State = "work"; await Save(a, i); }
        a.Args["zone"] = Names(l.Select(i => i.ZoneName));
    }

    private static async Task ItemConfirm(Act a)
    {
        var l = (await GetItems(a)).Where(i => i.Kind is { } k && i.Route.Contains(k)).ToList();
        if (l.Count == 0) throw new Refused("cannotConfirm");
        await PartsOf(a, [.. l.Where(i => i.Kind is "cut" or "saw").Select(i => (i, i.Kind!))]);
        foreach (var i in l)
        {
            if (i.Kind == "cut" && i.Route.Contains("nest")) i.Done.TryAdd("nest", DateTime.UtcNow);
            i.Done.TryAdd(i.Kind!, DateTime.UtcNow);
            await Save(a, i);
        }
        a.Args["step"] = l[0].Kind; a.Args["stepName"] = Names(l.Select(i => a.Stages.Find(s => s.Key == i.Kind)?.Name));
    }

    /// <summary>The parts of these drawings that belong to cutting or sawing: refused while some are open, unless "all" confirms them.</summary>
    private static async Task PartsOf(Act a, List<(Item I, string Stage)> l)
    {
        var open = new List<long>();
        foreach (var (i, stage) in l)
            open.AddRange(await a.C.Rows("""
                SELECT p.id FROM part p JOIN drawing d ON d.id = p.drawing_id
                WHERE d.item_id = $1 AND NOT p.done AND p.kind IN ('L', 'S', 'X') AND (NOT $2 @> ARRAY['cut', 'saw'] OR ($3 = 'saw') = (p.kind = 'S'))
                """, r => r.GetInt64(0), i.Id, i.Route.ToArray(), stage));
        if (open.Count == 0) return;
        if (!a.Flag("all")) throw new Refused("partsOpen", new { n = open.Count });
        await a.C.Exec("UPDATE part SET done = true, done_by = $2, done_at = now() WHERE id = ANY($1)", open.ToArray(), a.Who.Name);
        a.Args["parts"] = open.Count;
    }

    /// <summary>The pipes and bars of these drawings are sawn, wherever the drawings are: the saw works beside the laser.</summary>
    private static async Task ItemSawn(Act a)
    {
        var l = (await GetItems(a)).Where(i => i.Route.Contains("saw") && !i.Done.ContainsKey("saw")).ToList();
        if (l.Count == 0) throw new Refused("cannotConfirm");
        await PartsOf(a, [.. l.Select(i => (i, "saw"))]);
        foreach (var i in l) { i.Done.TryAdd("saw", DateTime.UtcNow); await Save(a, i); }
        a.Args["step"] = "saw"; a.Args["stepName"] = a.Stages.Find(s => s.Key == "saw")?.Name;
    }

    private static async Task ItemPlace(Act a)
    {
        var l = await GetItems(a);
        if (l.Any(i => !Park(i.Kind))) throw new Refused("notStored");
        foreach (var i in l) { i.Location = a.Text("location", 120) ?? ""; await Save(a, i); }
        a.Args["zone"] = Names(l.Select(i => i.ZoneName)); a.Args["location"] = l[0].Location;
    }

    /// <summary>Which stages these drawings need. A drawing keeps its own order of the ones it had.</summary>
    private static async Task ItemRoute(Act a)
    {
        var l = await GetItems(a);
        var r = a.List("route", e => e.ValueKind == JsonValueKind.String ? Texts.Plain(e) : "").Distinct().ToList();
        if (r.Count == 0 || r.Any(s => a.Stages.All(x => x.Key != s))) throw new Refused("badRequest", new { field = "route" });
        if (l.Any(i => i.Kind is { } k && !Park(k) && !r.Contains(k))) throw new Refused("routeNeedsCurrent");
        foreach (var i in l)
        {
            if (l.Count == 1) i.Route = r;
            else { i.Route.RemoveAll(s => !r.Contains(s)); foreach (var s in r.Where(s => !i.Route.Contains(s))) Insert(i.Route, s, a.Stages); }
            foreach (var s in i.Done.Keys.Where(s => !r.Contains(s)).ToList()) i.Done.Remove(s);
            await Save(a, i);
        }
        a.Args["route"] = r;
    }

    // ---- orders --------------------------------------------------------------------------------------------------
    private static async Task OrderSet(Act a)
    {
        var id = a.Long("id");
        a.Args["order"] = await a.C.One<string>("SELECT number FROM ord WHERE id = $1 AND NOT archived", id) ?? throw new Refused("notFound", null, 404);
        a.OrdId = id;
        if (a.Has("priority")) { var p = (int)a.Num("priority", 0, 5); await a.C.Exec("UPDATE ord SET priority = $2 WHERE id = $1", id, p); a.Args["priority"] = p; }
        if (a.Has("hwReminder")) { var h = a.Flag("hwReminder"); await a.C.Exec("UPDATE ord SET hw_reminder = $2 WHERE id = $1", id, h); a.Args["hwReminder"] = h; }
        if (a.Has("due")) { var d = a.Date("due"); await a.C.Exec("UPDATE ord SET due = $2 WHERE id = $1", id, d); a.Args["due"] = d; }
        if (a.Has("delivery")) await SetDelivery(a, id, a.OneOf("delivery", "open", "asm", "weld"));
    }

    /// <summary>Assembled here or shipped as welded parts: one choice for the whole order, and every drawing that is not past the
    /// assembly yet follows it.</summary>
    private static async Task SetDelivery(Act a, long ordId, string v)
    {
        await a.C.Exec("UPDATE ord SET delivery = $2 WHERE id = $1", ordId, v);
        a.Args["delivery"] = v;
        var post = a.Stages.FindIndex(s => s.Key == "post");
        var later = a.Stages.Skip(post + 1).Select(s => s.Key).ToHashSet();
        foreach (var i in await a.C.Rows($"{ItemSql} WHERE i.ord_id = $1", MapItem, ordId))
        {
            if (i.Kind is { } k && later.Contains(k) || i.Done.Keys.Any(later.Contains)) continue;
            if (v == "weld")
            {
                if (i.Kind == "post" || !i.Route.Remove("post")) continue;
                i.Done.Remove("post");
            }
            else
            {
                if (i.Route.Contains("post") || v == "open" && a.Stages[post].Rule != "all") continue;
                Insert(i.Route, "post", a.Stages);
            }
            await Save(a, i);
        }
    }

    private static async Task OrderArchive(Act a)
    {
        a.OrdId = a.Long("id");
        a.Args["order"] = await a.C.One<string>("SELECT number FROM ord WHERE id = $1 AND NOT archived", a.OrdId) ?? throw new Refused("notFound", null, 404);
        await a.C.Exec("UPDATE ord SET archived = true WHERE id = $1", a.OrdId);
    }

    // ---- drawings and parts --------------------------------------------------------------------------------------
    private static async Task<Item> OfDrawing(Act a, long drawingId)
    {
        var d = (await a.C.Rows("SELECT item_id, no FROM drawing WHERE id = $1", r => (Item: r.GetInt64(0), No: r.GetString(1)), drawingId)).FirstOrDefault();
        if (d.No is null) throw new Refused("notFound", null, 404);
        var i = (await GetItems(a, d.Item))[0];
        a.Args["drawing"] = d.No;
        return i;
    }

    private static async Task PartsDone(Act a)
    {
        var ids = a.Ids("ids");
        var on = a.Flag("done");
        var ds = await a.C.Rows("SELECT DISTINCT drawing_id FROM part WHERE id = ANY($1)", r => r.GetInt64(0), ids);
        if (ds.Count != 1) throw new Refused("notFound", null, 404);
        var i = await OfDrawing(a, ds[0]);
        await a.C.Exec("UPDATE part SET done = $2, done_by = CASE WHEN $2 THEN $3 END, done_at = CASE WHEN $2 THEN now() END WHERE id = ANY($1) AND done <> $2", ids, on, a.Who.Name);
        var pos = await a.C.Rows("SELECT pos FROM part WHERE id = ANY($1) ORDER BY sort, id", r => r.GetString(0), ids);
        a.Args["pos"] = string.Join(", ", pos.Take(8)) + (pos.Count > 8 ? " …" : ""); a.Args["done"] = on;
        await AfterParts(a, i);
    }

    private static async Task PartKind(Act a)
    {
        var id = a.Long("id");
        var kind = a.OneOf("kind", "L", "S", "H", "X", "N");
        var p = (await a.C.Rows("SELECT drawing_id, pos FROM part WHERE id = $1", r => (D: r.GetInt64(0), Pos: r.GetString(1)), id)).FirstOrDefault();
        var i = await OfDrawing(a, p.D);
        await a.C.Exec("UPDATE part SET kind = $2 WHERE id = $1", id, kind);
        a.Args["pos"] = p.Pos; a.Args["kind"] = kind;
        // sheet metal needs cutting, pipes and bars the saw
        foreach (var s in a.Stages.Where(s => s.Key is "nest" or "cut" && kind == "L" || s.Key == "saw" && kind == "S"))
            if (s.Rule is "sheet" or "sawn" && !i.Route.Contains(s.Key)) { Insert(i.Route, s.Key, a.Stages); await Save(a, i); }
        await AfterParts(a, i);
    }

    private static async Task DrawingConfirm(Act a)
    {
        var id = a.Long("id");
        var i = await OfDrawing(a, id);
        await a.C.Exec("UPDATE drawing SET confirmed = $2 WHERE id = $1", id, a.Flag("on"));
        a.Args["on"] = a.Flag("on");
        await AfterParts(a, i);
    }

    /// <summary>Cutting and sawing are open again when a part of theirs is, wherever the drawing is now; only in a stage that needs it complete it
    /// keeps them done, and is shown there as not complete.</summary>
    public static async Task Reopen(NpgsqlConnection c, long[] items)
    {
        foreach (var stage in new[] { "cut", "saw" })
            await c.Exec("""
                UPDATE item i SET done = i.done - $2 FROM item j JOIN drawing d ON d.item_id = j.id LEFT JOIN zone z ON z.id = j.zone_id LEFT JOIN stage s ON s.key = z.kind
                WHERE j.id = i.id AND i.id = ANY($1) AND i.done ? $2 AND NOT coalesce(s.ready, false) AND NOT d.confirmed AND parts_open(d.id, i.route, $2)
                """, items, stage);
    }

    /// <summary>Cutting and sawing are done when their parts are; they open again when a part is taken back, until the drawing is
    /// somewhere that needs it complete.</summary>
    private static async Task AfterParts(Act a, Item i)
    {
        var changed = false;
        foreach (var s in new[] { "cut", "saw" })
        {
            if (!i.Route.Contains(s)) continue;
            var ok = await a.C.One<bool>("SELECT bool_and(d.confirmed OR (d.has_bom AND NOT parts_open(d.id, $2, $3))) FROM drawing d WHERE d.item_id = $1", i.Id, i.Route.ToArray(), s);
            if (ok) { changed |= i.Done.TryAdd(s, DateTime.UtcNow); if (s == "cut" && i.Route.Contains("nest")) changed |= i.Done.TryAdd("nest", DateTime.UtcNow); }
            else if (a.Stages.Find(x => x.Key == i.Kind) is not { Ready: true }) changed |= i.Done.Remove(s);
        }
        if (changed) await Save(a, i);
    }

    // ---- the first floor -----------------------------------------------------------------------------------------
    public static async Task FirstZonesAsync(NpgsqlDataSource ds)
    {
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await Lock(c);
        if (await c.Setting("floor.made") is not null) return;
        (string, string, double, double, double, double)[] zones =
        [
            ("nest", "Gnezdenje", 1.5, 3, 14, 27), ("cut", "Laser", 17, 3, 20, 27), ("cut", "Plazma", 38.5, 3, 16, 27), ("saw", "Žaga", 56, 3, 13, 27), ("bend", "Krivljenje", 70.5, 3, 13, 27), ("mach", "Strojna obdelava", 85, 3, 13.5, 27),
            ("pre", "Predmontaža", 1.5, 38, 24, 29), ("weld", "Varjenje 1", 27, 38, 25, 29), ("weld", "Varjenje 2", 53.5, 38, 21, 29), ("post", "Končna montaža", 76, 38, 22.5, 59),
            ("ship", "Odprema", 1.5, 71, 17, 26), ("store", "Skladišče", 19.5, 71, 18, 26), ("out", "Zunaj", 38.5, 71, 16.5, 26), ("exit", "Izhodna kontrola", 56, 71, 18.5, 26),
        ];
        foreach (var (kind, name, x, y, w, h) in zones) await c.Exec("INSERT INTO zone (hall_id, kind, name, x, y, w, h) SELECT min(id), $1, $2, $3, $4, $5, $6 FROM hall", kind, name, x, y, w, h);
        await c.SetSetting("floor.made", "1");
        await tx.CommitAsync();
    }
}
