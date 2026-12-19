export const VERSAO_SCHEMA = 1
const aplicativo = 0x50494155

const migracoes = [
  `
    CREATE TABLE migracoes_schema (
      versao INTEGER PRIMARY KEY,
      aplicada_em TEXT NOT NULL
    ) STRICT;

    CREATE TABLE observacoes (
      sequencia INTEGER PRIMARY KEY,
      identidade TEXT NOT NULL UNIQUE CHECK(length(identidade) > 0),
      canal TEXT NOT NULL CHECK(canal IN ('pagina', 'jornada')),
      servico_id TEXT NOT NULL CHECK(length(servico_id) > 0),
      observado_ms INTEGER,
      attempt_id TEXT UNIQUE,
      round_id TEXT,
      http_status INTEGER CHECK(http_status BETWEEN 100 AND 599),
      leitura_legada INTEGER NOT NULL CHECK(leitura_legada IN (0, 1)),
      resultado_jornada TEXT CHECK(resultado_jornada IN
        ('sucesso', 'falha_servico', 'bloqueio_monitor', 'mudanca_interface', 'inconclusiva')),
      registro TEXT NOT NULL CHECK(json_valid(registro) AND json_type(registro) = 'object'),
      UNIQUE(identidade, canal, servico_id),
      CHECK((canal = 'pagina' AND resultado_jornada IS NULL) OR
        (canal = 'jornada' AND attempt_id IS NULL AND round_id IS NULL
          AND http_status IS NULL AND leitura_legada = 0))
    ) STRICT;
    CREATE INDEX observacoes_por_servico ON observacoes(canal, servico_id, observado_ms DESC, sequencia DESC);
    CREATE INDEX respostas_http ON observacoes(servico_id, observado_ms DESC, sequencia DESC)
      WHERE canal = 'pagina' AND http_status IS NOT NULL;
    CREATE INDEX leituras_legadas ON observacoes(servico_id, observado_ms DESC, sequencia DESC)
      WHERE canal = 'pagina' AND leitura_legada = 1;
    CREATE INDEX tentativas_por_rodada ON observacoes(round_id) WHERE round_id IS NOT NULL;
    CREATE VIEW tentativas_http AS SELECT * FROM observacoes WHERE canal = 'pagina';
    CREATE VIEW execucoes_jornada AS SELECT * FROM observacoes WHERE canal = 'jornada';

    CREATE TABLE origens_observacao (
      fonte TEXT NOT NULL CHECK(length(fonte) > 0),
      sha256 TEXT NOT NULL CHECK(length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
      posicao TEXT NOT NULL CHECK(length(posicao) > 0),
      observacao_id TEXT NOT NULL REFERENCES observacoes(identidade),
      PRIMARY KEY(fonte, sha256, posicao)
    ) STRICT;
    CREATE INDEX origens_por_observacao ON origens_observacao(observacao_id);

    CREATE TABLE incidentes (
      chave TEXT PRIMARY KEY CHECK(length(chave) > 0),
      canal TEXT NOT NULL CHECK(canal IN ('pagina', 'jornada')),
      servico_id TEXT NOT NULL CHECK(length(servico_id) > 0),
      UNIQUE(chave, canal, servico_id)
    ) STRICT;
    CREATE INDEX incidentes_por_servico ON incidentes(canal, servico_id);

    CREATE TABLE transicoes_incidente (
      sequencia INTEGER PRIMARY KEY,
      identidade TEXT NOT NULL UNIQUE CHECK(length(identidade) > 0),
      incidente_id TEXT NOT NULL,
      observacao_id TEXT NOT NULL,
      canal TEXT NOT NULL,
      servico_id TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK(tipo IN ('aberto', 'confirmado', 'atualizado', 'recuperado', 'substituido')),
      ocorrido_ms INTEGER,
      estado TEXT NOT NULL CHECK(estado IN ('aberto', 'recuperado', 'substituido')),
      registro TEXT NOT NULL CHECK(json_valid(registro) AND json_type(registro) = 'object'),
      FOREIGN KEY(incidente_id, canal, servico_id) REFERENCES incidentes(chave, canal, servico_id),
      FOREIGN KEY(observacao_id, canal, servico_id) REFERENCES observacoes(identidade, canal, servico_id),
      UNIQUE(incidente_id, observacao_id, tipo),
      CHECK(canal = 'jornada' OR estado <> 'substituido'),
      CHECK((tipo IN ('aberto', 'confirmado', 'atualizado') AND estado = 'aberto') OR
        (tipo IN ('recuperado', 'substituido') AND estado = tipo))
    ) STRICT;
    CREATE INDEX transicoes_por_incidente ON transicoes_incidente(incidente_id, sequencia DESC);
    CREATE INDEX transicoes_por_observacao ON transicoes_incidente(observacao_id);
  `,
]

export function migrarSchema(db, conferirPrazo) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const id = db.prepare('PRAGMA application_id').get().application_id
    const versao = db.prepare('PRAGMA user_version').get().user_version
    if (id !== aplicativo && (id !== 0 || versao !== 0 ||
      db.prepare("SELECT 1 FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' LIMIT 1").get())) {
      throw Object.assign(new Error('Arquivo SQLite pertence a outra aplicação.'), { code: 'BANCO_INCOMPATIVEL' })
    }
    if (versao > VERSAO_SCHEMA || (id === aplicativo && versao < 1)) {
      throw Object.assign(new Error('Versão de schema incompatível.'), { code: 'SCHEMA_INCOMPATIVEL' })
    }
    if (versao > 0) {
      const registradas = db.prepare('SELECT versao FROM migracoes_schema ORDER BY versao').all()
      if (registradas.length !== versao || registradas.some((item, i) => item.versao !== i + 1)) {
        throw Object.assign(new Error('Histórico de migrações inconsistente.'), { code: 'SCHEMA_INCOMPATIVEL' })
      }
    }
    for (let i = versao; i < migracoes.length; i++) {
      db.exec(migracoes[i])
      db.prepare('INSERT INTO migracoes_schema VALUES (?, ?)').run(i + 1, new Date().toISOString())
      db.exec(`PRAGMA application_id = ${aplicativo}; PRAGMA user_version = ${i + 1}`)
    }
    conferirPrazo()
    db.exec('COMMIT')
  } catch (erro) {
    try { db.exec('ROLLBACK') } catch { /* SQLite pode já ter revertido a transação. */ }
    throw erro
  }
}
