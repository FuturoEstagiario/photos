namespace Photos.Domain.Gallery;

/// <summary>Dados da câmera lidos do arquivo original. Qualquer um pode faltar.</summary>
public sealed record PhotoExif(
    string? Camera,
    string? Lens,
    double? FocalLength,
    int? FocalLength35,
    double? Aperture,
    string? Exposure,
    int? Iso,
    string? TakenAt)
{
    public static readonly PhotoExif Empty = new(null, null, null, null, null, null, null, null);
}

/// <summary>
/// Uma foto enviada pela página escondida. Os arquivos (foto, miniatura,
/// mural e desfoques) ficam no armazenamento; aqui ficam os caminhos deles.
/// </summary>
public sealed class GalleryPhoto
{
    public string Id { get; private set; } = string.Empty;
    public string Caption { get; private set; } = string.Empty;
    public string Alt { get; private set; } = string.Empty;
    public int Width { get; private set; }
    public int Height { get; private set; }
    /// <summary>Ordem no site: menor aparece antes.</summary>
    public int Position { get; private set; }

    public string ImageKey { get; private set; } = string.Empty;
    public string ThumbKey { get; private set; } = string.Empty;
    public string WallKey { get; private set; } = string.Empty;
    public string BlurBgKey { get; private set; } = string.Empty;
    public string BlurAmbKey { get; private set; } = string.Empty;

    public string? Camera { get; private set; }
    public string? Lens { get; private set; }
    public double? FocalLength { get; private set; }
    public int? FocalLength35 { get; private set; }
    public double? Aperture { get; private set; }
    public string? Exposure { get; private set; }
    public int? Iso { get; private set; }
    public string? TakenAt { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    private GalleryPhoto() { }

    public GalleryPhoto(
        string id,
        string caption,
        string alt,
        int width,
        int height,
        int position,
        PhotoKeys keys,
        PhotoExif exif,
        DateTimeOffset createdAt)
    {
        Id = id;
        Caption = caption;
        Alt = alt;
        Width = width;
        Height = height;
        Position = position;
        ImageKey = keys.Image;
        ThumbKey = keys.Thumb;
        WallKey = keys.Wall;
        BlurBgKey = keys.BlurBg;
        BlurAmbKey = keys.BlurAmb;
        Camera = exif.Camera;
        Lens = exif.Lens;
        FocalLength = exif.FocalLength;
        FocalLength35 = exif.FocalLength35;
        Aperture = exif.Aperture;
        Exposure = exif.Exposure;
        Iso = exif.Iso;
        TakenAt = exif.TakenAt;
        CreatedAt = createdAt;
    }

    public PhotoKeys Keys => new(ImageKey, ThumbKey, WallKey, BlurBgKey, BlurAmbKey);

    public PhotoExif Exif => new(Camera, Lens, FocalLength, FocalLength35, Aperture, Exposure, Iso, TakenAt);

    public void Describe(string caption, string alt)
    {
        Caption = caption;
        Alt = alt;
    }

    public void MoveTo(int position) => Position = position;
}

/// <summary>Caminho de cada versão da foto no armazenamento.</summary>
public sealed record PhotoKeys(string Image, string Thumb, string Wall, string BlurBg, string BlurAmb)
{
    public IEnumerable<string> All => [Image, Thumb, Wall, BlurBg, BlurAmb];
}
