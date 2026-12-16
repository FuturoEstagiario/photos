namespace Photos.Application.Suggestions;

/// <summary>Dados de uma música no catálogo da Apple.</summary>
public sealed record SongInfo(
    long TrackId,
    string TrackName,
    string ArtistName,
    string? ArtworkUrl,
    string? PreviewUrl,
    string? TrackViewUrl,
    bool Explicit);

/// <summary>Música sugerida, com quantas pessoas diferentes sugeriram.</summary>
public sealed record SuggestionView(
    long TrackId,
    string TrackName,
    string ArtistName,
    string? ArtworkUrl,
    string? PreviewUrl,
    string? TrackViewUrl,
    bool Explicit,
    string Status,
    int Votes,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt);

/// <summary>Aviso para o visitante: uma música que ele sugeriu foi aprovada.</summary>
public sealed record ApprovedNotice(long TrackId, string TrackName, string ArtistName, string? ArtworkUrl);

public enum SuggestResult
{
    Sent,
    NotFound,
    DailyLimit,
}

/// <summary>Catálogo da Apple (iTunes Lookup): confirma que a música existe e traz os dados certos.</summary>
public interface ISongCatalog
{
    Task<SongInfo?> FindAsync(long trackId, CancellationToken ct);
}

public interface ISuggestionStore
{
    Task<bool> ExistsAsync(long trackId, CancellationToken ct);

    /// <summary>Quantas sugestões este navegador ou este IPv4 fez desde <paramref name="since"/>.</summary>
    Task<int> CountRecentAsync(Guid visitorId, string? ipv4Hash, DateTimeOffset since, CancellationToken ct);

    /// <summary>Guarda a música (se ainda não existe) e o voto desta pessoa (se ainda não votou).</summary>
    Task AddAsync(SongInfo? song, long trackId, Guid visitorId, string? ipv4Hash, string? ipv6Hash, CancellationToken ct);

    /// <summary>Aprovadas que esta pessoa (navegador ou IPv4) sugeriu e ainda não viu; marca como vistas.</summary>
    Task<IReadOnlyList<ApprovedNotice>> TakeApprovedNoticesAsync(Guid visitorId, string? ipv4Hash, CancellationToken ct);

    Task<IReadOnlyList<SuggestionView>> ListAsync(string status, CancellationToken ct);

    /// <summary>Muda o status; false se a música não existe.</summary>
    Task<bool> SetStatusAsync(long trackId, string status, CancellationToken ct);
}
