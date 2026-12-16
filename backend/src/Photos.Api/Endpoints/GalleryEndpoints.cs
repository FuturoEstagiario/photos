using Microsoft.AspNetCore.Mvc;
using Photos.Application.Gallery;

namespace Photos.Api.Endpoints;

/// <summary>
/// Fotos, pela página escondida (cabeçalho X-Curadoria-Key):
///   GET    /curadoria/photos          lista, na ordem do site
///   POST   /curadoria/photos          envia uma foto (formulário: file, caption?, alt?)
///   PATCH  /curadoria/photos/{id}     muda legenda e descrição
///   PUT    /curadoria/photos/order    nova ordem { ids: [...] }
///   DELETE /curadoria/photos/{id}     apaga a foto e os arquivos
/// O site não chama nada disto: ele lê photos.json direto do armazenamento.
/// </summary>
public static class GalleryEndpoints
{
    /// <summary>Foto original de celular cabe folgado (um iPhone dá 3–8 MB por foto).</summary>
    private const long MaxUpload = 40 * 1024 * 1024;

    public sealed record DescribeRequest(string? Caption, string? Alt);
    public sealed record OrderRequest(string[]? Ids);

    public static IEndpointRouteBuilder MapGalleryEndpoints(this IEndpointRouteBuilder app)
    {
        var photos = app.MapGroup("/curadoria/photos")
            .AddEndpointFilter(SuggestionEndpoints.RequireAdminKey)
            .RequireRateLimiting(RateLimits.Admin);
        photos.MapGet("", (GalleryService gallery, CancellationToken ct) => gallery.ListAsync(ct));
        photos.MapPost("", Upload).WithMetadata(new RequestSizeLimitAttribute(MaxUpload));
        photos.MapPatch("/{id}", Describe);
        photos.MapPut("/order", Reorder);
        photos.MapDelete("/{id}", Delete);
        return app;
    }

    private static async Task<IResult> Upload(HttpRequest request, GalleryService gallery, CancellationToken ct)
    {
        if (!request.HasFormContentType) return Results.BadRequest("Envie a foto num formulário (multipart).");
        var form = await request.ReadFormAsync(ct);
        var file = form.Files.GetFile("file");
        if (file is null || file.Length == 0) return Results.BadRequest("Faltou a foto.");

        try
        {
            await using var stream = file.OpenReadStream();
            var photo = await gallery.UploadAsync(stream, form["caption"].ToString(), form["alt"].ToString(), ct);
            return Results.Ok(photo);
        }
        catch (UnsupportedImageException)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status415UnsupportedMediaType,
                detail: "Formato não suportado. Envie JPEG, PNG ou WebP (HEIC não: no iPhone, envie pelo Safari, que já converte).");
        }
        catch (MediaNotConfiguredException)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                detail: "Armazenamento de fotos não configurado no servidor.");
        }
    }

    private static async Task<IResult> Describe(
        string id, DescribeRequest body, GalleryService gallery, CancellationToken ct) =>
        await gallery.DescribeAsync(id, body.Caption, body.Alt, ct) is { } photo
            ? Results.Ok(photo)
            : Results.NotFound();

    private static async Task<IResult> Reorder(OrderRequest body, GalleryService gallery, CancellationToken ct)
    {
        if (body.Ids is not { Length: > 0 }) return Results.BadRequest("Faltou a ordem.");
        await gallery.ReorderAsync(body.Ids, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Delete(string id, GalleryService gallery, CancellationToken ct) =>
        await gallery.DeleteAsync(id, ct) ? Results.NoContent() : Results.NotFound();
}
