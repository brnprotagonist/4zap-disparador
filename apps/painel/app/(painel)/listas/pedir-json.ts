export async function pedirJson(url: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const resposta = await fetch(url, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
  const dados = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    const erros = Array.isArray(dados.erros) ? dados.erros : [];
    const primeiroErro = erros.find((item): item is string => typeof item === 'string');
    throw new Error(
      typeof dados.erro === 'string' ? dados.erro : (primeiroErro ?? `HTTP ${resposta.status}`),
    );
  }
  return dados;
}
