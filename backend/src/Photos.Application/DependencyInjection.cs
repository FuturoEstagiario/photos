using Microsoft.Extensions.DependencyInjection;
using Photos.Application.Likes;

namespace Photos.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<LikeService>();
        return services;
    }
}
