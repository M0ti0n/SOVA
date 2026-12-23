using System.Collections.Concurrent;
using System.Threading.Channels;

namespace Sova.Api;

/// <summary>Tells every open browser that something changed (server-sent events); the browser then reads the state again.</summary>
public sealed class Live
{
    private readonly ConcurrentDictionary<Channel<long>, byte> _open = new();
    private long _version = DateTime.UtcNow.Ticks;   // goes up over a restart too
    public long Version => Interlocked.Read(ref _version);

    public void Bump()
    {
        var v = Interlocked.Increment(ref _version);
        foreach (var ch in _open.Keys) ch.Writer.TryWrite(v);
    }

    public async Task Stream(HttpContext x, CancellationToken stop)
    {
        x.Response.ContentType = "text/event-stream";
        x.Response.Headers.CacheControl = "no-cache";
        x.Response.Headers["X-Accel-Buffering"] = "no";
        var ch = Channel.CreateBounded<long>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropOldest });
        _open[ch] = 0;
        using var both = CancellationTokenSource.CreateLinkedTokenSource(x.RequestAborted, stop);
        try
        {
            var v = Version;
            while (true)
            {
                await x.Response.WriteAsync($"data: {v}\n\n", both.Token);
                await x.Response.Body.FlushAsync(both.Token);
                using var beat = CancellationTokenSource.CreateLinkedTokenSource(both.Token);
                beat.CancelAfter(TimeSpan.FromSeconds(20));   // a sign of life, so that a dead line is noticed
                try { v = await ch.Reader.ReadAsync(beat.Token); }
                catch (OperationCanceledException) when (!both.IsCancellationRequested) { v = Version; }
            }
        }
        catch (OperationCanceledException) { }
        catch (IOException) { }
        finally { _open.TryRemove(ch, out _); }
    }
}
