using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Photos.Infrastructure;

public static class DependencyInjection
{
    // Implementações concretas (armazenamento de fotos, banco, serviços externos) serão registradas aqui.
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        return services;
    }
}
