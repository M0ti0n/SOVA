using System.Reflection;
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
        foreach (var v in p)
            cmd.Parameters.Add(v is Json j
                ? new NpgsqlParameter { Value = j.Text, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Jsonb }
                : new NpgsqlParameter { Value = v ?? DBNull.Value });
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

/// <summary>A value for a jsonb parameter.</summary>
public readonly record struct Json(string Text)
{
    public static Json Of(object? v) => new(System.Text.Json.JsonSerializer.Serialize(v, System.Text.Json.JsonSerializerOptions.Web));
}
