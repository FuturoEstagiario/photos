using System.Text.Json;
using Photos.Application.Gallery;

namespace Photos.Api.Legacy;

/// <summary>
/// Importação única das fotos que estavam no código do site (legacy-photos.json)
/// para o banco e o armazenamento. Só roda com IMPORT_LEGACY_FROM (endereço do
/// site de onde baixar os arquivos, ex. https://photos-one-azure.vercel.app):
/// depois de importar, essa variável deve ser tirada do Render — senão uma foto
/// apagada pelo painel voltaria no próximo reinício. Fotos que já estão no
/// banco são puladas.
/// </summary>
public sealed class LegacyPhotoImport(
    IServiceScopeFactory scopes,
    IHttpClientFactory http,
    IConfiguration configuration,
    IHostEnvironment env,
    ILogger<LegacyPhotoImport> log) : BackgroundService
{
    private sealed record LegacyPhoto(string Id, string File, string Caption, string Alt);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var from = configuration["IMPORT_LEGACY_FROM"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(from)) return;

        // deixa a API terminar de subir antes (o Render confere o /health)
        await Task.Delay(TimeSpan.FromSeconds(5), ct);

        var path = Path.Combine(env.ContentRootPath, "Legacy", "legacy-photos.json");
        var photos = JsonSerializer.Deserialize<LegacyPhoto[]>(
            await File.ReadAllTextAsync(path, ct), new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? [];
        log.LogInformation("Importando {Count} fotos do código a partir de {From}", photos.Length, from);

        var client = http.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(60);
        int imported = 0, skipped = 0, failed = 0;
        foreach (var photo in photos)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var gallery = scope.ServiceProvider.GetRequiredService<GalleryService>();
                await using var file = new MemoryStream(
                    await client.GetByteArrayAsync($"{from}/photos/{photo.File}", ct));
                var added = await gallery.ImportAsync(photo.Id, photo.Caption, photo.Alt, file, publish: false, ct);
                if (added) imported++;
                else skipped++;
                log.LogInformation("Foto {Id}: {Result}", photo.Id, added ? "importada" : "já estava no banco");
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                failed++;
                log.LogError(e, "Foto {Id}: falhou", photo.Id);
            }
        }

        await using (var scope = scopes.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<GalleryService>().PublishAsync(ct);
        log.LogInformation(
            "Importação terminada: {Imported} importadas, {Skipped} já estavam, {Failed} falharam. Tire IMPORT_LEGACY_FROM do Render.",
            imported, skipped, failed);
    }
}
