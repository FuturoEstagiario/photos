using System.Net;
using System.Security.Cryptography;
using System.Text;
using Photos.Application.Likes;

namespace Photos.Infrastructure.Security;

/// <summary>
/// HMAC-SHA256 do IP com um segredo do servidor (IP_HASH_SECRET). Sem o
/// segredo não dá para descobrir o IP a partir do resumo, nem testar todos os
/// IPv4 possíveis.
/// </summary>
public sealed class HmacIpHasher(byte[] secret) : IIpHasher
{
    public string Hash(IPAddress ip)
    {
        var bytes = HMACSHA256.HashData(secret, Encoding.ASCII.GetBytes(ip.ToString()));
        return Convert.ToBase64String(bytes, 0, 18).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }
}
