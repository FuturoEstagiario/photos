namespace Photos.Domain.Suggestions;

public static class SuggestionStatus
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Rejected = "rejected";

    public static bool IsValid(string? status) => status is Pending or Approved or Rejected;
}

/// <summary>Uma música sugerida pelos visitantes (uma linha por música da Apple).</summary>
public sealed class SongSuggestion
{
    public long TrackId { get; private set; }
    public string TrackName { get; private set; } = string.Empty;
    public string ArtistName { get; private set; } = string.Empty;
    public string? ArtworkUrl { get; private set; }
    public string? PreviewUrl { get; private set; }
    public string? TrackViewUrl { get; private set; }
    public bool Explicit { get; private set; }
    public string Status { get; private set; } = SuggestionStatus.Pending;
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? DecidedAt { get; private set; }

    private SongSuggestion() { }
}

/// <summary>Uma pessoa (navegador) que sugeriu a música. O contador é quantas destas existem.</summary>
public sealed class SongSuggestionVote
{
    public long TrackId { get; private set; }
    public Guid VisitorId { get; private set; }
    public string? Ipv4Hash { get; private set; }
    public string? Ipv6Hash { get; private set; }
    /// <summary>IP de quem sugeriu, como chegou (para a página da chave). Vazio nas sugestões antigas.</summary>
    public string? Ipv4 { get; private set; }
    public string? Ipv6 { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? NotifiedAt { get; private set; }

    private SongSuggestionVote() { }
}
