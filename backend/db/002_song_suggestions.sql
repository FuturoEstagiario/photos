-- Sugestões de música dos visitantes.
-- Uma linha por música (track_id da Apple) em song_suggestions, com o status
-- que o Bruno decide na página de admin; e uma linha por pessoa que sugeriu em
-- song_suggestion_votes (o contador é o número de pessoas diferentes).

CREATE TABLE IF NOT EXISTS song_suggestions (
  track_id       bigint      PRIMARY KEY,           -- id da música na Apple
  track_name     text        NOT NULL,
  artist_name    text        NOT NULL,
  artwork_url    text,
  preview_url    text,
  track_view_url text,                              -- link da música no Apple Music
  explicit       boolean     NOT NULL DEFAULT false,
  status         varchar(10) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  decided_at     timestamptz
);

CREATE INDEX IF NOT EXISTS song_suggestions_status_idx ON song_suggestions (status, created_at);

CREATE TABLE IF NOT EXISTS song_suggestion_votes (
  track_id    bigint      NOT NULL REFERENCES song_suggestions (track_id) ON DELETE CASCADE,
  visitor_id  uuid        NOT NULL,
  ipv4_hash   text,
  ipv6_hash   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,                          -- quando o visitante viu o aviso de aprovada
  PRIMARY KEY (track_id, visitor_id)
);

CREATE INDEX IF NOT EXISTS song_suggestion_votes_visitor_idx ON song_suggestion_votes (visitor_id, created_at);
CREATE INDEX IF NOT EXISTS song_suggestion_votes_ipv4_idx ON song_suggestion_votes (ipv4_hash, created_at);
