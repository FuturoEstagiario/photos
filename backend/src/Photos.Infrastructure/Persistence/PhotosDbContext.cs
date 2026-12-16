using Microsoft.EntityFrameworkCore;
using Photos.Domain.Likes;
using Photos.Domain.Suggestions;

namespace Photos.Infrastructure.Persistence;

/// <summary>Banco Postgres no Neon. O esquema fica em backend/db/*.sql.</summary>
public sealed class PhotosDbContext(DbContextOptions<PhotosDbContext> options) : DbContext(options)
{
    public DbSet<PhotoLike> PhotoLikes => Set<PhotoLike>();
    public DbSet<SongSuggestion> SongSuggestions => Set<SongSuggestion>();
    public DbSet<SongSuggestionVote> SongSuggestionVotes => Set<SongSuggestionVote>();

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

        var song = modelBuilder.Entity<SongSuggestion>();
        song.ToTable("song_suggestions");
        song.HasKey(x => x.TrackId);
        song.Property(x => x.TrackId).HasColumnName("track_id").ValueGeneratedNever();
        song.Property(x => x.TrackName).HasColumnName("track_name");
        song.Property(x => x.ArtistName).HasColumnName("artist_name");
        song.Property(x => x.ArtworkUrl).HasColumnName("artwork_url");
        song.Property(x => x.PreviewUrl).HasColumnName("preview_url");
        song.Property(x => x.TrackViewUrl).HasColumnName("track_view_url");
        song.Property(x => x.Explicit).HasColumnName("explicit");
        song.Property(x => x.Status).HasColumnName("status").HasMaxLength(10);
        song.Property(x => x.CreatedAt).HasColumnName("created_at");
        song.Property(x => x.DecidedAt).HasColumnName("decided_at");

        var vote = modelBuilder.Entity<SongSuggestionVote>();
        vote.ToTable("song_suggestion_votes");
        vote.HasKey(x => new { x.TrackId, x.VisitorId });
        vote.Property(x => x.TrackId).HasColumnName("track_id");
        vote.Property(x => x.VisitorId).HasColumnName("visitor_id");
        vote.Property(x => x.Ipv4Hash).HasColumnName("ipv4_hash");
        vote.Property(x => x.Ipv6Hash).HasColumnName("ipv6_hash");
        vote.Property(x => x.Ipv4).HasColumnName("ipv4");
        vote.Property(x => x.Ipv6).HasColumnName("ipv6");
        vote.Property(x => x.CreatedAt).HasColumnName("created_at");
        vote.Property(x => x.NotifiedAt).HasColumnName("notified_at");
    }
}
