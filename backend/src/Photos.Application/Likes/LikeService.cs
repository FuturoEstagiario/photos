using System.Net;
using System.Net.Sockets;

namespace Photos.Application.Likes;

/// <summary>
/// Regras das curtidas:
/// - a curtida só é recusada quando o mesmo navegador (código anônimo) e o
///   mesmo IPv4 já curtiram a foto;
/// - visitas por IPv6 (sem IPv4) contam só pelo navegador; o IPv6 é guardado à
///   parte, como resumo, para outros usos;
/// - descurtir remove as curtidas deste navegador na foto.
/// </summary>
public sealed class LikeService(ILikeStore store, IIpHasher hasher)
{
    public async Task<PhotoLikes> LikeAsync(string photoId, Liker liker, CancellationToken ct)
    {
        var (ipv4, ipv6) = Split(liker.Ip);
        await store.AddAsync(
            photoId,
            liker.VisitorId,
            ipv4 is null ? null : hasher.Hash(ipv4),
            ipv6 is null ? null : hasher.Hash(ipv6),
            ct);
        return await store.GetAsync(photoId, liker.VisitorId, ct);
    }

    public async Task<PhotoLikes> UnlikeAsync(string photoId, Guid visitorId, CancellationToken ct)
    {
        await store.RemoveAsync(photoId, visitorId, ct);
        return await store.GetAsync(photoId, visitorId, ct);
    }

    public Task<IReadOnlyList<PhotoLikes>> GetAllAsync(Guid visitorId, CancellationToken ct) =>
        store.GetAllAsync(visitorId, ct);

    /// <summary>Separa o IP do pedido em IPv4 ou IPv6 ("::ffff:1.2.3.4" conta como IPv4).</summary>
    public static (IPAddress? Ipv4, IPAddress? Ipv6) Split(IPAddress? ip)
    {
        if (ip is null) return (null, null);
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        return ip.AddressFamily == AddressFamily.InterNetwork ? (ip, null) : (null, ip);
    }
}
