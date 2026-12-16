using System.Net;

namespace Photos.Api;

/// <summary>
/// IP de quem acessou. O Render fica atrás da Cloudflare e de proxies próprios
/// que acrescentam os endereços deles no X-Forwarded-For (o último endereço
/// muda a cada pedido). A Cloudflare grava o IP do visitante em
/// CF-Connecting-IP (sobrescrevendo o que o navegador mandar), então ele vem
/// primeiro; X-Forwarded-For (o primeiro da lista) fica de reserva.
/// </summary>
public static class ClientIp
{
    private static readonly string[] Headers = ["CF-Connecting-IP", "True-Client-IP"];

    public static IPAddress? From(HttpContext http)
    {
        foreach (var header in Headers)
            if (IPAddress.TryParse(http.Request.Headers[header].ToString().Trim(), out var ip))
                return ip;

        var forwarded = http.Request.Headers["X-Forwarded-For"].ToString();
        var first = forwarded.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .FirstOrDefault();
        if (first is not null && IPAddress.TryParse(first, out var fromList)) return fromList;

        return http.Connection.RemoteIpAddress;
    }
}
