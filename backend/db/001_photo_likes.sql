-- Curtidas das fotos (Postgres no Neon).
-- Regra: a curtida só é recusada quando o mesmo navegador (visitor_id) e o
-- mesmo IPv4 (ipv4_hash) já curtiram a foto. Sem IPv4 (visita por IPv6), vale
-- só o navegador. O IPv6 fica guardado à parte (ipv6_hash) e não entra na regra.
-- IPs nunca são guardados puros: só o HMAC-SHA256 deles com um segredo da API.

CREATE TABLE IF NOT EXISTS photo_likes (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  photo_id   varchar(40) NOT NULL,
  visitor_id uuid        NOT NULL,
  ipv4_hash  text,
  ipv6_hash  text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS photo_likes_regra_ux
  ON photo_likes (photo_id, visitor_id, (coalesce(ipv4_hash, '')));

CREATE INDEX IF NOT EXISTS photo_likes_visitor_idx ON photo_likes (visitor_id);
