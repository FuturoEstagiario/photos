using System.Net;

namespace Photos.Application.Likes;

/// <summary>Curtidas de uma foto e se este visitante curtiu.</summary>
public sealed record PhotoLikes(string PhotoId, int Count, bool Liked);

/// <summary>Quem está curtindo: o código do navegador e o IP de onde veio o pedido.</summary>
public sealed record Liker(Guid VisitorId, IPAddress? Ip);

/// <summary>Resumo de um endereço IP (HMAC com segredo): dá para comparar, não dá para voltar ao IP.</summary>
public interface IIpHasher
{
    string Hash(IPAddress ip);
}

/// <summary>Onde as curtidas ficam guardadas.</summary>
public interface ILikeStore
{
    /// <summary>
    /// Grava a curtida, a não ser que já exista uma com o mesmo navegador e o
    /// mesmo IPv4 (ou, sem IPv4, com o mesmo navegador).
    /// </summary>
    Task AddAsync(string photoId, Guid visitorId, string? ipv4Hash, string? ipv6Hash, CancellationToken ct);

    /// <summary>Remove as curtidas deste navegador nesta foto.</summary>
    Task RemoveAsync(string photoId, Guid visitorId, CancellationToken ct);

    Task<PhotoLikes> GetAsync(string photoId, Guid visitorId, CancellationToken ct);

    /// <summary>Total de cada foto que tem curtidas, e quais este navegador curtiu.</summary>
    Task<IReadOnlyList<PhotoLikes>> GetAllAsync(Guid visitorId, CancellationToken ct);
}
