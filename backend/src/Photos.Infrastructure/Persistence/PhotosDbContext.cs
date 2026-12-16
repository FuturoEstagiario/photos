using Microsoft.EntityFrameworkCore;
using Photos.Domain.Likes;

namespace Photos.Infrastructure.Persistence;

/// <summary>Banco Postgres no Neon. O esquema fica em backend/db/*.sql.</summary>
public sealed class PhotosDbContext(DbContextOptions<PhotosDbContext> options) : DbContext(options)
{
    public DbSet<PhotoLike> PhotoLikes => Set<PhotoLike>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var like = modelBuilder.Entity<PhotoLike>();
        like.ToTable("photo_likes");
        like.HasKey(x => x.Id);
        like.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        like.Property(x => x.PhotoId).HasColumnName("photo_id").HasMaxLength(40);
        like.Property(x => x.VisitorId).HasColumnName("visitor_id");
        like.Property(x => x.Ipv4Hash).HasColumnName("ipv4_hash");
        like.Property(x => x.Ipv6Hash).HasColumnName("ipv6_hash");
        like.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
    }
}
