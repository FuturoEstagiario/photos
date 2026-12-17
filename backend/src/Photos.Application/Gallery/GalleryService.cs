using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Photos.Domain.Gallery;

namespace Photos.Application.Gallery;

/// <summary>
/// Fotos enviadas pela página escondida. A cada mudança, publica a lista
/// (photos.json) no armazenamento: o site lê de lá, sem passar pela API.
/// </summary>
public sealed class GalleryService(
    IImageProcessor images,
    IMediaStorage media,
    IPlaceLookup places,
    IGalleryStore store,
    TimeProvider clock)
{
    public const string ManifestKey = "photos.json";

    /// <summary>Cada arquivo tem caminho único e nunca muda: pode ficar em cache para sempre.</summary>
    private const string ImageCache = "public, max-age=31536000, immutable";

    /// <summary>A lista muda: o cache da Vercel guarda 30 s e entrega a antiga enquanto busca a nova.</summary>
    private const string ManifestCache = "public, max-age=0, s-maxage=30, stale-while-revalidate=600";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public async Task<IReadOnlyList<GalleryPhotoView>> ListAsync(CancellationToken ct) =>
        (await store.ListAsync(ct)).Select(GalleryPhotoView.From).ToList();

    /// <summary>
    /// Recebe a foto original, gera as versões, guarda e publica a lista. Sem
    /// legenda, tenta o nome do bairro pelo GPS da foto (o GPS não é guardado).
    /// </summary>
    public async Task<GalleryPhotoView> UploadAsync(
        Stream original, string? caption, string? alt, CancellationToken ct)
    {
        var processed = await images.ProcessAsync(original, ct);

        var title = Clean(caption, 80);
        if (title is null && processed.Location is { } where)
            title = Clean(await places.FindAsync(where, ct), 80);
        title ??= string.Empty;

        var id = NewId(title);
        string Key(string variant) => $"photos/{id}/{variant}.webp";
        foreach (var (variant, bytes) in processed.Variants)
            await media.PutAsync(Key(variant), bytes, "image/webp", ImageCache, ct);

        var photo = new GalleryPhoto(
            id,
            title,
            Clean(alt, 300) ?? title,
            processed.Width,
            processed.Height,
            await store.FirstPositionAsync(ct) - 1, // foto nova aparece primeiro
            new PhotoKeys(
                Key(PhotoVariants.Image),
                Key(PhotoVariants.Thumb),
                Key(PhotoVariants.Wall),
                Key(PhotoVariants.BlurBg),
                Key(PhotoVariants.BlurAmb)),
            processed.Exif,
            clock.GetUtcNow());
        await store.AddAsync(photo, ct);
        await PublishAsync(ct);
        return GalleryPhotoView.From(photo);
    }

    /// <summary>
    /// Traz uma foto que estava no código do site, mantendo o id (as curtidas
    /// usam o id). Entra depois das que já existem. False se o id já existe.
    /// </summary>
    public async Task<bool> ImportAsync(
        string id, string caption, string alt, Stream original, bool publish, CancellationToken ct)
    {
        if (await store.FindAsync(id, ct) is not null) return false;
        var processed = await images.ProcessAsync(original, ct);
        string Key(string variant) => $"photos/{id}/{variant}.webp";
        foreach (var (variant, bytes) in processed.Variants)
            await media.PutAsync(Key(variant), bytes, "image/webp", ImageCache, ct);

        var photo = new GalleryPhoto(
            id,
            Clean(caption, 80) ?? string.Empty,
            Clean(alt, 300) ?? caption,
            processed.Width,
            processed.Height,
            await store.LastPositionAsync(ct) + 1,
            new PhotoKeys(
                Key(PhotoVariants.Image),
                Key(PhotoVariants.Thumb),
                Key(PhotoVariants.Wall),
                Key(PhotoVariants.BlurBg),
                Key(PhotoVariants.BlurAmb)),
            processed.Exif,
            clock.GetUtcNow());
        await store.AddAsync(photo, ct);
        if (publish) await PublishAsync(ct);
        return true;
    }

    public async Task<GalleryPhotoView?> DescribeAsync(string id, string? caption, string? alt, CancellationToken ct)
    {
        var photo = await store.FindAsync(id, ct);
        if (photo is null) return null;
        var title = Clean(caption, 80) ?? string.Empty;
        photo.Describe(title, Clean(alt, 300) ?? title);
        await store.SaveAsync(ct);
        await PublishAsync(ct);
        return GalleryPhotoView.From(photo);
    }

    /// <summary>Nova ordem: as fotos na ordem dos ids. As que não vierem vão para o fim.</summary>
    public async Task ReorderAsync(IReadOnlyList<string> ids, CancellationToken ct)
    {
        var photos = await store.ListAsync(ct);
        var rank = ids.Select((id, i) => (id, i)).ToDictionary(x => x.id, x => x.i);
        var ordered = photos.OrderBy(p => rank.GetValueOrDefault(p.Id, int.MaxValue)).ToList();
        for (var i = 0; i < ordered.Count; i++) ordered[i].MoveTo(i);
        await store.SaveAsync(ct);
        await PublishAsync(ct);
    }

    public async Task<bool> DeleteAsync(string id, CancellationToken ct)
    {
        var photo = await store.FindAsync(id, ct);
        if (photo is null) return false;
        await store.RemoveAsync(photo, ct);
        await PublishAsync(ct);
        // Arquivos por último: se falhar, a foto já saiu do site.
        foreach (var key in photo.Keys.All)
        {
            try
            {
                await media.DeleteAsync(key, ct);
            }
            catch (Exception) when (!ct.IsCancellationRequested)
            {
                // sobra um arquivo solto, sem efeito no site
            }
        }
        return true;
    }

    /// <summary>Grava a lista que o site lê (photos.json).</summary>
    public async Task PublishAsync(CancellationToken ct)
    {
        var photos = await ListAsync(ct);
        var bytes = JsonSerializer.SerializeToUtf8Bytes(new { photos }, Json);
        await media.PutAsync(ManifestKey, bytes, "application/json", ManifestCache, ct);
    }

    private static string? Clean(string? text, int max)
    {
        var t = text?.Trim();
        if (string.IsNullOrEmpty(t)) return null;
        return t.Length <= max ? t : t[..max].TrimEnd();
    }

    /// <summary>"Praça do Japão" → "praca-do-japao-k3f9q2" (o final evita repetir).</summary>
    private static string NewId(string caption)
    {
        var slug = new StringBuilder();
        foreach (var c in caption.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsAsciiLetterOrDigit(c)) slug.Append(char.ToLowerInvariant(c));
            else if (slug.Length > 0 && slug[^1] != '-') slug.Append('-');
            if (slug.Length >= 30) break;
        }
        var start = slug.ToString().Trim('-');
        var suffix = Convert.ToHexString(Guid.NewGuid().ToByteArray().AsSpan(0, 3)).ToLowerInvariant();
        return $"{(start.Length > 0 ? start : "foto")}-{suffix}";
    }
}
