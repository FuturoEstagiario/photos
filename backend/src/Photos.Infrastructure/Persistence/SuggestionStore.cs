using Microsoft.EntityFrameworkCore;
using Photos.Application.Suggestions;
using Photos.Domain.Suggestions;

namespace Photos.Infrastructure.Persistence;

public sealed class SuggestionStore(PhotosDbContext db) : ISuggestionStore
{
    public Task<bool> ExistsAsync(long trackId, CancellationToken ct) =>
        db.SongSuggestions.AnyAsync(x => x.TrackId == trackId, ct);

    public Task<int> CountRecentAsync(Guid visitorId, string? ipv4Hash, DateTimeOffset since, CancellationToken ct) =>
        db.SongSuggestionVotes.CountAsync(
            x => x.CreatedAt >= since && (x.VisitorId == visitorId || (ipv4Hash != null && x.Ipv4Hash == ipv4Hash)),
            ct);

    public async Task<bool> AddAsync(
        SongInfo? song,
        long trackId,
        Guid visitorId,
        string? ipv4Hash,
        string? ipv6Hash,
        string? ipv4,
        string? ipv6,
        CancellationToken ct)
    {
        if (song is not null)
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                INSERT INTO song_suggestions
                  (track_id, track_name, artist_name, artwork_url, preview_url, track_view_url, explicit)
                VALUES
                  ({song.TrackId}, {song.TrackName}, {song.ArtistName}, {song.ArtworkUrl},
                   {song.PreviewUrl}, {song.TrackViewUrl}, {song.Explicit})
                ON CONFLICT (track_id) DO NOTHING
                """,
                ct);
        }

        // A mesma pessoa sugerindo de novo não soma no contador.
        var inserted = await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO song_suggestion_votes (track_id, visitor_id, ipv4_hash, ipv6_hash, ipv4, ipv6)
            VALUES ({trackId}, {visitorId}, {ipv4Hash}, {ipv6Hash}, {ipv4}, {ipv6})
            ON CONFLICT (track_id, visitor_id) DO NOTHING
            """,
            ct);
        return inserted > 0;
    }

    public async Task<IReadOnlyList<MySuggestion>> MineAsync(Guid visitorId, CancellationToken ct)
    {
        var rows = await (
                from v in db.SongSuggestionVotes
                join s in db.SongSuggestions on v.TrackId equals s.TrackId
                where v.VisitorId == visitorId
                orderby v.CreatedAt descending
                select new { v.TrackId, s.Status })
            .Take(500)
            .ToListAsync(ct);
        return rows.Select(x => new MySuggestion(x.TrackId, x.Status)).ToList();
    }

    public async Task<IReadOnlyList<ApprovedNotice>> TakeApprovedNoticesAsync(
        Guid visitorId, string? ipv4Hash, CancellationToken ct)
    {
        var pending =
            from v in db.SongSuggestionVotes
            join s in db.SongSuggestions on v.TrackId equals s.TrackId
            where s.Status == SuggestionStatus.Approved
                  && v.NotifiedAt == null
                  && (v.VisitorId == visitorId || (ipv4Hash != null && v.Ipv4Hash == ipv4Hash))
            select new { v.TrackId, v.VisitorId, s.TrackName, s.ArtistName, s.ArtworkUrl };
        var rows = await pending.ToListAsync(ct);
        if (rows.Count == 0) return [];

        var trackIds = rows.Select(x => x.TrackId).Distinct().ToList();
        var visitorIds = rows.Select(x => x.VisitorId).Distinct().ToList();
        await db.SongSuggestionVotes
            .Where(v => trackIds.Contains(v.TrackId) && visitorIds.Contains(v.VisitorId) && v.NotifiedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(v => v.NotifiedAt, DateTimeOffset.UtcNow), ct);

        return rows
            .DistinctBy(x => x.TrackId)
            .Select(x => new ApprovedNotice(x.TrackId, x.TrackName, x.ArtistName, x.ArtworkUrl))
            .ToList();
    }

    public async Task<IReadOnlyList<SuggestionView>> ListAsync(string status, CancellationToken ct)
    {
        var rows = await db.SongSuggestions
            .Where(s => s.Status == status)
            .Select(s => new
            {
                Song = s,
                Votes = db.SongSuggestionVotes.Count(v => v.TrackId == s.TrackId),
            })
            .OrderByDescending(x => x.Votes)
            .ThenByDescending(x => x.Song.CreatedAt)
            .Take(500)
            .ToListAsync(ct);

        // quem sugeriu cada uma (mais recentes primeiro)
        var trackIds = rows.Select(x => x.Song.TrackId).ToList();
        var voters = (await db.SongSuggestionVotes
                .Where(v => trackIds.Contains(v.TrackId))
                .OrderByDescending(v => v.CreatedAt)
                .Select(v => new { v.TrackId, v.CreatedAt, v.Ipv4, v.Ipv6 })
                .ToListAsync(ct))
            .ToLookup(v => v.TrackId, v => new SuggestionVoter(v.CreatedAt, v.Ipv4, v.Ipv6));

        return rows
            .Select(x => new SuggestionView(
                x.Song.TrackId, x.Song.TrackName, x.Song.ArtistName, x.Song.ArtworkUrl, x.Song.PreviewUrl,
                x.Song.TrackViewUrl, x.Song.Explicit, x.Song.Status, x.Votes, x.Song.CreatedAt, x.Song.DecidedAt,
                voters[x.Song.TrackId].ToList()))
            .ToList();
    }

    public async Task<bool> SetStatusAsync(long trackId, string status, CancellationToken ct)
    {
        var found = await db.SongSuggestions
            .Where(s => s.TrackId == trackId)
            .ExecuteUpdateAsync(set => set
                .SetProperty(s => s.Status, status)
                .SetProperty(s => s.DecidedAt, DateTimeOffset.UtcNow), ct) > 0;
        // Decidida: o IP completo de quem sugeriu não é mais necessário.
        if (found && status != SuggestionStatus.Pending)
            await db.SongSuggestionVotes
                .Where(v => v.TrackId == trackId && (v.Ipv4 != null || v.Ipv6 != null))
                .ExecuteUpdateAsync(set => set
                    .SetProperty(v => v.Ipv4, (string?)null)
                    .SetProperty(v => v.Ipv6, (string?)null), ct);
        return found;
    }

    public async Task<int> ForgetIpsAsync(DateTimeOffset before, CancellationToken ct)
    {
        var decided = await db.SongSuggestionVotes
            .Where(v => (v.Ipv4 != null || v.Ipv6 != null)
                        && (v.CreatedAt < before
                            || db.SongSuggestions.Any(s =>
                                s.TrackId == v.TrackId && s.Status != SuggestionStatus.Pending)))
            .ExecuteUpdateAsync(set => set
                .SetProperty(v => v.Ipv4, (string?)null)
                .SetProperty(v => v.Ipv6, (string?)null), ct);
        var hashes = await db.SongSuggestionVotes
            .Where(v => v.CreatedAt < before && (v.Ipv4Hash != null || v.Ipv6Hash != null))
            .ExecuteUpdateAsync(set => set
                .SetProperty(v => v.Ipv4Hash, (string?)null)
                .SetProperty(v => v.Ipv6Hash, (string?)null), ct);
        return decided + hashes;
    }
}
