using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>What the web app shows, built as JSON by PostgreSQL. Parts are read only when a drawing is opened.</summary>
public static class State
{
    /// <summary>A drawing is complete when all its cut and sawn parts are done, or when the dispatcher says so.
    /// A drawing without a bill of materials is never complete by itself.</summary>
    public const string Complete = "(d.confirmed OR (d.has_bom AND NOT EXISTS (SELECT 1 FROM part p WHERE p.drawing_id = d.id AND p.kind IN ('L', 'S', 'X') AND NOT p.done)))";

    /// <summary>A link into KOS, on the address KOS has in the settings now: KOS always writes http:// in its links, and the
    /// address can change after an order was read.</summary>
    private static string Link(string column) => $"coalesce(regexp_replace({column}, '^https?://[^/]+', (SELECT value FROM setting WHERE key = 'kos.url')), '')";

    /// <summary>A number the way people compare it: without spaces, dashes and capitals.</summary>
    private static string Same(string column) => $"upper(regexp_replace({column}, '[^[:alnum:]]', '', 'g'))";

    private static readonly string Sql = $$"""
        SELECT jsonb_build_object(
          'stages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'name', name, 'icon', icon, 'whole', whole, 'ready', ready, 'must', must, 'rule', rule) ORDER BY sort, id), '[]') FROM stage),
          'halls', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'x', x, 'y', y, 'w', w, 'h', h) ORDER BY id), '[]') FROM hall),
          'zones', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'hallId', hall_id, 'kind', kind, 'name', name, 'x', x, 'y', y, 'w', w, 'h', h, 'stop', stop, 'note', note, 'capacity', capacity) ORDER BY id), '[]') FROM zone),
          'people', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'zoneId', zone_id, 'absKind', abs_kind, 'absFrom', abs_from, 'absTo', abs_to) ORDER BY name, id), '[]') FROM person),
          'orders', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', name, 'customer', customer, 'color', color, 'priority', priority,
                       'delivery', delivery, 'hwReminder', hw_reminder, 'due', due, 'url', {{Link("url")}}, 'syncedAt', synced_at,
                       'kosChange', (SELECT jsonb_build_object('added', k.added, 'removed', k.removed, 'changed', k.changed) FROM kos_change k WHERE k.ord_id = ord.id)) ORDER BY priority DESC, id), '[]') FROM ord WHERE NOT archived),
          'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ordId', i.ord_id, 'sklop', i.sklop, 'route', i.route, 'done', i.done, 'zoneId', i.zone_id,
                       'location', i.location, 'state', i.state, 'since', i.since, 'drawings', coalesce(x.list, '[]')) ORDER BY i.sort, i.id), '[]')
                     FROM item i JOIN ord o ON o.id = i.ord_id AND NOT o.archived
                     LEFT JOIN (SELECT d.item_id, jsonb_agg(jsonb_build_object('id', d.id, 'no', d.no, 'name', d.name, 'qty', d.qty, 'parent', d.parent, 'bom', d.has_bom, 'confirmed', d.confirmed,
                                    'n', coalesce(q.n, 0), 'd', coalesce(q.d, 0), 'l', coalesce(q.l, 0), 's', coalesce(q.s, 0), 'sd', coalesce(q.sd, 0), 'hw', coalesce(q.hw, 0), 'hwd', coalesce(q.hwd, 0), 'ok', {{Complete}}, 'gz', g.gz,
                                    'past', (SELECT jsonb_build_object('no', a.no, 'order', a.number, 'alike', a.alike) FROM advice a WHERE a.drawing_id = d.id AND a.source = 'past'),
                                    'ai', (SELECT jsonb_build_object('add', a.add_, 'remove', a.remove_, 'reason', a.reason) FROM advice a WHERE a.drawing_id = d.id AND a.source = 'ai' AND a.state = 'new')) ORDER BY d.sort, d.id) AS list
                                FROM drawing d
                                LEFT JOIN (SELECT drawing_id, count(*) FILTER (WHERE kind IN ('L', 'S', 'X')) n, count(*) FILTER (WHERE kind IN ('L', 'S', 'X') AND done) d,
                                             count(*) FILTER (WHERE kind = 'L') l, count(*) FILTER (WHERE kind = 'S') s, count(*) FILTER (WHERE kind = 'S' AND done) sd, count(*) FILTER (WHERE kind = 'H') hw, count(*) FILTER (WHERE kind = 'H' AND done) hwd
                                           FROM part GROUP BY drawing_id) q ON q.drawing_id = d.id
                                LEFT JOIN (SELECT p.drawing_id, jsonb_build_object('n', count(*), 'nested', count(*) FILTER (WHERE w.is_nested), 'sent', count(*) FILTER (WHERE w.sent > 0 OR w.cut > 0), 'cut', count(*) FILTER (WHERE w.is_cut),
                                             'none', count(*) FILTER (WHERE w.status = 'missing'),
                                             'miss', coalesce(jsonb_agg(p.pos ORDER BY p.sort, p.id) FILTER (WHERE w.status = 'missing' AND p.kind = 'L' AND NOT p.done), '[]'),
                                             'few', coalesce(jsonb_agg(jsonb_build_object('pos', p.pos, 'have', w.have, 'need', w.need) ORDER BY p.sort, p.id) FILTER (WHERE w.status NOT IN ('missing', 'unclear') AND w.have > 0 AND w.have < w.need AND NOT p.done), '[]')) AS gz
                                           FROM part p JOIN nested w ON w.part_id = p.id WHERE p.kind IN ('L', 'X') GROUP BY p.drawing_id) g ON g.drawing_id = d.id
                                GROUP BY d.item_id) x ON x.item_id = i.id),
          'undo', (SELECT jsonb_build_object('act', act, 'args', args) FROM event WHERE user_id = $1 AND undoable AND NOT undone ORDER BY id DESC LIMIT 1),
          'bad', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'order', b.order_no, 'orders', b.orders, 'drawing', b.drawing, 'pos', b.pos, 'n', b.n, 'why', b.why, 'machine', b.machine, 'sheet', b.sheet,
                      'mat', b.mat, 'by', b.by_name, 'at', b.at, 'item', (SELECT min(d.item_id) FROM drawing d JOIN item i ON i.id = d.item_id JOIN ord o ON o.id = i.ord_id AND NOT o.archived
                        WHERE order_key(o.number) = order_key(b.order_no) AND {{Same("d.no")}} = {{Same("b.drawing")}})) ORDER BY b.at DESC, b.id DESC), '[]') FROM bad_part b),
          'kos', EXISTS (SELECT 1 FROM setting WHERE key = 'kos.url'), 'sokol', EXISTS (SELECT 1 FROM setting WHERE key = 'sokol.url'),
          'away', $2::jsonb, 'today', current_date)::text
        """;

    public static Task<string?> ReadAsync(NpgsqlConnection c, int user, Away away) => c.One<string>(Sql, user, JsonSerializer.Serialize(away.All));

    public static void MapState(this WebApplication app)
    {
        app.MapGet("/api/state", async (HttpContext x, NpgsqlDataSource ds, Away away) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Text(await ReadAsync(c, Auth.Id(x.User), away), "application/json");
        });

        app.MapGet("/api/live", (HttpContext x, Live live, IHostApplicationLifetime life) => live.Stream(x, life.ApplicationStopping));

        app.MapGet("/api/drawings/{id:long}", async (long id, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            var s = await c.One<string>($$"""
                SELECT jsonb_build_object('id', d.id, 'itemId', d.item_id, 'no', d.no, 'name', d.name, 'qty', d.qty, 'parent', d.parent, 'bom', d.has_bom, 'confirmed', d.confirmed, 'url', {{Link("d.url")}},
                  'parts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'pos', pos, 'kind', kind, 'name', name, 'size', size, 'qty', qty, 'done', done, 'by', done_by, 'at', done_at,
                              'gz', (SELECT jsonb_build_object('status', w.status, 'need', w.need, 'have', w.have, 'nested', w.nested, 'sent', w.sent, 'cut', w.cut, 'shared', w.shared, 'sheets', w.sheets) FROM nested w WHERE w.part_id = part.id AND part.kind IN ('L', 'X'))) ORDER BY sort, id), '[]')
                            FROM part WHERE drawing_id = d.id))::text
                FROM drawing d WHERE d.id = $1
                """, id);
            return s is null ? throw new Refused("notFound", null, 404) : Results.Text(s, "application/json");
        });

        // the history: of an order, of a card, or all of it
        app.MapGet("/api/events", async (long? ord, string? items, long? before, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Text(await c.One<string>("""
                SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', at, 'by', user_name, 'act', act, 'args', args, 'undone', undone) ORDER BY id DESC), '[]')::text
                FROM (SELECT * FROM event WHERE ($1::bigint IS NULL OR ord_id = $1) AND ($2::bigint[] IS NULL OR items && $2) AND ($3::bigint IS NULL OR id < $3) ORDER BY id DESC LIMIT 60) e
                """, NullLong(ord), string.IsNullOrEmpty(items) ? DBNull.Value : items.Split(',').Select(x => long.TryParse(x, out var n) ? n : 0).ToArray(), NullLong(before)), "application/json");
        });
    }

    private static object NullLong(long? v) => v is { } n ? n : DBNull.Value;
}
