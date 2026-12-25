using System.Globalization;
using System.Text.RegularExpressions;
using Npgsql;

namespace Sova.Api;

/// <summary>Which part is this? For a part without a readable number: by what can still be read of it, by its shape, thickness, material, size and by where it was
/// found. It only compares with the BOMs on the floor, and says which question would narrow it down the most.</summary>
public static partial class Find
{
    /// <summary>number: "?" for a character that cannot be read. sizes: what was measured, in mm, in any order.</summary>
    public sealed record Ask(string? Number = null, string? Shape = null, decimal? Thickness = null, string? Material = null, decimal[]? Sizes = null, string? Zone = null, string? Order = null, string[]? Skip = null, int Limit = 30);
    public sealed record Hit(long DrawingId, long PartId, string No, string DrawingName, string Pos, string Name, string Size, decimal Qty, bool Done, string Shape, decimal? Thickness, string Material, string Order, string OrderName, string Sklop, string Zone)
    { internal decimal[] Dims = []; internal double Miss; public int Off { get; set; } }
    public sealed record Option(string Value, int N);
    public sealed record Question(string Key, List<Option> Options);
    public sealed record Answer(int Total, int Drawings, List<Hit> Parts, Question? Next);

    [GeneratedRegex(@"\d+(?:[.,]\d+)?")] private static partial Regex Numbers();
    private static decimal[] Nums(string s) => [.. Numbers().Matches(s).Select(m => decimal.TryParse(m.Value.Replace(',', '.'), CultureInfo.InvariantCulture, out var n) && n < 1_000_000 ? n : 0).Where(n => n > 0)];

    /// <summary>"PL 0,5, ST37" without the steel, which also has numbers in it.</summary>
    private static string Bare(string name) => name.Split(", ")[0];

    /// <summary>What it looks like, from how KOS names the material ("PL 8 MN", "CEV K 50x50x3", "_90x30").</summary>
    public static string ShapeOf(char kind, string name)
    {
        var n = name.Trim().ToUpperInvariant();
        bool Is(string p) => Regex.IsMatch(n, "^(?:" + p + ")");
        if (kind == 'L' || Is(@"PL\b")) return Is(@"(?:PL\s*)?(?:REB|SOLZ)") ? "tread" : Is(@"(?:PL\s*)?(?:PER|OK|EKSP|MRE|RESET|REŠET)") ? "mesh" : "plate";
        return Is(@"CEV\s*K") ? "squareTube" : Is(@"CEV\s*P") ? "rectTube" : Is(@"CEV|D\s*\d+[.,]?\d*\s*/") ? "pipe" : Is(@"_|FL\b|FLAH|PLOŠ") ? "flat" : Is(@"L\b|L<|L\d|HOP L") ? "angle"
            : Is(@"U\b|U\d|UNP|UPN|UPS|UPE|HOP") ? "channel" : Is(@"HE|IPE|INP|IPN|I\b|I\d|HLS|ILS") ? "beam" : Is(@"T\b|T\d") ? "tee" : Is(@"6\s*ROB") ? "hex" : Is(@"K\s*\d") ? "squareBar" : Is(@"D\s*\d|⌀|FI\b|JBR") ? "round" : "other";
    }
    public static string MaterialOf(string name)
    {
        var n = name.ToUpperInvariant();
        bool Has(string p) => Regex.IsMatch(n, p);
        return Has(@"\bIN\b|INOX|\b1[.,]4\d{3}|\bAISI") ? "inox" : Has(@"MN\d|\bMN\b|MANGAN") ? "manganese" : Has(@"\bH\b|HARDOX|OBRAB") ? "wear" : Has(@"\bAL\b|\bALU|ALMG") ? "alu" : Has(@"\bZN\b|CINK|\bDX\d") ? "zinc" : Has("BRON") ? "bronze" : "plain";
    }
    private static decimal? ThicknessOf(string shape, string name) => Nums(Bare(name)) is { Length: > 0 } n ? shape switch { "plate" or "tread" => n[0], "flat" => n.Length > 1 ? n.Take(2).Min() : null, "angle" or "squareTube" or "rectTube" or "pipe" when n.Length > 1 => n[^1], _ => null } : null;

    private static async Task<List<Hit>> All(NpgsqlConnection c) => [.. (await c.Rows("""
        SELECT d.id, p.id, d.no, d.name, p.pos, p.name, p.size, p.qty, p.done, p.kind, o.number, o.name, i.sklop, coalesce(z.name, '')
        FROM part p JOIN drawing d ON d.id = p.drawing_id JOIN item i ON i.id = d.item_id JOIN ord o ON o.id = i.ord_id LEFT JOIN zone z ON z.id = i.zone_id
        WHERE p.kind IN ('L', 'S', 'X') AND NOT i.done ? 'ship' AND NOT o.archived ORDER BY o.number, d.no, p.sort, p.id
        """, r =>
        {
            string name = r.GetString(5), size = r.GetString(6), shape = ShapeOf(r.GetChar(9), name);
            return new Hit(r.GetInt64(0), r.GetInt64(1), r.GetString(2), r.GetString(3), r.GetString(4), name, size, r.GetDecimal(7), r.GetBoolean(8), shape, ThicknessOf(shape, name), MaterialOf(name), r.GetString(10), r.GetString(11), r.GetString(12), r.GetString(13))
            { Dims = [.. Nums(size), .. shape is "plate" or "tread" or "mesh" ? [] : Nums(Bare(name))] };
        }))];

    /// <summary>The same as in match.ts: characters easily taken for each other are the same.</summary>
    private static string Clean(string s, bool wild) => new([.. s.ToUpperInvariant().Select(ch => ch switch { 'O' or 'Q' or 'D' => '0', 'I' or 'L' or '|' or '!' => '1', 'Z' => '2', 'S' => '5', 'B' => '8', 'G' => '6', _ => ch }).Where(ch => char.IsAsciiLetterOrDigit(ch) || (wild && ch == '?'))]);
    /// <summary>In how many characters the nearest place in the number differs.</summary>
    private static int OffOf(string part, string no)
    {
        var d = new int[no.Length + 1];
        for (var i = 1; i <= part.Length; i++)
        {
            var e = new int[no.Length + 1]; e[0] = i;
            for (var j = 1; j <= no.Length; j++) e[j] = Math.Min(d[j - 1] + (part[i - 1] == '?' || part[i - 1] == no[j - 1] ? 0 : 1), Math.Min(d[j], e[j - 1]) + 1);
            d = e;
        }
        return d.Min();
    }
    /// <summary>How badly the measured sizes fit, or null. Each belongs to another dimension; a hand measure may be 4 % or 8 mm off.</summary>
    private static double? MissOf(decimal[] sizes, decimal[] dims)
    {
        if (sizes.Length == 0) return 0;
        double? best = null;
        for (var k = 0; k < dims.Length; k++)
        {
            double diff = (double)Math.Abs(dims[k] - sizes[0]), room = Math.Max(8, (double)dims[k] * 0.04);
            if (diff <= room && MissOf(sizes[1..], [.. dims[..k], .. dims[(k + 1)..]]) is { } rest && (best is null || diff / room + rest < best)) best = diff / room + rest;
        }
        return best;
    }

    public static async Task<Answer> Run(NpgsqlConnection c, Ask a)
    {
        var l = await All(c);
        var no = Clean(a.Number ?? "", true);
        if (no.Trim('?').Length > 0)
        {
            int known = no.Count(ch => ch != '?'), allow = known >= 7 ? 2 : known >= 5 ? 1 : 0;
            foreach (var h in l) h.Off = OffOf(no, Clean(h.No, false));
            var min = l.Count > 0 ? l.Min(h => h.Off) : 0;
            l = [.. l.Where(h => h.Off <= allow && (min > 0 || h.Off == 0))];
        }
        static bool Same(string? want, string have) => string.IsNullOrWhiteSpace(want) || string.Equals(want.Trim(), have, StringComparison.OrdinalIgnoreCase);
        l = [.. l.Where(h => Same(a.Shape, h.Shape) && Same(a.Material, h.Material) && Same(a.Zone, h.Zone) && Same(a.Order, h.Order) && (a.Thickness is not { } t || (h.Thickness is { } x && Math.Abs(x - t) <= Math.Max(0.3m, t * 0.06m))))];
        decimal[] sizes = [.. (a.Sizes ?? []).Where(s => s is > 0 and < 1_000_000).Take(3)];
        if (sizes.Length > 0) l = [.. l.Where(h => { var m = MissOf(sizes, h.Dims); h.Miss = m ?? 0; return m is not null; })];
        l = [.. l.OrderBy(h => h.Off).ThenBy(h => h.Miss).ThenBy(h => h.Order, StringComparer.Ordinal).ThenBy(h => h.No, StringComparer.Ordinal).ThenBy(h => h.PartId)];
        return new Answer(l.Count, l.Select(h => h.DrawingId).Distinct().Count(), [.. l.Take(Math.Clamp(a.Limit, 1, 100))], Next(l, a));
    }

    /// <summary>The question whose answer leaves the fewest parts on average; what is easy to see comes before what has to be measured or remembered.</summary>
    private static Question? Next(List<Hit> l, Ask a)
    {
        if (l.Count < 3) return null;
        var skip = a.Skip ?? [];
        (string Key, bool Known, double Easy, Func<Hit, string> Of)[] q =
        [
            ("shape", a.Shape is not null, 1.6, h => h.Shape),
            ("thickness", a.Thickness is not null, 1.3, h => h.Thickness?.ToString("0.##", CultureInfo.InvariantCulture) ?? ""),
            ("material", a.Material is not null, 1.0, h => h.Material),
            ("zone", a.Zone is not null, 0.7, h => h.Zone),
            ("order", a.Order is not null, 0.5, h => h.Order),
        ];
        Question? best = null; double top = 0.25;
        foreach (var (key, known, easy, of) in q)
        {
            if (known || skip.Contains(key)) continue;
            // first what it is; a thickness says little when it can still be anything
            if (key == "thickness" && a.Shape is null && !skip.Contains("shape") && l.Select(h => h.Shape).Distinct().Count() > 1) continue;
            var g = l.GroupBy(of).Where(x => x.Key.Length > 0).ToList();
            if (g.Count < 2) continue;
            var worth = easy * -g.Sum(x => (double)x.Count() / l.Count * Math.Log2((double)x.Count() / l.Count));
            if (worth <= top) continue;
            top = worth;
            best = new(key, [.. (key == "thickness" ? g.OrderBy(x => decimal.Parse(x.Key, CultureInfo.InvariantCulture)) : g.OrderByDescending(x => x.Count()).ThenBy(x => x.Key, StringComparer.Ordinal)).Select(x => new Option(x.Key, x.Count())).Take(18)]);
        }
        return best;
    }

    public static void MapFind(WebApplication app) => app.MapPost("/api/find", async (Ask a, NpgsqlDataSource ds) => { await using var c = await ds.OpenConnectionAsync(); return Results.Ok(await Run(c, a)); });
}
