using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http.HttpResults;
using Photos.Application.Likes;
using Photos.Application.Suggestions;
using Photos.Domain.Suggestions;

namespace Photos.Api.Endpoints;

/// <summary>
/// Visitantes:
///   POST /suggestions                 sugere uma música  (corpo: { "visitor", "trackId" })
///   GET  /suggestions/mine?visitor=  músicas que este navegador já sugeriu, com o status
///   POST /suggestions/notices         avisos de músicas aprovadas que ele sugeriu (corpo: { "visitor" })
/// Curadoria (cabeçalho X-Curadoria-Key; a chave é a variável ADMIN_KEY do Render):
///   GET  /curadoria/suggestions?status=pending|approved|rejected
///   POST /curadoria/suggestions/{trackId}/approve | /reject
/// </summary>
public static class SuggestionEndpoints
{
    public sealed record SuggestRequest(Guid Visitor, long TrackId);
    public sealed record NoticesRequest(Guid Visitor);
    public sealed record SuggestResponse(bool Already);

    public static IEndpointRouteBuilder MapSuggestionEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/suggestions", Suggest).RequireRateLimiting(RateLimits.Suggestions);
        app.MapGet("/suggestions/mine", Mine).RequireRateLimiting(RateLimits.Likes);
        app.MapPost("/suggestions/notices", Notices).RequireRateLimiting(RateLimits.Likes);

        var admin = app.MapGroup("/curadoria/suggestions")
            .AddEndpointFilter(RequireAdminKey)
            .RequireRateLimiting(RateLimits.Admin);
        admin.MapGet("", List);
        admin.MapPost("/{trackId:long}/approve", (long trackId, SuggestionService s, CancellationToken ct) =>
            Decide(trackId, true, s, ct));
        admin.MapPost("/{trackId:long}/reject", (long trackId, SuggestionService s, CancellationToken ct) =>
            Decide(trackId, false, s, ct));
        return app;
    }

    private static async Task<Results<Ok<SuggestResponse>, BadRequest<string>, NotFound<string>, StatusCodeHttpResult>> Suggest(
        SuggestRequest body, HttpContext http, SuggestionService suggestions, CancellationToken ct)
    {
        if (body.Visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        if (body.TrackId <= 0) return TypedResults.BadRequest("música inválida");
        var result = await suggestions.SuggestAsync(body.TrackId, new Liker(body.Visitor, ClientIp.From(http)), ct);
        return result switch
        {
            SuggestResult.Sent => TypedResults.Ok(new SuggestResponse(false)),
            SuggestResult.AlreadySent => TypedResults.Ok(new SuggestResponse(true)),
            SuggestResult.NotFound => TypedResults.NotFound("música não encontrada na Apple Music"),
            _ => TypedResults.StatusCode(StatusCodes.Status429TooManyRequests),
        };
    }

    private static async Task<Results<Ok<IReadOnlyList<MySuggestion>>, BadRequest<string>>> Mine(
        Guid? visitor, SuggestionService suggestions, CancellationToken ct)
    {
        if (visitor is null || visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        return TypedResults.Ok(await suggestions.MineAsync(visitor.Value, ct));
    }

    private static async Task<Results<Ok<IReadOnlyList<ApprovedNotice>>, BadRequest<string>>> Notices(
        NoticesRequest body, HttpContext http, SuggestionService suggestions, CancellationToken ct)
    {
        if (body.Visitor == Guid.Empty) return TypedResults.BadRequest("visitor inválido");
        var who = new Liker(body.Visitor, ClientIp.From(http));
        return TypedResults.Ok(await suggestions.TakeApprovedNoticesAsync(who, ct));
    }

    private static async Task<Results<Ok<IReadOnlyList<SuggestionView>>, BadRequest<string>>> List(
        string? status, SuggestionService suggestions, CancellationToken ct)
    {
        status ??= SuggestionStatus.Pending;
        if (!SuggestionStatus.IsValid(status)) return TypedResults.BadRequest("status inválido");
        return TypedResults.Ok(await suggestions.ListAsync(status, ct));
    }

    private static async Task<Results<NoContent, NotFound>> Decide(
        long trackId, bool approve, SuggestionService suggestions, CancellationToken ct) =>
        await suggestions.DecideAsync(trackId, approve, ct) ? TypedResults.NoContent() : TypedResults.NotFound();

    /// <summary>Só passa com a chave de admin (ADMIN_KEY, variável secreta no Render).</summary>
    internal static async ValueTask<object?> RequireAdminKey(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var expected = http.RequestServices.GetRequiredService<IConfiguration>()["ADMIN_KEY"];
        if (string.IsNullOrWhiteSpace(expected) || expected.Length < 16)
            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable); // admin desligado
        var given = http.Request.Headers["X-Curadoria-Key"].ToString();
        var ok = CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(given)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
        return ok ? await next(context) : Results.Unauthorized();
    }
}
