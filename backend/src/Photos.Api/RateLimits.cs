using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Photos.Api;

/// <summary>
/// Limites por IP:
/// - curtidas: 30 por minuto;
/// - sugestões: 10 por minuto, e no máximo 3 de uma vez (rajadas);
/// - admin: 60 por minuto;
/// - online (abrir a conexão): 20 por minuto.
/// O limite de 100 sugestões por dia fica no serviço (conta no banco).
/// </summary>
public static class RateLimits
{
    public const string Likes = "likes";
    public const string Suggestions = "suggestions";
    public const string Admin = "admin";
    public const string Online = "online";

    private static string Key(HttpContext http) => ClientIp.From(http)?.ToString() ?? "sem-ip";

    public static IServiceCollection AddPhotoRateLimits(this IServiceCollection services) =>
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(Likes, http =>
                RateLimitPartition.GetFixedWindowLimiter(Key(http), _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 30,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));
            options.AddPolicy(Suggestions, http =>
                RateLimitPartition.GetTokenBucketLimiter(Key(http), _ => new TokenBucketRateLimiterOptions
                {
                    TokenLimit = 3, // até 3 seguidas
                    TokensPerPeriod = 1,
                    ReplenishmentPeriod = TimeSpan.FromSeconds(6), // depois, 1 a cada 6 s (10/min)
                    QueueLimit = 0,
                    AutoReplenishment = true,
                }));
            options.AddPolicy(Admin, http =>
                RateLimitPartition.GetFixedWindowLimiter(Key(http), _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 60,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));
            options.AddPolicy(Online, http =>
                RateLimitPartition.GetFixedWindowLimiter(Key(http), _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 20,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));
        });
}
