using Microsoft.EntityFrameworkCore;
using Photos.Application.Likes;

namespace Photos.Infrastructure.Persistence;

public sealed class LikeStore(PhotosDbContext db) : ILikeStore
{
    public Task AddAsync(
        string photoId,
        Guid visitorId,
        string? ipv4Hash,
        string? ipv6Hash,
        CancellationToken ct) =>
        // O índice único (foto, navegador, IPv4 ou '') faz a regra: repetir o
        // mesmo navegador com o mesmo IPv4 não grava de novo, sem erro.
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO photo_likes (photo_id, visitor_id, ipv4_hash, ipv6_hash)
            VALUES ({photoId}, {visitorId}, {ipv4Hash}, {ipv6Hash})
            ON CONFLICT (photo_id, visitor_id, (coalesce(ipv4_hash, ''))) DO NOTHING
            """,
            ct);

    public Task RemoveAsync(string photoId, Guid visitorId, CancellationToken ct) =>
        db.PhotoLikes
            .Where(x => x.PhotoId == photoId && x.VisitorId == visitorId)
            .ExecuteDeleteAsync(ct);

    public async Task<PhotoLikes> GetAsync(string photoId, Guid visitorId, CancellationToken ct)
    {
        var rows = db.PhotoLikes.Where(x => x.PhotoId == photoId);
        var count = await rows.CountAsync(ct);
        var liked = await rows.AnyAsync(x => x.VisitorId == visitorId, ct);
        return new PhotoLikes(photoId, count, liked);
    }

    public async Task<IReadOnlyList<PhotoLikes>> GetAllAsync(Guid visitorId, CancellationToken ct) =>
        await db.PhotoLikes
            .GroupBy(x => x.PhotoId)
            .Select(g => new PhotoLikes(g.Key, g.Count(), g.Count(x => x.VisitorId == visitorId) > 0))
            .ToListAsync(ct);
}
