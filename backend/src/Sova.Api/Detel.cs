using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>
/// DETEL, the app at the machines: the parts operators reported as unusable, until they are cut again. SOVA asks twice a minute and shows them among
/// the warnings. It only reads; when DETEL is away for a while, the last known ones stay.
/// </summary>
public sealed class Detel(IHttpClientFactory http, NpgsqlDataSource ds, Live live, Away away, ILogger<Detel> log) : BackgroundService
{
    public sealed record Bad(long Id, string? Order, string[] Orders, string Drawing, string Pos, int N, string Why, string Machine, string Sheet, string Mat, string By, DateTime At);
    private readonly SemaphoreSlim _kick = new(0, 1), _one = new(1);
    /// <summary>Why the last reading failed; null when it went well.</summary>
    public string? Problem { get => away.Detel; private set => away.Detel = value; }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Sync(stop); Problem = null; }
            catch (Refused r) { if (Problem != r.Code) log.LogWarning("The unusable parts cannot be read from DETEL: {Code}", r.Code); Problem = r.Code; }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogWarning(e, "The unusable parts could not be kept"); }   // whatever it is: asked again, and SOVA goes on
            try { await _kick.WaitAsync(TimeSpan.FromSeconds(30), stop); } catch (OperationCanceledException) { }
        }
    }

    private async Task Sync(CancellationToken ct)
    {
        await _one.WaitAsync(ct);
        try
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            if (await c.Setting("detel.url") is not { } url) return;
            await Keep(c, await Read(url, await c.Setting("detel.key") ?? "", ct));
        }
        finally { _one.Release(); }
    }

    private async Task Keep(NpgsqlConnection c, List<Bad> l)
    {
        await using var tx = await c.BeginTransactionAsync();
        var n = await c.Exec("DELETE FROM bad_part WHERE NOT id = ANY($1)", l.Select(b => b.Id).ToArray());
        foreach (var b in l)
            n += await c.Exec("""
                INSERT INTO bad_part (id, order_no, orders, drawing, pos, n, why, machine, sheet, mat, by_name, at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                ON CONFLICT (id) DO UPDATE SET order_no = $2, orders = $3, drawing = $4, pos = $5, n = $6, why = $7, machine = $8, sheet = $9, mat = $10, by_name = $11, at = $12
                WHERE (bad_part.order_no, bad_part.orders, bad_part.drawing, bad_part.pos, bad_part.n, bad_part.why, bad_part.machine, bad_part.sheet, bad_part.mat, bad_part.by_name, bad_part.at) IS DISTINCT FROM ($2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                """, b.Id, b.Order is { } o ? o : DBNull.Value, b.Orders, b.Drawing, b.Pos, b.N, b.Why, b.Machine, b.Sheet, b.Mat, b.By, b.At);
        await tx.CommitAsync();
        if (n > 0) live.Bump();
    }

    /// <summary>The parts still to be cut again.</summary>
    private async Task<List<Bad>> Read(string url, string key, CancellationToken ct)
    {
        if (!key.All(ch => ch is > ' ' and < (char)127)) throw new Refused("detelKey");
        using var req = new HttpRequestMessage(HttpMethod.Get, url + "/api/v1/bad-parts?days=0");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key.Length > 0 ? key : "-");
        try
        {
            using var res = await http.CreateClient("detel").SendAsync(req, ct);
            if (res.StatusCode == HttpStatusCode.Unauthorized) throw new Refused("detelKey");
            if (!res.IsSuccessStatusCode) throw new Refused(res.StatusCode == HttpStatusCode.NotFound ? "detelNot" : "detelAway", new { url });
            using var j = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
            return j.RootElement.GetProperty("parts").EnumerateArray().Where(p => S(p, "status") == "open").Select(p => new Bad(
                p.GetProperty("id").GetInt64(), S(p, "order") is { Length: > 0 } o ? o : null,
                p.TryGetProperty("one_of_orders", out var l) && l.ValueKind == JsonValueKind.Array ? [.. l.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(Texts.Plain)] : [],
                S(p, "drawing"), S(p, "position"), p.GetProperty("pieces").GetInt32(), S(p, "reason"), S(p, "machine"), S(p, "sheet"),
                string.Join(' ', new[] { S(p, "material"), p.TryGetProperty("thickness_mm", out var t) && t.ValueKind == JsonValueKind.Number ? $"{t.GetDouble().ToString("0.##", CultureInfo.InvariantCulture).Replace('.', ',')} mm" : "" }.Where(x => x.Length > 0)),
                S(p, "reported_by"), p.GetProperty("reported_at").GetDateTime().ToUniversalTime())).DistinctBy(b => b.Id).ToList();
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { log.LogWarning(e, "The certificate of DETEL at {Url} is not accepted", url); throw new Refused("detelCertificate", new { url }); }
        catch (HttpRequestException) { throw new Refused("detelAway", new { url }); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("detelAway", new { url }); }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or FormatException) { throw new Refused("detelNot"); }
        static string S(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? Texts.Plain(v).Trim() : "";
    }

    public record DetelSettings(string? Url, string? Key);

    public static void MapDetel(WebApplication app)
    {
        var g = app.MapGroup("/api/settings/detel").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (NpgsqlDataSource ds, Detel me) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok(new { url = await c.Setting("detel.url") ?? "", hasKey = await c.Setting("detel.key") is not null, problem = me.Problem, parts = await c.One<long>("SELECT count(*) FROM bad_part") });
        });
        // saved only when DETEL answers with it
        g.MapPut("", async (DetelSettings s, NpgsqlDataSource ds, Detel me, CancellationToken ct) =>
        {
            await me._one.WaitAsync(ct);
            try
            {
                await using var c = await ds.OpenConnectionAsync(ct);
                List<Bad> l = [];
                if (string.IsNullOrWhiteSpace(s.Url)) { await c.SetSetting("detel.url", null); await c.SetSetting("detel.key", null); }
                else
                {
                    var url = Kos.CleanUrl(s.Url);
                    var had = await c.Setting("detel.url");
                    // the saved key goes only to the address it was saved for
                    var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : had == url ? await c.Setting("detel.key") ?? "" : "";
                    l = await me.Read(url, key, ct);
                    await c.SetSetting("detel.url", url); await c.SetSetting("detel.key", key);
                }
                await me.Keep(c, l);
                me.Problem = null;
                return Results.Ok(new { parts = l.Count });
            }
            finally { me._one.Release(); }
        });
    }
}
