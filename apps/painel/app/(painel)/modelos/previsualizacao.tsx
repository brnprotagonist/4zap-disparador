'use client';

/** Prévia simples de como o Modelo chega no celular (foto + legenda + balões extras). */
export function PrevisualizacaoModelo({
  imagemUrl,
  legenda,
  balao2,
  balao3,
}: {
  imagemUrl: string;
  legenda: string;
  balao2: string;
  balao3: string;
}) {
  const urlLimpa = imagemUrl.trim();
  const baloes = [
    { rotulo: '1º balão', texto: legenda.trim(), foto: urlLimpa.length > 0 },
    ...(balao2.trim().length > 0
      ? [{ rotulo: '2º balão', texto: balao2.trim(), foto: false }]
      : []),
    ...(balao3.trim().length > 0
      ? [{ rotulo: '3º balão', texto: balao3.trim(), foto: false }]
      : []),
  ];

  return (
    <section aria-label="Prévia no celular">
      <h2>Prévia — como chega no celular</h2>
      <div
        data-testid="previa-celular"
        style={{
          border: '2px solid #555',
          borderRadius: 24,
          maxWidth: 320,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          background: '#ece5dd',
        }}
      >
        <p style={{ margin: 0, fontWeight: 'bold' }}>WhatsApp</p>
        {baloes.map((balao) => (
          <article
            key={balao.rotulo}
            style={{ background: '#dcf8c6', borderRadius: 8, padding: 8 }}
          >
            <p style={{ margin: '0 0 4px', fontSize: 12 }}>{balao.rotulo}</p>
            {balao.foto ? (
              // eslint-disable-next-line @next/next/no-img-element -- prévia simples com URL informada pelo usuário
              <img
                src={urlLimpa}
                alt="Foto do cabeçalho do modelo"
                style={{ width: '100%', borderRadius: 8, display: 'block' }}
              />
            ) : null}
            <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>
              {balao.texto.length > 0 ? balao.texto : 'Texto do balão aparece aqui.'}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
