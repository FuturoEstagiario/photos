using Microsoft.AspNetCore.Http.HttpResults;
using Photos.Application.Likes;
using Photos.Domain.Likes;

namespace Photos.Api.Endpoints;

/// <summary>
/// GET    /likes?visitor={id}             total de cada foto e quais este navegador curtiu
/// PUT    /photos/{photoId}/like          curte   (corpo: { "visitor": "{id}" })
/// DELETE /photos/{photoId}/like?visitor= descurte
/// </summary>
public static class LikeEndpoints
{
    public sealed record LikeRequest(Guid Visitor);

    public static IEndpointRouteBuilder MapLikeEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/likes", GetAll).WithName("GetLikes");

        var photo = app.MapGroup("/photos/{photoId}/like").RequireRateLimiting(RateLimits.Likes);
        photo.MapPut("", Like).WithName("LikePhoto");
        photo.MapDelete("", Unlike).WithName("UnlikePhoto");
        return app;
    }

    private static async Task<Results<Ok<IReadOnlyList<PhotoLikes>>, BadRequest<string>>> GetAll(
        Guid? visitor, LikeService likes, CancellationToken ct)
    {
        if (visitor is null || visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        return TypedResults.Ok(await likes.GetAllAsync(visitor.Value, ct));
    }

    private static async Task<Results<Ok<PhotoLikes>, BadRequest<string>>> Like(
        string photoId, LikeRequest body, HttpContext http, LikeService likes, CancellationToken ct)
    {
        if (!PhotoIds.IsValid(photoId)) return TypedResults.BadRequest("foto inválida");
        if (body.Visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        var liker = new Liker(body.Visitor, http.Connection.RemoteIpAddress);
        return TypedResults.Ok(await likes.LikeAsync(photoId, liker, ct));
    }

    private static async Task<Results<Ok<PhotoLikes>, BadRequest<string>>> Unlike(
        string photoId, Guid? visitor, LikeService likes, CancellationToken ct)
    {
        if (!PhotoIds.IsValid(photoId)) return TypedResults.BadRequest("foto inválida");
        if (visitor is null || visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        return TypedResults.Ok(await likes.UnlikeAsync(photoId, visitor.Value, ct));
    }
}
