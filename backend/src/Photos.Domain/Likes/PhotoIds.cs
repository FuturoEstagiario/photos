using System.Text.RegularExpressions;

namespace Photos.Domain.Likes;

/// <summary>Ids de foto aceitos: só letras minúsculas, números e hífen (ex.: "praca-japao-lago").</summary>
public static partial class PhotoIds
{
    [GeneratedRegex("^[a-z0-9-]{1,40}$")]
    private static partial Regex Pattern();

    public static bool IsValid(string? photoId) => photoId is not null && Pattern().IsMatch(photoId);
}
