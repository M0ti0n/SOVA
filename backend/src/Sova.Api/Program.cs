using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.ResponseCompression;
using Npgsql;

namespace Sova.Api;

public static class Program
{
    public static string Version { get; } = typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0";

    public static Floor.Who Who(this HttpContext x) => new(Auth.Id(x.User), x.User.Identity?.Name ?? "?");

    public static async Task Main(string[] args)
    {
        // the installed server keeps its web pages beside the program
        var b = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });
        if (Environment.GetEnvironmentVariable("SOVA_CONFIG") is { Length: > 0 } cfg) b.Configuration.AddJsonFile(cfg, optional: false);
        var cs = b.Configuration.GetConnectionString("Sova") ?? throw new InvalidOperationException("No database: set ConnectionStrings:Sova (config.json).");
        // dates (who is away today) go by the workshop's clock
        var tz = b.Configuration["Sova:TimeZone"] is { Length: > 0 } t ? t : "Europe/Ljubljana";
        var ds = new NpgsqlDataSourceBuilder(new NpgsqlConnectionStringBuilder(cs) { Timezone = tz, ApplicationName = "SOVA" }.ConnectionString).Build();
        var data = b.Configuration["Sova:DataDir"] is { Length: > 0 } dd ? dd : Path.Combine(AppContext.BaseDirectory, "data");
        var diag = new DiagLog(Path.Combine(data, "logs"), tz);
        b.Services.AddSingleton(diag);
        b.Logging.AddProvider(new DiagLog.Provider(diag));
        b.Services.AddSingleton(ds);
        b.Services.AddSingleton<Live>();
        b.Services.AddSingleton<Away>();
        b.Services.AddSingleton<Floor>();
        b.Services.AddSingleton<Kos>();
        b.Services.AddHostedService<KosWatch>();
        b.Services.AddSingleton<Gnezdo>();
        b.Services.AddHostedService(s => s.GetRequiredService<Gnezdo>());
        b.Services.AddHttpClient("gnezdo", h => h.Timeout = TimeSpan.FromSeconds(20)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false });
        b.Services.AddSingleton<Detel>();
        b.Services.AddHostedService(s => s.GetRequiredService<Detel>());
        b.Services.AddHttpClient("detel", h => h.Timeout = TimeSpan.FromSeconds(20)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false });
        b.Services.AddSingleton<Sokol>();
        b.Services.AddHttpClient("sokol", h => h.Timeout = TimeSpan.FromSeconds(8)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(3) });
        b.Services.AddSingleton<Drawings>();
        b.Services.AddSingleton<Mcp>();
        b.Services.AddSingleton<Advice>();
        b.Services.AddHostedService(s => s.GetRequiredService<Advice>());
        b.Services.AddHttpClient("ai", h => h.Timeout = Timeout.InfiniteTimeSpan)   // each question has a time limit of its own
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false });
        // KOS answers as HTTP/1.0 and hangs up after every answer without saying so: a reused connection fails about one call
        // in five, so each call gets a connection of its own. It is on the company network: never through a proxy.
        b.Services.AddHttpClient("kos", h => h.Timeout = TimeSpan.FromSeconds(30))
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.Zero, UseProxy = false, AllowAutoRedirect = false });
        b.Services.AddResponseCompression(o => { o.EnableForHttps = true; o.MimeTypes = ["application/json", "text/html", "text/css", "text/javascript", "image/svg+xml", "model/step"]; });
        b.WebHost.ConfigureKestrel(k => { k.AddServerHeader = false; k.Limits.MaxRequestBodySize = 1024 * 1024; });
        b.AddSovaAuth(data);

        var app = b.Build();
        var log = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Sova");
        log.LogInformation("SOVA {Version} started on {System}, .NET {Net}", Version, System.Runtime.InteropServices.RuntimeInformation.OSDescription, Environment.Version);
        await WaitForDatabase(ds, log);
        await Db.MigrateAsync(ds, log);
        await Auth.EnsureAdminAsync(ds);
        await Floor.FirstZonesAsync(ds);

        // Behind Caddy (https.sh) every request comes from this server; the address of the computer comes in a header, believed only
        // from here. The scheme is left alone on purpose: http stays usable, and a cookie marked for https only would end that.
        app.UseForwardedHeaders(new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor });
        app.UseResponseCompression();
        DiagLog.UseDiagLog(app);   // outside of the next one, which turns what was refused into an answer
        app.Use(async (x, next) =>
        {
            x.Response.Headers.XContentTypeOptions = "nosniff";
            x.Response.Headers.XFrameOptions = "DENY";
            x.Response.Headers["Referrer-Policy"] = "same-origin";
            x.Response.Headers.ContentSecurityPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
            try { await next(x); }
            catch (Refused r) when (!x.Response.HasStarted) { await Error(x, r.Status, r.Code, r.Args); }
            catch (BadHttpRequestException e) when (!x.Response.HasStarted) { await Error(x, e.StatusCode, "badRequest", null); }
            catch (OperationCanceledException) when (x.RequestAborted.IsCancellationRequested) { }
            catch (NpgsqlException e) when (!x.Response.HasStarted) { log.LogError(e, "Database: {Path}", x.Request.Path); await Error(x, 503, "database", null); }
        });
        app.UseDefaultFiles();
        var types = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
        foreach (var e in new[] { ".bcmap", ".pfb", ".icc" }) types.Mappings[e] = "application/octet-stream";   // fonts of PDF drawings
        types.Mappings[".mjs"] = "text/javascript";
        types.Mappings[".py"] = "text/plain; charset=utf-8";   // the bridge for AI apps that start a program
        types.Mappings[".webmanifest"] = "application/manifest+json";
        app.UseStaticFiles(new StaticFileOptions
        {
            ContentTypeProvider = types,
            // the built files have a hash in their names; the page itself is always asked for again
            OnPrepareResponse = f => f.Context.Response.Headers.CacheControl = f.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache",
        });
        app.UseAuthentication();
        app.Use((x, next) => x.Request.Path.StartsWithSegments("/api") && x.User.Identity?.IsAuthenticated != true
            && x.Request.Path != "/api/health" && x.Request.Path != "/api/auth/state" && x.Request.Path != "/api/auth/signin"
            ? throw new Refused("signInFirst", null, 401) : next(x));

        app.MapGet("/api/health", async (NpgsqlDataSource p) =>
        {
            await using var c = await p.OpenConnectionAsync();
            return Results.Ok(new { ok = await c.One<int>("SELECT 1") == 1, version = Version });
        });
        app.MapAuth();
        app.MapState();
        app.MapPost("/api/do", async (JsonElement p, HttpContext x, Floor f) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            var act = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("act", out var a) && a.ValueKind == JsonValueKind.String ? Texts.Plain(a) : "?";
            DiagLog.Note(x, DiagLog.Cut(act, 60), act.StartsWith("person", StringComparison.Ordinal) ? null : p.GetRawText());   // why somebody is absent is nobody's business
            await f.Do(x.Who(), p);
            return Results.NoContent();
        });
        app.MapPost("/api/undo", async (HttpContext x, Floor f, Gnezdo g) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            await f.Undo(x.Who());
            g.Kick();
            return Results.NoContent();
        });
        Kos.MapKos(app);
        Gnezdo.MapGnezdo(app);
        Detel.MapDetel(app);
        Find.MapFind(app);
        Drawings.MapDrawings(app);
        Sokol.MapSokol(app);
        Admin.MapAdmin(app);
        Advice.MapAdvice(app);
        Mcp.MapMcp(app);
        DiagLog.MapLog(app);
        // a call with something other than JSON ends here too: a form of another site, for example
        app.Map("/api/{**rest}", (HttpContext x) => { throw x.Request.ContentType is not null && !x.Request.HasJsonContentType() ? new Refused("badRequest", null, 415) : new Refused("notFound", null, 404); });
        app.MapFallbackToFile("index.html");
        await app.RunAsync();
    }

    private static Task Error(HttpContext x, int status, string code, object? args)
    {
        x.Response.StatusCode = status;
        x.Items["code"] = code;   // for the diagnostic log
        return x.Response.WriteAsJsonAsync(new { code, args });
    }

    /// <summary>After a power cut the database may start later than SOVA.</summary>
    private static async Task WaitForDatabase(NpgsqlDataSource ds, ILogger log)
    {
        for (var i = 0; ; i++)
        {
            try { await using var c = await ds.OpenConnectionAsync(); return; }
            catch (NpgsqlException e) when (i < 30 && e is not PostgresException { SqlState: PostgresErrorCodes.InvalidPassword or PostgresErrorCodes.InvalidCatalogName })
            {
                if (i % 5 == 0) log.LogWarning("The database does not answer yet: {Message}", e.Message);
                await Task.Delay(2000);
            }
        }
    }
}
