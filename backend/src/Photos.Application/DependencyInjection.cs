using Microsoft.Extensions.DependencyInjection;
using Photos.Application.Likes;
using Photos.Application.Suggestions;

namespace Photos.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<LikeService>();
        services.AddScoped<SuggestionService>();
        return services;
    }
}
