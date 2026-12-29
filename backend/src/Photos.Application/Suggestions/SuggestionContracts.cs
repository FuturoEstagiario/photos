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
    DateTimeOffset? DecidedAt,
    IReadOnlyList<SuggestionVoter> Voters);

/// <summary>Quem sugeriu: quando e de qual IP (vazio nas sugestões antigas).</summary>
public sealed record SuggestionVoter(DateTimeOffset At, string? Ipv4, string? Ipv6);

/// <summary>Aviso para o visitante: uma música que ele sugeriu foi aprovada.</summary>
public sealed record ApprovedNotice(long TrackId, string TrackName, string ArtistName, string? ArtworkUrl);

/// <summary>Música que este visitante já sugeriu, com o status atual.</summary>
public sealed record MySuggestion(long TrackId, string Status);

public enum SuggestResult
{
    Sent,
    /// <summary>Esta pessoa já tinha sugerido a música: o contador não muda.</summary>
    AlreadySent,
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

    /// <summary>
    /// Guarda a música (se ainda não existe) e o voto desta pessoa (se ainda não votou).
    /// Retorna false se a pessoa já tinha votado.
    /// </summary>
    Task<bool> AddAsync(SongInfo? song, long trackId, Guid visitorId, string? ipv4Hash, string? ipv6Hash, string? ipv4, string? ipv6, CancellationToken ct);

    /// <summary>Aprovadas que esta pessoa (navegador ou IPv4) sugeriu e ainda não viu; marca como vistas.</summary>
    Task<IReadOnlyList<ApprovedNotice>> TakeApprovedNoticesAsync(Guid visitorId, string? ipv4Hash, CancellationToken ct);

    /// <summary>Músicas que este navegador já sugeriu (as mais recentes primeiro).</summary>
    Task<IReadOnlyList<MySuggestion>> MineAsync(Guid visitorId, CancellationToken ct);

    Task<IReadOnlyList<SuggestionView>> ListAsync(string status, CancellationToken ct);

    /// <summary>Muda o status (e apaga os IPs de quem sugeriu); false se a música não existe.</summary>
    Task<bool> SetStatusAsync(long trackId, string status, CancellationToken ct);

    /// <summary>
    /// LGPD: apaga os IPs guardados que já não servem. IP completo: de músicas já
    /// decididas e de sugestões anteriores a <paramref name="before"/>. Impressão
    /// (hash) do IP, usada no limite diário e no aviso de aprovada: só das
    /// anteriores a <paramref name="before"/>. Retorna quantas sugestões mudaram.
    /// </summary>
    Task<int> ForgetIpsAsync(DateTimeOffset before, CancellationToken ct);
}
