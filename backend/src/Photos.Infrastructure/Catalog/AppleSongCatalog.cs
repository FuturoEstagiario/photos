using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Photos.Application.Suggestions;

namespace Photos.Infrastructure.Catalog;

/// <summary>
/// Consulta a música na iTunes Lookup API (pública, sem chave). O site manda só
/// o id da música; nome, artista e capa vêm daqui, então ninguém consegue
/// inventar dados.
/// </summary>
public sealed class AppleSongCatalog(HttpClient http) : ISongCatalog
{
    private sealed record LookupResponse(
        [property: JsonPropertyName("results")] List<LookupTrack>? Results);

    private sealed record LookupTrack(
        [property: JsonPropertyName("kind")] string? Kind,
        [property: JsonPropertyName("trackId")] long TrackId,
        [property: JsonPropertyName("trackName")] string? TrackName,
        [property: JsonPropertyName("artistName")] string? ArtistName,
        [property: JsonPropertyName("artworkUrl100")] string? ArtworkUrl100,
        [property: JsonPropertyName("previewUrl")] string? PreviewUrl,
        [property: JsonPropertyName("trackViewUrl")] string? TrackViewUrl,
        [property: JsonPropertyName("trackExplicitness")] string? TrackExplicitness);

    public async Task<SongInfo?> FindAsync(long trackId, CancellationToken ct)
    {
        var response = await http.GetFromJsonAsync<LookupResponse>(
            $"https://itunes.apple.com/lookup?id={trackId}&country=BR&entity=song", ct);
        var track = response?.Results?.FirstOrDefault(t => t.TrackId == trackId && t.Kind == "song");
        if (track?.TrackName is null || track.ArtistName is null) return null;
        return new SongInfo(
            track.TrackId,
            track.TrackName,
            track.ArtistName,
            track.ArtworkUrl100,
            track.PreviewUrl,
            track.TrackViewUrl,
            track.TrackExplicitness == "explicit");
    }
}
