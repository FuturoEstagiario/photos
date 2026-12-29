using Photos.Application.Suggestions;

namespace Photos.Api;

/// <summary>
/// LGPD: os IPs de quem sugeriu música não ficam guardados para sempre.
/// Ao ligar e depois a cada 6 horas, apaga o IP completo das músicas já
/// decididas e de sugestões com mais de SUGGESTION_IP_DAYS dias (padrão 30), e
/// a impressão (hash) do IP das sugestões com mais desse tempo. A sugestão e o
/// contador continuam; só some o IP.
/// </summary>
public sealed class IpRetention(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<IpRetention> log) : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromHours(6);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var days = int.TryParse(configuration["SUGGESTION_IP_DAYS"], out var d) && d > 0 ? d : 30;
        await Task.Delay(TimeSpan.FromSeconds(20), ct);
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var store = scope.ServiceProvider.GetRequiredService<ISuggestionStore>();
                var changed = await store.ForgetIpsAsync(DateTimeOffset.UtcNow.AddDays(-days), ct);
                if (changed > 0) log.LogInformation("IPs apagados de {Count} sugestões", changed);
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                log.LogWarning(e, "Não deu para apagar os IPs antigos das sugestões");
            }
            await Task.Delay(Every, ct);
        }
    }
}
