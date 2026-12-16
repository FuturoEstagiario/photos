using Photos.Application.Likes;
using Photos.Domain.Suggestions;

namespace Photos.Application.Suggestions;

/// <summary>
/// Sugestões de música:
/// - qualquer visitante sugere uma música do catálogo da Apple; se ela já foi
///   sugerida, só soma +1 no contador (uma vez por pessoa), sem consultar a Apple;
/// - até 100 sugestões por pessoa (navegador ou IPv4) a cada 24 h;
/// - o Bruno aprova ou recusa na página de admin;
/// - quem sugeriu uma música aprovada recebe um aviso na próxima visita.
/// </summary>
public sealed class SuggestionService(
    ISuggestionStore store,
    ISongCatalog catalog,
    IIpHasher hasher,
    TimeProvider clock)
{
    public const int DailyLimit = 100;

    public async Task<SuggestResult> SuggestAsync(long trackId, Liker who, CancellationToken ct)
    {
        var (ipv4, ipv6) = LikeService.Split(who.Ip);
        var ipv4Hash = ipv4 is null ? null : hasher.Hash(ipv4);
        var ipv6Hash = ipv6 is null ? null : hasher.Hash(ipv6);

        var since = clock.GetUtcNow().AddDays(-1);
        if (await store.CountRecentAsync(who.VisitorId, ipv4Hash, since, ct) >= DailyLimit)
            return SuggestResult.DailyLimit;

        SongInfo? song = null;
        if (!await store.ExistsAsync(trackId, ct))
        {
            song = await catalog.FindAsync(trackId, ct);
            if (song is null) return SuggestResult.NotFound;
        }

        return await store.AddAsync(
                song, trackId, who.VisitorId, ipv4Hash, ipv6Hash, ipv4?.ToString(), ipv6?.ToString(), ct)
            ? SuggestResult.Sent
            : SuggestResult.AlreadySent;
    }

    public Task<IReadOnlyList<ApprovedNotice>> TakeApprovedNoticesAsync(Liker who, CancellationToken ct)
    {
        var (ipv4, _) = LikeService.Split(who.Ip);
        return store.TakeApprovedNoticesAsync(who.VisitorId, ipv4 is null ? null : hasher.Hash(ipv4), ct);
    }

    public Task<IReadOnlyList<MySuggestion>> MineAsync(Guid visitorId, CancellationToken ct) =>
        store.MineAsync(visitorId, ct);

    public Task<IReadOnlyList<SuggestionView>> ListAsync(string status, CancellationToken ct) =>
        store.ListAsync(status, ct);

    public Task<bool> DecideAsync(long trackId, bool approve, CancellationToken ct) =>
        store.SetStatusAsync(trackId, approve ? SuggestionStatus.Approved : SuggestionStatus.Rejected, ct);
}
