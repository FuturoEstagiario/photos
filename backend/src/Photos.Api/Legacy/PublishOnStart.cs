using Photos.Application.Gallery;

namespace Photos.Api.Legacy;

/// <summary>
/// Ao ligar, republica a lista das fotos (photos.json) a partir do banco: uma
/// correção feita direto no banco chega ao site no próximo deploy. Não roda
/// junto com a importação (ela publica no fim). Sem armazenamento configurado,
/// não faz nada.
/// </summary>
public sealed class PublishOnStart(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<PublishOnStart> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(configuration["IMPORT_LEGACY_FROM"])) return;
        await Task.Delay(TimeSpan.FromSeconds(5), ct);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<GalleryService>().PublishAsync(ct);
            log.LogInformation("Lista de fotos republicada");
        }
        catch (MediaNotConfiguredException)
        {
            // sem STORAGE_*: nada a publicar
        }
        catch (Exception e) when (!ct.IsCancellationRequested)
        {
            log.LogWarning(e, "Não deu para republicar a lista de fotos");
        }
    }
}
