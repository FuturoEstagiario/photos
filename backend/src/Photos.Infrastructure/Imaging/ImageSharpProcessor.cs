using System.Globalization;
using Photos.Application.Gallery;
using Photos.Domain.Gallery;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.Metadata.Profiles.Exif;
using SixLabors.ImageSharp.PixelFormats;
using SixLabors.ImageSharp.Processing;

namespace Photos.Infrastructure.Imaging;

/// <summary>
/// Gera as versões do site com o ImageSharp, iguais às que já existiam:
/// foto (maior lado 1600), miniatura (96 de largura), mural (cobre 300×400),
/// fundo (240, bem desfocado e escuro) e luz (360, desfocada e mais colorida).
/// Gira a foto conforme a câmera e não leva nenhum metadado (nem GPS).
/// </summary>
public sealed class ImageSharpProcessor : IImageProcessor
{
    private const int LongSide = 1600;

    /// <summary>Uma foto por vez: o servidor gratuito tem pouca memória.</summary>
    private static readonly SemaphoreSlim OneAtATime = new(1, 1);

    public async Task<ProcessedPhoto> ProcessAsync(Stream original, CancellationToken ct)
    {
        await OneAtATime.WaitAsync(ct);
        try
        {
            Image<Rgb24> image;
            try
            {
                // Lê só o cabeçalho para saber o tamanho: foto grande já abre
                // reduzida (no JPEG isso economiza muita memória); pequena abre
                // como está — nunca amplia.
                var stream = original.CanSeek ? original : await CopyToMemory(original, ct);
                var info = await Image.IdentifyAsync(stream, ct);
                stream.Position = 0;
                var options = Math.Max(info.Width, info.Height) > LongSide
                    ? new DecoderOptions { TargetSize = new Size(LongSide, LongSide) }
                    : new DecoderOptions();
                image = await Image.LoadAsync<Rgb24>(options, stream, ct);
            }
            catch (Exception e) when (e is UnknownImageFormatException or InvalidImageContentException
                                          or NotSupportedException)
            {
                throw new UnsupportedImageException();
            }

            using (image)
            {
                var exif = ReadExif(image.Metadata.ExifProfile, out var location);

                image.Mutate(x => x.AutoOrient());
                image.Metadata.ExifProfile = null;
                image.Metadata.XmpProfile = null;
                image.Metadata.IptcProfile = null;

                var variants = new Dictionary<string, byte[]>
                {
                    [PhotoVariants.Image] = Webp(image, 84),
                };

                using (var thumb = image.Clone(x => x.Resize(96, 0)))
                    variants[PhotoVariants.Thumb] = Webp(thumb, 70);

                using (var wall = image.Clone(x => x.Resize(new ResizeOptions
                       {
                           Size = new Size(300, 400),
                           Mode = ResizeMode.Min, // cobre 300×400, sem cortar
                       })))
                    variants[PhotoVariants.Wall] = Webp(wall, 78);

                using (var bg = image.Clone(x => x.Resize(240, 0).GaussianBlur(20).Brightness(0.25f).Saturate(1.15f)))
                    variants[PhotoVariants.BlurBg] = Webp(bg, 60);

                using (var amb = image.Clone(x => x.Resize(360, 0).GaussianBlur(18).Saturate(1.4f)))
                using (var light = FadeEdges(amb))
                    variants[PhotoVariants.BlurAmb] = Webp(light, 70);

                return new ProcessedPhoto(image.Width, image.Height, variants, exif, location);
            }
        }
        finally
        {
            OneAtATime.Release();
        }
    }

    /// <summary>
    /// WebP com compressão mais rápida (o servidor gratuito tem pouca CPU):
    /// arquivo um pouco maior, mesma qualidade visual.
    /// </summary>
    private static byte[] Webp(Image image, int quality)
    {
        using var output = new MemoryStream();
        image.SaveAsWebp(output, new WebpEncoder
        {
            FileFormat = WebpFileFormatType.Lossy,
            Quality = quality,
            Method = WebpEncodingMethod.Level2,
        });
        return output.ToArray();
    }

    /// <summary>
    /// A luz em volta da foto some suavemente nas bordas (transparência), como
    /// nas versões que já existiam: um retângulo recuado 1/6 de cada lado,
    /// desfocado com raio de 1/12 da largura. Sem isso aparece a quina da imagem.
    /// </summary>
    private static Image<Rgba32> FadeEdges(Image<Rgb24> source)
    {
        int w = source.Width, h = source.Height;
        int insetX = w / 6, insetY = h / 6;
        using var mask = new Image<L8>(w, h);
        for (var y = insetY; y < h - insetY; y++)
        for (var x = insetX; x < w - insetX; x++)
            mask[x, y] = new L8(255);
        mask.Mutate(m => m.GaussianBlur(w / 12f));

        var result = source.CloneAs<Rgba32>();
        for (var y = 0; y < h; y++)
        for (var x = 0; x < w; x++)
        {
            var pixel = result[x, y];
            pixel.A = mask[x, y].PackedValue;
            result[x, y] = pixel;
        }
        return result;
    }

    private static async Task<Stream> CopyToMemory(Stream source, CancellationToken ct)
    {
        var copy = new MemoryStream();
        await source.CopyToAsync(copy, ct);
        copy.Position = 0;
        return copy;
    }

    private static PhotoExif ReadExif(ExifProfile? exif, out GeoPoint? location)
    {
        location = null;
        if (exif is null) return PhotoExif.Empty;

        string? Text(ExifTag<string> tag) =>
            exif.TryGetValue(tag, out var v) && v.Value?.Trim('\0', ' ') is { Length: > 0 } s ? s : null;

        double? Number(ExifTag<Rational> tag) =>
            exif.TryGetValue(tag, out var v) && v.Value.Denominator != 0 ? v.Value.ToDouble() : null;

        // Câmera: "Apple" + "iPhone 15 Pro" vira só "iPhone 15 Pro".
        var make = Text(ExifTag.Make);
        var model = Text(ExifTag.Model);
        var camera = model is null
            ? make
            : make is null || model.StartsWith(make, StringComparison.OrdinalIgnoreCase) || make == "Apple"
                ? model
                : $"{make} {model}";

        int? iso = exif.TryGetValue(ExifTag.ISOSpeedRatings, out var isoValue) && isoValue.Value is { Length: > 0 } isos
            ? isos[0]
            : null;
        int? focal35 = exif.TryGetValue(ExifTag.FocalLengthIn35mmFilm, out var f35) && f35.Value > 0 ? f35.Value : null;

        string? exposure = null;
        if (Number(ExifTag.ExposureTime) is { } seconds and > 0)
            exposure = seconds >= 1
                ? $"{seconds.ToString("0.#", CultureInfo.InvariantCulture)}s"
                : $"1/{Math.Round(1 / seconds)}";

        // "2026:12:10 17:42:03" (+ "-03:00") → "2026-12-10T17:42:03-03:00"
        string? takenAt = null;
        if (Text(ExifTag.DateTimeOriginal) is { } raw &&
            DateTime.TryParseExact(raw, "yyyy:MM:dd HH:mm:ss", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var local))
            takenAt = local.ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) +
                      (Text(ExifTag.OffsetTimeOriginal) ?? string.Empty);

        location = ReadLocation(exif);

        return new PhotoExif(
            camera,
            Text(ExifTag.LensModel),
            Number(ExifTag.FocalLength),
            focal35,
            Number(ExifTag.FNumber),
            exposure,
            iso,
            takenAt);
    }

    private static GeoPoint? ReadLocation(ExifProfile exif)
    {
        static double? Degrees(Rational[]? dms) =>
            dms is { Length: 3 } && dms.All(r => r.Denominator != 0)
                ? dms[0].ToDouble() + dms[1].ToDouble() / 60 + dms[2].ToDouble() / 3600
                : null;

        if (!exif.TryGetValue(ExifTag.GPSLatitude, out var lat) ||
            !exif.TryGetValue(ExifTag.GPSLongitude, out var lon) ||
            Degrees(lat.Value) is not { } latitude ||
            Degrees(lon.Value) is not { } longitude)
            return null;

        if (exif.TryGetValue(ExifTag.GPSLatitudeRef, out var latRef) && latRef.Value?.StartsWith('S') == true) latitude = -latitude;
        if (exif.TryGetValue(ExifTag.GPSLongitudeRef, out var lonRef) && lonRef.Value?.StartsWith('W') == true) longitude = -longitude;
        return new GeoPoint(latitude, longitude);
    }
}
