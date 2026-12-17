using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Photos.Application.Gallery;
using Photos.Application.Likes;
using Photos.Application.Suggestions;
using Photos.Infrastructure.Catalog;
using Photos.Infrastructure.Imaging;
using Photos.Infrastructure.Places;
using Photos.Infrastructure.Storage;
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

        // Fotos enviadas pela página escondida
        services.AddScoped<IGalleryStore, GalleryStore>();
        services.AddSingleton<IImageProcessor, ImageSharpProcessor>();
        // o ImageSharp guarda pouca memória de reserva (o servidor gratuito tem 512 MB)
        SixLabors.ImageSharp.Configuration.Default.MemoryAllocator =
            SixLabors.ImageSharp.Memory.MemoryAllocator.Create(
                new SixLabors.ImageSharp.Memory.MemoryAllocatorOptions { MaximumPoolSizeMegabytes = 16 });
        services.AddHttpClient<IPlaceLookup, NominatimPlaceLookup>(client =>
        {
            client.Timeout = TimeSpan.FromSeconds(6);
            // o Nominatim pede que cada site se identifique
            client.DefaultRequestHeaders.UserAgent.ParseAdd("photos-site/1.0 (github.com/FuturoEstagiario/photos)");
        });
        AddMediaStorage(services, configuration);

        var secret = configuration["IP_HASH_SECRET"];
        if (string.IsNullOrWhiteSpace(secret) || secret.Length < 32)
            throw new InvalidOperationException("Defina IP_HASH_SECRET com pelo menos 32 caracteres aleatórios.");
        services.AddSingleton<IIpHasher>(new HmacIpHasher(Encoding.UTF8.GetBytes(secret)));
        return services;
    }

    /// <summary>
    /// Armazenamento das fotos: STORAGE_ENDPOINT, STORAGE_REGION, STORAGE_BUCKET,
    /// STORAGE_ACCESS_KEY_ID e STORAGE_SECRET_ACCESS_KEY (secretas, no Render).
    /// Sem elas a API sobe normalmente; só enviar foto responde que falta configurar.
    /// </summary>
    private static void AddMediaStorage(IServiceCollection services, IConfiguration configuration)
    {
        var endpoint = configuration["STORAGE_ENDPOINT"];
        var keyId = configuration["STORAGE_ACCESS_KEY_ID"];
        var secret = configuration["STORAGE_SECRET_ACCESS_KEY"];
        if (string.IsNullOrWhiteSpace(endpoint) || string.IsNullOrWhiteSpace(keyId) || string.IsNullOrWhiteSpace(secret))
        {
            services.AddSingleton<IMediaStorage, MissingMediaStorage>();
            return;
        }
        var client = S3MediaStorage.CreateClient(
            endpoint, configuration["STORAGE_REGION"] ?? "us-east-1", keyId, secret);
        services.AddSingleton<IMediaStorage>(new S3MediaStorage(client, configuration["STORAGE_BUCKET"] ?? "photos"));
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
