-- Fotos enviadas pela página escondida. Os arquivos ficam no armazenamento do
-- Neon (bucket "photos"); aqui ficam os dados e os caminhos de cada versão.
CREATE TABLE IF NOT EXISTS gallery_photos (
  id              varchar(60) PRIMARY KEY,
  caption         text NOT NULL DEFAULT '',
  alt             text NOT NULL DEFAULT '',
  width           int NOT NULL,
  height          int NOT NULL,
  position        int NOT NULL DEFAULT 0,
  image_key       text NOT NULL,
  thumb_key       text NOT NULL,
  wall_key        text NOT NULL,
  blur_bg_key     text NOT NULL,
  blur_amb_key    text NOT NULL,
  -- dados da câmera (lidos do arquivo original; o GPS não é guardado)
  camera          text,
  lens            text,
  focal_length    double precision,
  focal_length_35 int,
  aperture        double precision,
  exposure        text,
  iso             int,
  taken_at        text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gallery_photos_position ON gallery_photos (position);
