namespace Sova.Api;

/// <summary>Which of the other apps cannot be read right now, and why ("kosUnreachable", "detelKey", …). The floor goes on without them; the warnings say it,
/// so that nobody waits for a change that cannot come.</summary>
public sealed class Away(Live live)
{
    private volatile string? _kos, _gnezdo, _detel;
    public string? Kos { get => _kos; set { if (_kos == value) return; _kos = value; live.Bump(); } }
    public string? Gnezdo { get => _gnezdo; set { if (_gnezdo == value) return; _gnezdo = value; live.Bump(); } }
    public string? Detel { get => _detel; set { if (_detel == value) return; _detel = value; live.Bump(); } }
    /// <summary>For the state: only those that are away.</summary>
    public Dictionary<string, string> All => new[] { ("kos", _kos), ("gnezdo", _gnezdo), ("detel", _detel) }.Where(x => x.Item2 is not null).ToDictionary(x => x.Item1, x => x.Item2!);
}
