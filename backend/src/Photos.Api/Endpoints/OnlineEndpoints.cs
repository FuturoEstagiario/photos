using System.Threading.Channels;

namespace Photos.Api.Endpoints;

/// <summary>
///   GET /online?visitor=  conexão que fica aberta (Server-Sent Events) enquanto
///                         o site está na tela. Manda o total de pessoas online
///                         na hora e de novo sempre que ele muda.
/// </summary>
public static class OnlineEndpoints
{
    /// <summary>Sem mudança, manda um "ping" de tempos em tempos para a conexão não ser fechada no caminho.</summary>
    private static readonly TimeSpan Ping = TimeSpan.FromSeconds(25);

    /// <summary>Junta mudanças seguidas (várias pessoas entrando juntas) num aviso só.</summary>
    private static readonly TimeSpan Settle = TimeSpan.FromMilliseconds(500);

    public static IEndpointRouteBuilder MapOnlineEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/online", Stream).RequireRateLimiting(RateLimits.Online);
        return app;
    }

    private static async Task Stream(Guid? visitor, HttpContext http, OnlineVisitors online)
    {
        if (visitor is null || visitor == Guid.Empty)
        {
            http.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        var ip = ClientIp.From(http)?.ToString() ?? "sem-ip";
        if (!online.TryJoin(visitor.Value, ip))
        {
            http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
            return;
        }

        // Sinal de "o total mudou": guarda no máximo um aviso pendente.
        var changed = Channel.CreateBounded<bool>(new BoundedChannelOptions(1)
        {
            FullMode = BoundedChannelFullMode.DropWrite,
        });
        void OnChanged() => changed.Writer.TryWrite(true);
        online.Changed += OnChanged;

        var ct = http.RequestAborted;
        try
        {
            http.Response.Headers.ContentType = "text/event-stream";
            http.Response.Headers.CacheControl = "no-cache, no-transform";
            http.Response.Headers["X-Accel-Buffering"] = "no";

            var sent = -1;
            while (!ct.IsCancellationRequested)
            {
                var count = online.Count;
                await http.Response.WriteAsync(count == sent ? ": ping\n\n" : $"data: {count}\n\n", ct);
                await http.Response.Body.FlushAsync(ct);
                sent = count;

                using var wait = CancellationTokenSource.CreateLinkedTokenSource(ct);
                wait.CancelAfter(Ping);
                try
                {
                    await changed.Reader.ReadAsync(wait.Token);
                    await Task.Delay(Settle, ct);
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    // passou o tempo do ping sem mudança
                }
            }
        }
        catch (OperationCanceledException)
        {
            // a pessoa fechou o site
        }
        finally
        {
            online.Changed -= OnChanged;
            online.Leave(visitor.Value, ip);
        }
    }
}
