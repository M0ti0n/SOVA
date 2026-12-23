using System.Globalization;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>Everything the dispatcher does. Each act is one transaction and one event; the changed rows are kept by the
/// database (see track() in 001-start.sql), so the event can be undone. One act at a time, so two people cannot mix.</summary>
public sealed class Floor(NpgsqlDataSource ds, Live live)
{
    /// <summary>The steps in their usual order.</summary>
    public static readonly string[] Steps = ["nest", "cut", "mach", "bend", "pre", "weld", "paint", "post", "exit", "ship"];
    private static bool Park(string? kind) => kind is "store" or "out";
    private static readonly string[] Stops = ["fault", "material", "people", "service", "other"];

    public sealed record Who(int Id, string Name);

    private sealed class Act(NpgsqlConnection c, JsonElement p, Who who)
    {
        public NpgsqlConnection C => c;
        public Who Who => who;
        public long? OrdId, ItemId;
        public readonly Dictionary<string, object?> Args = [];

        private bool Get(string n, out JsonElement v) => p.TryGetProperty(n, out v) && v.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined);
        public bool Has(string n) => p.TryGetProperty(n, out _);
        public long? LongOr(string n) => Get(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var r) ? r : null;
        public long Long(string n) => LongOr(n) ?? throw new Refused("badRequest", new { field = n });
        public bool Flag(string n) => Get(n, out var v) && v.ValueKind == JsonValueKind.True;
        public string? Text(string n, int max = 200)
        {
            if (!Get(n, out var v) || v.ValueKind != JsonValueKind.String) return null;
            var s = v.GetString()!.Trim();
            return s.Length == 0 ? null : s.Length <= max ? s : throw new Refused("tooLong", new { max });
        }
        public double Num(string n, double min, double max) => Get(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d)
            ? Math.Clamp(Math.Round(d, 2), min, max) : throw new Refused("badRequest", new { field = n });
        public DateOnly? Date(string n) => Text(n) is not { } s ? null
            : DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : throw new Refused("badDate");
        public string OneOf(string n, params string[] ok) => Text(n) is { } s && ok.Contains(s) ? s : throw new Refused("badRequest", new { field = n });
        public List<T> List<T>(string n, Func<JsonElement, T> f) => Get(n, out var v) && v.ValueKind == JsonValueKind.Array ? [.. v.EnumerateArray().Select(f)] : throw new Refused("badRequest", new { field = n });
    }

    public Task Do(Who who, JsonElement p)
    {
        var act = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("act", out var a) && a.ValueKind == JsonValueKind.String ? a.GetString()! : "";
        Func<Act, Task> f = act switch
        {
            "hall.add" => HallAdd, "hall.set" => HallSet, "hall.delete" => HallDelete,
            "zone.add" => ZoneAdd, "zone.set" => ZoneSet, "zone.stop" => ZoneStop, "zone.delete" => ZoneDelete,
            "person.add" => PersonAdd, "person.rename" => PersonRename, "person.delete" => PersonDelete, "person.zone" => PersonZone, "person.absence" => PersonAbsence,
            "item.move" => ItemMove, "item.start" => ItemStart, "item.confirm" => ItemConfirm, "item.place" => ItemPlace, "item.route" => ItemRoute,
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
        var x = new Act(c, p, who);
        await f(x);
        if (!await c.One<bool>("SELECT EXISTS (SELECT 1 FROM change WHERE event_id = $1)", e)) return;   // nothing changed: no event either
        await c.Exec("UPDATE event SET ord_id = $2, item_id = $3, args = $4 WHERE id = $1", e, x.OrdId, x.ItemId, Json.Of(x.Args));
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
        var e = (await c.Rows("SELECT id, act, args::text, ord_id, item_id FROM event WHERE user_id = $1 AND undoable AND NOT undone ORDER BY id DESC LIMIT 1",
            r => (Id: r.GetInt64(0), Act: r.GetString(1), Args: r.GetString(2), Ord: r.Long(3), Item: r.Long(4)), who.Id)).FirstOrDefault();
        if (e.Id == 0) throw new Refused("nothingToUndo");
        if (!await c.One<bool>("SELECT undo_event($1)", e.Id)) throw new Refused("changedSince");
        await c.Exec("INSERT INTO event (user_id, user_name, act, ord_id, item_id, args, undoable) VALUES ($1, $2, 'undo', $3, $4, $5, false)",
            who.Id, who.Name, e.Ord, e.Item, new Json($$"""{"act":{{JsonSerializer.Serialize(e.Act)}},"args":{{e.Args}}}"""));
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
        var kind = a.OneOf("kind", [.. Steps, "store", "out"]);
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
        await a.C.Exec("UPDATE item SET zone_id = NULL WHERE zone_id = $1", z.Id);   // of archived orders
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

    // ---- cards ---------------------------------------------------------------------------------------------------
    private sealed class Item
    {
        public long Id, OrdId; public required string Sklop, State, Delivery; public required List<string> Route;
        public required Dictionary<string, DateTime> Done; public long? ZoneId; public string? Kind, ZoneName; public string Location = "";
        public Hold? Hold;
        /// <summary>Preassembly, welding or assembly is on its way: the order's choice matters for it.</summary>
        public bool Built => Route.Contains("pre") || Route.Contains("weld") || Route.Contains("post");
        public bool Gone => Done.ContainsKey("exit") || Kind is "exit" or "ship";
    }
    private sealed record Hold(string Step, string State);

    private const string ItemSql = """
        SELECT i.id, i.ord_id, i.sklop, i.state, o.delivery, i.route, i.done::text, i.zone_id, z.kind, z.name, i.location, i.hold::text
        FROM item i JOIN ord o ON o.id = i.ord_id LEFT JOIN zone z ON z.id = i.zone_id
        """;
    private static Item MapItem(NpgsqlDataReader r) => new()
    {
        Id = r.GetInt64(0), OrdId = r.GetInt64(1), Sklop = r.GetString(2), State = r.GetString(3), Delivery = r.GetString(4), Route = [.. r.GetFieldValue<string[]>(5)],
        Done = JsonSerializer.Deserialize<Dictionary<string, DateTime>>(r.GetString(6))!, ZoneId = r.Long(7), Kind = r.Str(8), ZoneName = r.Str(9), Location = r.GetString(10),
        Hold = r.Str(11) is { } h ? JsonSerializer.Deserialize<Hold>(h, JsonSerializerOptions.Web) : null,
    };

    private static async Task<Item> GetItem(Act a, long id)
    {
        var i = (await a.C.Rows($"{ItemSql} WHERE i.id = $1 AND NOT o.archived", MapItem, id)).FirstOrDefault() ?? throw new Refused("notFound", null, 404);
        a.ItemId = i.Id; a.OrdId = i.OrdId;
        a.Args["sklop"] = i.Sklop;
        a.Args["order"] = await a.C.One<string>("SELECT number FROM ord WHERE id = $1", i.OrdId);
        return i;
    }

    private static Task Save(Act a, Item i, bool moved = false) => a.C.Exec(
        $"UPDATE item SET route = $2, done = $3, zone_id = $4, location = $5, state = $6, hold = $7{(moved ? ", since = now()" : "")} WHERE id = $1",
        i.Id, i.Route.ToArray(), Json.Of(i.Done), i.ZoneId, i.Location, i.State, i.Hold is null ? null : Json.Of(i.Hold));

    private static async Task ItemMove(Act a)
    {
        var i = await GetItem(a, a.Long("id"));
        var z = a.LongOr("zoneId") is { } zid ? await GetZone(a, zid) : null;
        if (i.ZoneId == z?.Id) return;
        a.Args["from"] = i.ZoneName; a.Args["to"] = z?.Name;

        if (a.Flag("confirm") && i.Kind is { } k && i.Route.Contains(k) && i.Done.TryAdd(k, DateTime.UtcNow)) { a.Args["confirmed"] = k; await Save(a, i); }
        if (a.Text("delivery") is not null) { await SetDelivery(a, i.OrdId, a.OneOf("delivery", "asm", "weld")); i = await GetItem(a, i.Id); }
        if (z?.Kind == "post" && i.Delivery == "open") { await SetDelivery(a, i.OrdId, "asm"); i = await GetItem(a, i.Id); }

        if (a.Flag("split"))
        {
            var all = await a.C.Rows($"SELECT d.id, {State.Complete} FROM drawing d WHERE d.item_id = $1", r => (Id: r.GetInt64(0), Ok: r.GetBoolean(1)), i.Id);
            var ok = all.Where(d => d.Ok).Select(d => d.Id).ToArray();
            if (ok.Length > 0 && ok.Length < all.Count)
            {
                var id = await a.C.One<long>("""
                    INSERT INTO item (ord_id, sklop, route, done, zone_id, location, state, since, hold, sort)
                    SELECT ord_id, sklop, route, done, zone_id, location, state, since, hold, sort FROM item WHERE id = $1 RETURNING id
                    """, i.Id);
                await a.C.Exec("UPDATE drawing SET item_id = $2 WHERE id = ANY($1)", ok, id);
                i = await GetItem(a, id);
                foreach (var s in new[] { "nest", "cut" }) if (i.Route.Contains(s)) i.Done.TryAdd(s, DateTime.UtcNow);
                a.Args["split"] = ok.Length;
            }
        }

        if (i.Kind is not null && !Park(i.Kind)) i.Hold = new Hold(i.Kind, i.State);
        var from = i.Kind;
        i.State = "wait"; i.Location = ""; i.ZoneId = z?.Id;
        if (z is not null && Park(z.Kind)) { i.Location = a.Text("location", 120) ?? ""; a.Args["location"] = i.Location; }
        else if (z is not null)
        {
            if (!i.Route.Contains(z.Kind))
            {
                var at = from is not null && i.Route.Contains(from) ? i.Route.IndexOf(from) : i.Route.FindLastIndex(s => i.Done.ContainsKey(s));
                i.Route.Insert(at + 1, z.Kind);
            }
            foreach (var s in i.Route.Skip(i.Route.IndexOf(z.Kind))) i.Done.Remove(s);   // from here on it is done again
            if (z.Kind == "cut" && i.Route.Contains("nest")) i.Done.TryAdd("nest", DateTime.UtcNow);   // nothing is cut before it is nested
            if (Park(from) && i.Hold?.Step == z.Kind) i.State = i.Hold.State;             // back from storage: goes on where it stopped
        }
        await Save(a, i, moved: true);

        // the other part of the same sklop is there already: together again
        if (z is not null)
        {
            var twin = (await a.C.Rows($"{ItemSql} WHERE i.ord_id = $1 AND i.sklop = $2 AND i.zone_id = $3 AND i.id <> $4 ORDER BY i.id LIMIT 1", MapItem, i.OrdId, i.Sklop, z.Id, i.Id)).FirstOrDefault();
            if (twin is not null)
            {
                await a.C.Exec("UPDATE drawing SET item_id = $2 WHERE item_id = $1", i.Id, twin.Id);
                await a.C.Exec("DELETE FROM item WHERE id = $1", i.Id);
                foreach (var s in twin.Done.Keys.Where(s => !i.Done.ContainsKey(s)).ToList()) twin.Done.Remove(s);
                if (twin.Location.Length == 0) twin.Location = i.Location;
                await Save(a, twin);
                a.ItemId = twin.Id; a.Args["joined"] = true;
            }
        }
    }

    private static async Task ItemStart(Act a)
    {
        var i = await GetItem(a, a.Long("id"));
        if (i.Kind is null || Park(i.Kind) || i.Done.ContainsKey(i.Kind)) throw new Refused("cannotStart");
        i.State = "work";
        await Save(a, i);
        a.Args["zone"] = i.ZoneName;
    }

    private static async Task ItemConfirm(Act a)
    {
        var i = await GetItem(a, a.Long("id"));
        if (i.Kind is null || !i.Route.Contains(i.Kind)) throw new Refused("cannotConfirm");
        if (i.Kind == "cut")
        {
            var open = await a.C.Rows("SELECT p.id FROM part p JOIN drawing d ON d.id = p.drawing_id WHERE d.item_id = $1 AND p.kind IN ('L', 'S', 'X') AND NOT p.done", r => r.GetInt64(0), i.Id);
            if (open.Count > 0 && !a.Flag("all")) throw new Refused("partsOpen", new { n = open.Count });
            if (open.Count > 0) { await a.C.Exec("UPDATE part SET done = true, done_by = $2, done_at = now() WHERE id = ANY($1)", open.ToArray(), a.Who.Name); a.Args["parts"] = open.Count; }
            if (i.Route.Contains("nest")) i.Done.TryAdd("nest", DateTime.UtcNow);
        }
        i.Done.TryAdd(i.Kind, DateTime.UtcNow);
        await Save(a, i);
        a.Args["step"] = i.Kind;
    }

    private static async Task ItemPlace(Act a)
    {
        var i = await GetItem(a, a.Long("id"));
        if (!Park(i.Kind)) throw new Refused("notStored");
        i.Location = a.Text("location", 120) ?? "";
        await Save(a, i);
        a.Args["zone"] = i.ZoneName; a.Args["location"] = i.Location;
    }

    private static async Task ItemRoute(Act a)
    {
        var i = await GetItem(a, a.Long("id"));
        var r = a.List("route", e => e.ValueKind == JsonValueKind.String ? e.GetString()! : "").Distinct().ToList();
        if (r.Count == 0 || r.Any(s => !Steps.Contains(s))) throw new Refused("badRequest", new { field = "route" });
        if (i.Kind is { } k && !Park(k) && !r.Contains(k)) throw new Refused("routeNeedsCurrent");
        i.Route = r;
        foreach (var s in i.Done.Keys.Where(s => !r.Contains(s)).ToList()) i.Done.Remove(s);
        await Save(a, i);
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

    /// <summary>Assembled here or shipped as welded parts: one choice for the whole order, and every card still on its way follows it.</summary>
    private static async Task SetDelivery(Act a, long ordId, string v)
    {
        await a.C.Exec("UPDATE ord SET delivery = $2 WHERE id = $1", ordId, v);
        a.Args["delivery"] = v;
        foreach (var i in await a.C.Rows($"{ItemSql} WHERE i.ord_id = $1", MapItem, ordId))
        {
            if (!i.Built || i.Gone) continue;
            if (v == "weld")
            {
                if (i.Kind == "post" || !i.Route.Remove("post")) continue;
                i.Done.Remove("post");
            }
            else
            {
                if (i.Route.Contains("post")) continue;
                var at = i.Route.IndexOf("exit");
                i.Route.Insert(at < 0 ? i.Route.Count : at, "post");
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
        var i = await GetItem(a, d.Item);
        a.Args["drawing"] = d.No;
        return i;
    }

    private static async Task PartsDone(Act a)
    {
        var ids = a.List("ids", e => e.TryGetInt64(out var v) ? v : 0).ToArray();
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

    /// <summary>Cutting is done when every part is; it opens again when a part is taken back before the card moved on.</summary>
    private static async Task AfterParts(Act a, Item i)
    {
        if (!i.Route.Contains("cut")) return;
        var ok = await a.C.One<bool>($"SELECT bool_and({State.Complete}) FROM drawing d WHERE d.item_id = $1", i.Id);
        var changed = false;
        if (ok) { foreach (var s in new[] { "nest", "cut" }) if (i.Route.Contains(s)) changed |= i.Done.TryAdd(s, DateTime.UtcNow); }
        else if (i.Kind is null or "nest" or "cut") changed = i.Done.Remove("cut");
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
            ("nest", "Gnezdenje", 1.5, 3, 16.5, 27), ("cut", "Laser", 19.5, 3, 25, 27), ("cut", "Plazma", 46, 3, 20.5, 27), ("mach", "Strojna obdelava", 68, 3, 30.5, 27),
            ("pre", "Predmontaža", 1.5, 38, 24, 29), ("weld", "Varjenje 1", 27, 38, 25, 29), ("weld", "Varjenje 2", 53.5, 38, 21, 29), ("post", "Končna montaža", 76, 38, 22.5, 59),
            ("ship", "Odprema", 1.5, 71, 17, 26), ("store", "Skladišče", 19.5, 71, 18, 26), ("out", "Zunaj", 38.5, 71, 16.5, 26), ("exit", "Izhodna kontrola", 56, 71, 18.5, 26),
        ];
        foreach (var (kind, name, x, y, w, h) in zones) await c.Exec("INSERT INTO zone (hall_id, kind, name, x, y, w, h) SELECT min(id), $1, $2, $3, $4, $5, $6 FROM hall", kind, name, x, y, w, h);
        await c.SetSetting("floor.made", "1");
        await tx.CommitAsync();
    }
}
