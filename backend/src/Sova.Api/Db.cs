using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Sova.Api;

/// <summary>Something the user did that cannot be done; the code is translated in the web app.</summary>
public sealed class Refused(string code, object? args = null, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public object? Args { get; } = args;
    public int Status { get; } = status;
}

public static class Db
{
    /// <summary>Runs the numbered SQL files this database does not have yet, each in its own transaction.</summary>
    public static async Task MigrateAsync(NpgsqlDataSource ds, ILogger log)
    {
        await using var c = await ds.OpenConnectionAsync();
        await c.Exec("SELECT pg_advisory_lock(7301)");
        try
        {
            await c.Exec("CREATE TABLE IF NOT EXISTS migration (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
            var asm = Assembly.GetExecutingAssembly();
            foreach (var name in asm.GetManifestResourceNames().Where(n => n.EndsWith(".sql", StringComparison.Ordinal)).Order(StringComparer.Ordinal))
            {
                if (await c.One<bool>("SELECT EXISTS (SELECT 1 FROM migration WHERE name = $1)", name)) continue;
                using var r = new StreamReader(asm.GetManifestResourceStream(name)!);
                await using var tx = await c.BeginTransactionAsync();
                await using (var cmd = new NpgsqlCommand(await r.ReadToEndAsync(), c, tx)) await cmd.ExecuteNonQueryAsync();
                await c.Exec("INSERT INTO migration (name) VALUES ($1)", name);
                await tx.CommitAsync();
                log.LogInformation("Database: {Name} done", name);
            }
        }
        finally { await c.Exec("SELECT pg_advisory_unlock(7301)"); }
    }

    private static NpgsqlCommand Cmd(NpgsqlConnection c, string sql, object?[] p)
    {
        var cmd = new NpgsqlCommand(sql, c);
        // PostgreSQL has no zero character in a text; nobody can type one, so it is left out
        foreach (var v in p)
            cmd.Parameters.Add(v switch
            {
                Json j => new NpgsqlParameter { Value = Texts.NoZero(j), NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Jsonb },
                string s => new NpgsqlParameter { Value = Texts.NoZero(s) },
                string[] l => new NpgsqlParameter { Value = Array.ConvertAll(l, Texts.NoZero) },
                _ => new NpgsqlParameter { Value = v ?? DBNull.Value },
            });
        return cmd;
    }

    public static async Task<int> Exec(this NpgsqlConnection c, string sql, params object?[] p)
    {
        await using var cmd = Cmd(c, sql, p);
        return await cmd.ExecuteNonQueryAsync();
    }

    /// <summary>The first value, or default when there is no row or it is null.</summary>
    public static async Task<T?> One<T>(this NpgsqlConnection c, string sql, params object?[] p)
    {
        await using var cmd = Cmd(c, sql, p);
        var v = await cmd.ExecuteScalarAsync();
        return v is null or DBNull ? default : (T)v;
    }

    public static async Task<List<T>> Rows<T>(this NpgsqlConnection c, string sql, Func<NpgsqlDataReader, T> map, params object?[] p)
    {
        await using var cmd = Cmd(c, sql, p);
        await using var r = await cmd.ExecuteReaderAsync();
        var list = new List<T>();
        while (await r.ReadAsync()) list.Add(map(r));
        return list;
    }

    public static string? Str(this NpgsqlDataReader r, int i) => r.IsDBNull(i) ? null : r.GetString(i);
    public static long? Long(this NpgsqlDataReader r, int i) => r.IsDBNull(i) ? null : r.GetInt64(i);

    public static async Task<string?> Setting(this NpgsqlConnection c, string key) => await c.One<string>("SELECT value FROM setting WHERE key = $1", key);

    public static Task SetSetting(this NpgsqlConnection c, string key, string? value) => string.IsNullOrEmpty(value)
        ? c.Exec("DELETE FROM setting WHERE key = $1", key)
        : c.Exec("INSERT INTO setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2", key, value);
}

/// <summary>Texts from outside: typed, or read from KOS.</summary>
public static partial class Texts
{
    [GeneratedRegex(@"(?<!\\)((?:\\\\)*)\\u0000")] private static partial Regex ZeroInJson();
    [GeneratedRegex(@"\\u[dD][89abAB][0-9a-fA-F]{2}(?!\\u[dD][c-fC-F])|(?<!\\u[dD][89abAB][0-9a-fA-F]{2})\\u[dD][c-fC-F][0-9a-fA-F]{2}")] private static partial Regex HalfPair();

    internal static string NoZero(string s) => s.Contains('\0') ? s.Replace("\0", "", StringComparison.Ordinal) : s;
    internal static string NoZero(Json j) => j.Text.Contains("\\u0000", StringComparison.Ordinal) ? ZeroInJson().Replace(j.Text, "$1") : j.Text;

    /// <summary>In one line, without control characters.</summary>
    public static string Plain(string s) => s.Any(char.IsControl) ? new([.. s.Where(ch => ch != '\0').Select(ch => char.IsControl(ch) ? ' ' : ch)]) : s;

    public static string Plain(JsonElement v) => Plain(Of(v));

    /// <summary>A JSON text as it is; half of a character pair, which is no text at all, becomes the sign for an unknown character.</summary>
    public static string Of(JsonElement v)
    {
        try { return v.GetString()!; }
        catch (InvalidOperationException) { return JsonSerializer.Deserialize<string>(HalfPair().Replace(v.GetRawText(), "\\ufffd"))!; }
    }
}

/// <summary>A value for a jsonb parameter.</summary>
public readonly record struct Json(string Text)
{
    public static Json Of(object? v) => new(System.Text.Json.JsonSerializer.Serialize(v, System.Text.Json.JsonSerializerOptions.Web));
}
