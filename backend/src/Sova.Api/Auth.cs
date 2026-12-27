using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;

namespace Sova.Api;

/// <summary>
/// Sign-in: only people an admin added can use SOVA. Three rights: admin (users and connections, and all of the
/// rest), sova (runs the floor) and viewer (looks). A new database starts with <see cref="DefaultAdmin"/>, an admin
/// without a password. A sign-in lasts 30 days in that browser and ends when the user's name, password or rights
/// change, or the user is removed (the stamp).
/// </summary>
public static class Auth
{
    public const string DefaultAdmin = "Admin";
    private const string Stamp = "sova:stamp";
    private const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;
    private static readonly string[] Roles = ["admin", "sova", "viewer"];

    private sealed record U(int Id, string Name, string Role, string? Hash, string Stamp, DateTime? Last, DateTime Created);
    private const string Cols = "id, name, role, password_hash, stamp, last_sign_in_at, created_at";
    private static U Map(NpgsqlDataReader r) => new(r.GetInt32(0), r.GetString(1), r.GetString(2), r.Str(3), r.GetString(4), r.IsDBNull(5) ? null : r.GetDateTime(5), r.GetDateTime(6));
    private static object View(U u) => new { u.Id, u.Name, u.Role, hasPassword = u.Hash is not null, lastSignInAt = u.Last, createdAt = u.Created };

    public static async Task EnsureAdminAsync(NpgsqlDataSource ds)
    {
        await using var c = await ds.OpenConnectionAsync();
        await c.Exec("INSERT INTO app_user (name, role, stamp) SELECT $1, 'admin', $2 WHERE NOT EXISTS (SELECT 1 FROM app_user)", DefaultAdmin, Passwords.NewStamp());
    }

    public static void AddSovaAuth(this WebApplicationBuilder b, string dataDir)
    {
        var keys = Directory.CreateDirectory(Path.Combine(dataDir, "keys"));
        b.Services.AddDataProtection().SetApplicationName("SOVA").PersistKeysToFileSystem(keys);   // a restart signs nobody out
        b.Services.AddAuthentication(Scheme).AddCookie(o =>
        {
            o.Cookie.Name = "sova.auth";
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;   // plain http on the LAN
            o.ExpireTimeSpan = TimeSpan.FromDays(30);
            o.SlidingExpiration = true;
            o.Events.OnRedirectToLogin = x => { x.Response.StatusCode = 401; return Task.CompletedTask; };
            o.Events.OnRedirectToAccessDenied = x => { x.Response.StatusCode = 403; return Task.CompletedTask; };
            o.Events.OnValidatePrincipal = async x =>
            {
                await using var c = await x.HttpContext.RequestServices.GetRequiredService<NpgsqlDataSource>().OpenConnectionAsync();
                if (!await c.One<bool>("SELECT EXISTS (SELECT 1 FROM app_user WHERE id = $1 AND stamp = $2)", Id(x.Principal), x.Principal?.FindFirstValue(Stamp) ?? ""))
                {
                    x.RejectPrincipal();
                    await x.HttpContext.SignOutAsync(Scheme);
                }
            };
        });
    }

    // ---- access keys of AI agents (Mcp.cs) ---------------------------------------------------------------------------
    public sealed record KeyUser(int Id, string Name, string Role, string Key);
    public static string KeyHash(string key) => Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(key)));

    /// <summary>The user a header "Bearer sova_…" belongs to, with the rights that user has now.</summary>
    public static async Task<KeyUser?> ByKey(NpgsqlConnection c, string header)
    {
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) || header[7..].Trim() is not { Length: < 100 } key || !key.StartsWith("sova_", StringComparison.Ordinal)) return null;
        return (await c.Rows("UPDATE ai_key k SET last_used_at = now() FROM app_user u WHERE u.id = k.user_id AND k.hash = $1 RETURNING u.id, u.name, u.role, k.name",
            r => new KeyUser(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3)), KeyHash(key))).FirstOrDefault();
    }

    public static int Id(ClaimsPrincipal? p) => int.TryParse(p?.FindFirstValue(ClaimTypes.NameIdentifier), CultureInfo.InvariantCulture, out var id) ? id : 0;
    public static bool IsAdmin(this HttpContext x) => x.User.IsInRole("admin");
    public static bool CanRun(this HttpContext x) => x.User.IsInRole("admin") || x.User.IsInRole("sova");

    private static Task SignIn(HttpContext x, U u) => x.SignInAsync(Scheme, new ClaimsPrincipal(new ClaimsIdentity(
    [
        new(ClaimTypes.NameIdentifier, u.Id.ToString(CultureInfo.InvariantCulture)), new(ClaimTypes.Name, u.Name),
        new(ClaimTypes.Role, u.Role), new(Stamp, u.Stamp),
    ], Scheme)), new AuthenticationProperties { IsPersistent = true });

    private static async Task<U?> Find(NpgsqlConnection c, int id) => (await c.Rows($"SELECT {Cols} FROM app_user WHERE id = $1", Map, id)).FirstOrDefault();
    private static string Clean(string? n) => Texts.Plain(n ?? "").Trim() is { Length: > 0 and <= 60 } t ? t : throw new Refused("nameNeeded");
    private static string Role(string? r) => Roles.Contains(r) ? r! : throw new Refused("badRole");

    public record SignInRequest(string? Name, string? Password);
    public record PasswordChange(string? Current, string? Password);
    public record UserEdit(string? Name, string? Role, string? Password, bool ClearPassword);

    public static void MapAuth(this WebApplication app)
    {
        app.MapGet("/api/auth/state", async (HttpContext x, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            var u = x.User.Identity?.IsAuthenticated == true ? await Find(c, Id(x.User)) : null;
            // until the first sign-in the page says how to; after it nobody is told that this account may have no password
            var fresh = await c.One<bool>("SELECT EXISTS (SELECT 1 FROM app_user WHERE name = $1 AND role = 'admin' AND password_hash IS NULL AND last_sign_in_at IS NULL)", DefaultAdmin);
            return Results.Ok(new { user = u is null ? null : View(u), fresh, version = Program.Version });
        });

        app.MapPost("/api/auth/signin", async (SignInRequest r, HttpContext x, NpgsqlDataSource ds, ILoggerFactory lf) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            var u = (await c.Rows($"SELECT {Cols} FROM app_user WHERE lower(name) = lower($1)", Map, r.Name?.Trim() ?? "")).FirstOrDefault();
            if (u is null || (u.Hash is { } h && !Passwords.Verify(r.Password ?? "", h)))
            {
                lf.CreateLogger("Sova.Auth").LogWarning("Sign-in refused from {Address} for \"{Name}\"", x.Connection.RemoteIpAddress, DiagLog.Cut(r.Name?.Trim(), 60));
                await Task.Delay(700);   // slows down guessing
                throw new Refused("wrongSignIn", null, 401);
            }
            await c.Exec("UPDATE app_user SET last_sign_in_at = now() WHERE id = $1", u.Id);
            await SignIn(x, u);
            DiagLog.Note(x, u.Name);
            return Results.Ok(View(u));
        });

        app.MapPost("/api/auth/signout", async (HttpContext x) => { await x.SignOutAsync(Scheme); return Results.NoContent(); });

        app.MapPost("/api/auth/password", async (PasswordChange r, HttpContext x, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            var u = await Find(c, Id(x.User)) ?? throw new Refused("signInFirst", null, 401);
            if (u.Hash is { } h && !Passwords.Verify(r.Current ?? "", h)) throw new Refused("wrongCurrent");
            await c.Exec("UPDATE app_user SET password_hash = $2, stamp = $3 WHERE id = $1", u.Id, string.IsNullOrEmpty(r.Password) ? null : Passwords.Hash(r.Password), Passwords.NewStamp());
            u = (await Find(c, u.Id))!;
            await SignIn(x, u);   // this browser stays signed in, others do not
            return Results.Ok(View(u));
        });

        var users = app.MapGroup("/api/users").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));

        users.MapGet("", async (NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok((await c.Rows($"SELECT {Cols} FROM app_user ORDER BY lower(name)", Map)).Select(View));
        });

        users.MapPost("", async (UserEdit r, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            var name = Clean(r.Name);
            var id = await Unique(name, () => c.One<int>("INSERT INTO app_user (name, role, password_hash, stamp) VALUES ($1, $2, $3, $4) RETURNING id",
                name, Role(r.Role), string.IsNullOrEmpty(r.Password) ? null : Passwords.Hash(r.Password), Passwords.NewStamp()));
            return Results.Ok(View((await Find(c, id))!));
        });

        users.MapPut("/{id:int}", async (int id, UserEdit r, HttpContext x, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            await using var tx = await c.BeginTransactionAsync();
            await c.Exec("LOCK TABLE app_user IN SHARE ROW EXCLUSIVE MODE");
            var u = await Find(c, id) ?? throw new Refused("notFound", null, 404);
            var name = r.Name is null ? u.Name : Clean(r.Name);
            var role = r.Role is null ? u.Role : Role(r.Role);
            if (u.Role == "admin" && role != "admin") await NotLastAdmin(c, id);
            var hash = r.ClearPassword ? null : string.IsNullOrEmpty(r.Password) ? u.Hash : Passwords.Hash(r.Password);
            if (name == u.Name && role == u.Role && hash == u.Hash) return Results.Ok(View(u));
            await Unique(name, () => c.Exec("UPDATE app_user SET name = $2, role = $3, password_hash = $4, stamp = $5 WHERE id = $1", id, name, role, hash, Passwords.NewStamp()));
            await tx.CommitAsync();
            u = (await Find(c, id))!;
            if (Id(x.User) == id) await SignIn(x, u);
            return Results.Ok(View(u));
        });

        users.MapDelete("/{id:int}", async (int id, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            await using var tx = await c.BeginTransactionAsync();
            await c.Exec("LOCK TABLE app_user IN SHARE ROW EXCLUSIVE MODE");
            var u = await Find(c, id) ?? throw new Refused("notFound", null, 404);
            if (u.Role == "admin") await NotLastAdmin(c, id);
            await c.Exec("DELETE FROM app_user WHERE id = $1", id);
            await tx.CommitAsync();
            return Results.NoContent();
        });
    }

    private static async Task NotLastAdmin(NpgsqlConnection c, int id)
    {
        if (!await c.One<bool>("SELECT EXISTS (SELECT 1 FROM app_user WHERE role = 'admin' AND id <> $1)", id)) throw new Refused("lastAdmin");
    }

    private static async Task<T> Unique<T>(string name, Func<Task<T>> f)
    {
        try { return await f(); }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation) { throw new Refused("userExists", new { name }); }
    }
}

/// <summary>Passwords are kept only as a salted PBKDF2-SHA256 hash.</summary>
public static class Passwords
{
    private const int Iterations = 210_000;

    public static string Hash(string password)
    {
        if (password.Any(char.IsControl)) throw new Refused("badPassword");   // nobody could type it again
        var salt = RandomNumberGenerator.GetBytes(16);
        return $"pbkdf2-sha256${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, 32))}";
    }

    public static bool Verify(string password, string stored)
    {
        var p = stored.Split('$');
        if (p.Length != 4 || !int.TryParse(p[1], CultureInfo.InvariantCulture, out var it)) return false;
        var want = Convert.FromBase64String(p[3]);
        return CryptographicOperations.FixedTimeEquals(Rfc2898DeriveBytes.Pbkdf2(password, Convert.FromBase64String(p[2]), it, HashAlgorithmName.SHA256, want.Length), want);
    }

    public static string NewStamp() => Guid.NewGuid().ToString("N");
}
