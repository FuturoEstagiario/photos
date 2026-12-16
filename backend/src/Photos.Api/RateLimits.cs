using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Photos.Api;

/// <summary>Limite de curtidas: no máximo 30 por minuto vindas do mesmo IP.</summary>
public static class RateLimits
{
    public const string Likes = "likes";

    public static IServiceCollection AddPhotoRateLimits(this IServiceCollection services) =>
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(Likes, http =>
                RateLimitPartition.GetFixedWindowLimiter(
                    http.Connection.RemoteIpAddress?.ToString() ?? "sem-ip",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 30,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                    }));
        });
}
