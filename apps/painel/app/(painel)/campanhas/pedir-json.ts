export async function pedirJson(url: string, corpo?: unknown): Promise<Record<string, unknown>> {
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: corpo === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Tente de novo.');
  }
  const dados = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    const erros = Array.isArray(dados.erros)
      ? dados.erros.filter((item): item is string => typeof item === 'string')
      : [];
    const primeiro = erros[0];
    throw new Error(
      typeof dados.erro === 'string'
        ? dados.erro
        : (primeiro ?? `Não foi possível concluir (HTTP ${resposta.status}).`),
    );
  }
  return dados;
}
