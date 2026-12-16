namespace Photos.Domain.Likes;

/// <summary>
/// Uma curtida numa foto. O visitante é anônimo: um código aleatório gerado no
/// navegador. O IP nunca é guardado puro, só um resumo (HMAC) dele.
/// </summary>
public sealed class PhotoLike
{
    public long Id { get; private set; }
    public string PhotoId { get; private set; } = string.Empty;
    public Guid VisitorId { get; private set; }

    /// <summary>Resumo do IPv4 de quem curtiu (nulo quando a visita veio por IPv6).</summary>
    public string? Ipv4Hash { get; private set; }

    /// <summary>Resumo do IPv6 de quem curtiu, guardado à parte (não entra na regra de curtida).</summary>
    public string? Ipv6Hash { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    private PhotoLike() { }

    public PhotoLike(string photoId, Guid visitorId, string? ipv4Hash, string? ipv6Hash, DateTimeOffset createdAt)
    {
        PhotoId = photoId;
        VisitorId = visitorId;
        Ipv4Hash = ipv4Hash;
        Ipv6Hash = ipv6Hash;
        CreatedAt = createdAt;
    }
}
