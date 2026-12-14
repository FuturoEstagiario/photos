using Microsoft.Extensions.DependencyInjection;

namespace Photos.Application;

public static class DependencyInjection
{
    // Casos de uso e serviços da camada de aplicação serão registrados aqui.
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        return services;
    }
}
