using Photos.Domain.Gallery;

namespace Photos.Application.Gallery;

/// <summary>Nomes das versões que o site usa de cada foto.</summary>
public static class PhotoVariants
{
    public const string Image = "foto";
    public const string Thumb = "miniatura";
    public const string Wall = "mural";
    public const string BlurBg = "fundo";
    public const string BlurAmb = "luz";
}

/// <summary>Ponto no mapa (só usado para sugerir o nome do lugar; não é guardado).</summary>
public sealed record GeoPoint(double Latitude, double Longitude);

/// <summary>A foto pronta para o site: as versões em WebP, o tamanho e os dados da câmera.</summary>
public sealed record ProcessedPhoto(
    int Width,
    int Height,
    IReadOnlyDictionary<string, byte[]> Variants,
    PhotoExif Exif,
    GeoPoint? Location);

/// <summary>O arquivo não é uma imagem que dá para abrir (ou é HEIC).</summary>
public sealed class UnsupportedImageException() : Exception("Formato de imagem não suportado.");

/// <summary>Faltam as variáveis do armazenamento (STORAGE_*) no servidor.</summary>
public sealed class MediaNotConfiguredException() : Exception("Armazenamento de fotos não configurado.");

/// <summary>Abre a foto original, lê os dados da câmera e gera as versões do site, sem metadados.</summary>
public interface IImageProcessor
{
    Task<ProcessedPhoto> ProcessAsync(Stream original, CancellationToken ct);
}

/// <summary>Onde os arquivos ficam (o armazenamento S3 do Neon).</summary>
public interface IMediaStorage
{
    Task PutAsync(string key, byte[] content, string contentType, string cacheControl, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);
}

/// <summary>Nome do lugar (bairro, cidade) a partir do ponto no mapa.</summary>
public interface IPlaceLookup
{
    Task<string?> FindAsync(GeoPoint point, CancellationToken ct);
}

public interface IGalleryStore
{
    Task<IReadOnlyList<GalleryPhoto>> ListAsync(CancellationToken ct);
    Task<GalleryPhoto?> FindAsync(string id, CancellationToken ct);
    /// <summary>Menor posição usada (0 se não há fotos): foto nova entra antes dela.</summary>
    Task<int> FirstPositionAsync(CancellationToken ct);
    /// <summary>Maior posição usada (-1 se não há fotos): foto importada entra depois dela.</summary>
    Task<int> LastPositionAsync(CancellationToken ct);
    Task AddAsync(GalleryPhoto photo, CancellationToken ct);
    Task RemoveAsync(GalleryPhoto photo, CancellationToken ct);
    /// <summary>Grava as mudanças feitas nas fotos já carregadas.</summary>
    Task SaveAsync(CancellationToken ct);
}

/// <summary>Como uma foto aparece para o site (e na lista publicada photos.json).</summary>
public sealed record GalleryPhotoView(
    string Id,
    string Caption,
    string Alt,
    int Width,
    int Height,
    string Src,
    string Thumb,
    string Wall,
    string BlurBg,
    string BlurAmb,
    PhotoExif Exif,
    DateTimeOffset CreatedAt)
{
    public static GalleryPhotoView From(GalleryPhoto p) => new(
        p.Id, p.Caption, p.Alt, p.Width, p.Height,
        p.ImageKey, p.ThumbKey, p.WallKey, p.BlurBgKey, p.BlurAmbKey,
        p.Exif, p.CreatedAt);
}
