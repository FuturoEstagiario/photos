using Microsoft.EntityFrameworkCore;
using Photos.Application.Gallery;
using Photos.Domain.Gallery;

namespace Photos.Infrastructure.Persistence;

public sealed class GalleryStore(PhotosDbContext db) : IGalleryStore
{
    public async Task<IReadOnlyList<GalleryPhoto>> ListAsync(CancellationToken ct) =>
        await db.GalleryPhotos
            .OrderBy(p => p.Position)
            .ThenByDescending(p => p.CreatedAt)
            .ToListAsync(ct);

    public Task<GalleryPhoto?> FindAsync(string id, CancellationToken ct) =>
        db.GalleryPhotos.FirstOrDefaultAsync(p => p.Id == id, ct);

    public async Task<int> FirstPositionAsync(CancellationToken ct) =>
        await db.GalleryPhotos.MinAsync(p => (int?)p.Position, ct) ?? 0;

    public async Task<int> LastPositionAsync(CancellationToken ct) =>
        await db.GalleryPhotos.MaxAsync(p => (int?)p.Position, ct) ?? -1;

    public async Task AddAsync(GalleryPhoto photo, CancellationToken ct)
    {
        db.GalleryPhotos.Add(photo);
        await db.SaveChangesAsync(ct);
    }

    public async Task RemoveAsync(GalleryPhoto photo, CancellationToken ct)
    {
        db.GalleryPhotos.Remove(photo);
        await db.SaveChangesAsync(ct);
    }

    public Task SaveAsync(CancellationToken ct) => db.SaveChangesAsync(ct);
}
