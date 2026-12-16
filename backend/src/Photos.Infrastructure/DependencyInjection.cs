using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Photos.Application.Likes;
using Photos.Application.Suggestions;
using Photos.Infrastructure.Catalog;
using Photos.Infrastructure.Persistence;
using Photos.Infrastructure.Security;

namespace Photos.Infrastructure;

public static class DependencyInjection
{
    /// <summary>
    /// Banco (DATABASE_URL, no formato postgres://usuario:senha@host/banco) e o
    /// segredo do resumo de IP (IP_HASH_SECRET). Os dois vêm de variáveis de
    /// ambiente secretas, nunca do código.
    /// </summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var databaseUrl = configuration["DATABASE_URL"]
            ?? throw new InvalidOperationException("Defina a variável DATABASE_URL com o endereço do banco.");
        services.AddDbContext<PhotosDbContext>(options =>
            options.UseNpgsql(ToConnectionString(databaseUrl)));
        services.AddScoped<ILikeStore, LikeStore>();
        services.AddScoped<ISuggestionStore, SuggestionStore>();
        services.AddHttpClient<ISongCatalog, AppleSongCatalog>(client => client.Timeout = TimeSpan.FromSeconds(8));

        var secret = configuration["IP_HASH_SECRET"];
        if (string.IsNullOrWhiteSpace(secret) || secret.Length < 32)
            throw new InvalidOperationException("Defina IP_HASH_SECRET com pelo menos 32 caracteres aleatórios.");
        services.AddSingleton<IIpHasher>(new HmacIpHasher(Encoding.UTF8.GetBytes(secret)));
        return services;
    }

    /// <summary>Converte "postgres://usuario:senha@host:porta/banco?sslmode=require" para o formato do Npgsql.</summary>
    public static string ToConnectionString(string databaseUrl)
    {
        if (!databaseUrl.StartsWith("postgres://") && !databaseUrl.StartsWith("postgresql://"))
            return databaseUrl; // já está no formato Host=...;Username=...

        var uri = new Uri(databaseUrl);
        var userInfo = uri.UserInfo.Split(':', 2);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort || uri.Port <= 0 ? 5432 : uri.Port,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : null,
            SslMode = SslMode.Require,
        };
        return builder.ConnectionString;
    }
}
