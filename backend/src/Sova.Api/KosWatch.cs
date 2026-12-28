using System.Globalization;
using System.Text.Json;
using Npgsql;

namespace Sova.Api;

/// <summary>Looks whether an order on the floor was changed in KOS, for the note at the order. It changes nothing itself: somebody refreshes the order when it suits.
/// The orders are read every two minutes, their BOMs, which are many, every half an hour. "Sova:KosCheck" is the time between two looks in seconds; 0: never.</summary>
public sealed class KosWatch(Kos kos, NpgsqlDataSource ds, Live live, IConfiguration config, ILogger<KosWatch> log) : BackgroundService
{
    private const int BomsEvery = 15;   // looks

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var every = double.TryParse(config["Sova:KosCheck"], CultureInfo.InvariantCulture, out var n) ? n : 120;
        if (every <= 0) return;
        var boms = new Dictionary<long, JsonElement>();
        string? problem = null;
        var away = 0;
        for (var look = 1; ; look++)
        {
            // when KOS is away: a little less often, at most every five minutes, so that the warning does not outlive the trouble
            try { await Task.Delay(TimeSpan.FromSeconds(Math.Min(every * Math.Pow(2, Math.Min(away, 5)), Math.Max(every, 300))), stop); } catch (OperationCanceledException) { return; }
            if (look % BomsEvery == 0) boms.Clear();
            string? now = null;
            try { now = await Look(boms, stop); }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogWarning(e, "The orders could not be compared with KOS"); }   // whatever it is: tried again, and SOVA goes on
            away = now is null ? 0 : away + 1;
            if (now is not null && now != problem) log.LogWarning("The orders cannot be compared with KOS: {Code}", now);
            problem = now;
        }
    }

    /// <summary>One look at every order. The reason, when KOS cannot be reached.</summary>
    private async Task<string?> Look(Dictionary<long, JsonElement> boms, CancellationToken ct)
    {
        List<(long Id, long Kos)> orders;
        await using (var c = await ds.OpenConnectionAsync(ct))
        {
            if (await c.Setting("kos.url") is null) return null;
            orders = await c.Rows("SELECT id, kos_id FROM ord WHERE NOT archived AND kos_id IS NOT NULL ORDER BY id", r => (r.GetInt64(0), r.GetInt64(1)));
        }
        try { await kos.Look(ct); } catch (Refused r) { return r.Code; }
        foreach (var o in orders)
            try { if (await kos.Check(o.Id, o.Kos, boms, ct)) live.Bump(); }
            catch (Refused r) when (r.Code is "kosUnreachable" or "kosCertificate" or "kosKey" or "kosOff" or "kosNotKos" or "kosNotSet") { return r.Code; }
            catch (Refused r) { log.LogDebug("Order {Id} cannot be compared with KOS: {Code}", o.Id, r.Code); }   // this one only: gone from KOS, for example
        return null;
    }
}
