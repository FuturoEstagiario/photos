-- IP de quem sugeriu, para a página da chave mostrar (antes só havia o hash).
-- Sugestões feitas antes desta mudança ficam com os dois vazios.
ALTER TABLE song_suggestion_votes
  ADD COLUMN IF NOT EXISTS ipv4 text,
  ADD COLUMN IF NOT EXISTS ipv6 text;
