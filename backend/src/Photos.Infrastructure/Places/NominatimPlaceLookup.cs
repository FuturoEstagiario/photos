using System.Globalization;
using System.Text.Json;
using Photos.Application.Gallery;

namespace Photos.Infrastructure.Places;

/// <summary>
/// "Bairro, Cidade" pelo OpenStreetMap (Nominatim). Só sugere a legenda de uma
/// foto enviada sem legenda; se não responder, a foto fica sem legenda.
/// </summary>
public sealed class NominatimPlaceLookup(HttpClient http) : IPlaceLookup
{
    public async Task<string?> FindAsync(GeoPoint point, CancellationToken ct)
    {
        var url = string.Create(CultureInfo.InvariantCulture,
            $"https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=pt-BR&lat={point.Latitude}&lon={point.Longitude}");
        try
        {
            using var response = await http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStreamAsync(ct));
            if (!doc.RootElement.TryGetProperty("address", out var address)) return null;

            string? First(params string[] names)
            {
                foreach (var name in names)
                    if (address.TryGetProperty(name, out var v) && v.GetString() is { Length: > 0 } s)
                        return s;
                return null;
            }

            var area = First("suburb", "neighbourhood", "quarter", "city_district");
            var city = First("city", "town", "village", "municipality");
            return area is not null && city is not null ? $"{area}, {city}" : area ?? city;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            return null;
        }
    }
}
