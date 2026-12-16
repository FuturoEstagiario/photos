using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Photos.Application.Gallery;

namespace Photos.Infrastructure.Storage;

/// <summary>
/// Armazenamento S3 do Neon (bucket público para leitura). As credenciais vêm
/// das variáveis STORAGE_* no Render, nunca do código.
/// </summary>
public sealed class S3MediaStorage(IAmazonS3 s3, string bucket) : IMediaStorage
{
    public static IAmazonS3 CreateClient(string endpoint, string region, string accessKeyId, string secretAccessKey) =>
        new AmazonS3Client(
            new BasicAWSCredentials(accessKeyId, secretAccessKey),
            new AmazonS3Config
            {
                ServiceURL = endpoint,
                AuthenticationRegion = region,
                ForcePathStyle = true,
                // só manda checksum quando a operação exige (nem todo S3 compatível aceita os novos)
                RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
                ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            });

    public async Task PutAsync(string key, byte[] content, string contentType, string cacheControl, CancellationToken ct)
    {
        using var body = new MemoryStream(content);
        var request = new PutObjectRequest
        {
            BucketName = bucket,
            Key = key,
            InputStream = body,
            ContentType = contentType,
            UseChunkEncoding = false,
        };
        request.Headers.CacheControl = cacheControl;
        await s3.PutObjectAsync(request, ct);
    }

    public Task DeleteAsync(string key, CancellationToken ct) =>
        s3.DeleteObjectAsync(new DeleteObjectRequest { BucketName = bucket, Key = key }, ct);
}

/// <summary>Sem as variáveis STORAGE_*: a API sobe, mas enviar foto responde que falta configurar.</summary>
public sealed class MissingMediaStorage : IMediaStorage
{
    public Task PutAsync(string key, byte[] content, string contentType, string cacheControl, CancellationToken ct) =>
        throw new MediaNotConfiguredException();

    public Task DeleteAsync(string key, CancellationToken ct) => throw new MediaNotConfiguredException();
}
