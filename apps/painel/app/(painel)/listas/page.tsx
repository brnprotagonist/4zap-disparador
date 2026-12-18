import FormularioListas from './formulario-listas';

export default function PaginaListas() {
  return (
    <>
      <h1>Listas</h1>
      <p>
        Importe uma planilha CSV, confira a prévia e as linhas recusadas, e veja a lista limpa com
        quantos saíram por cada regra.
      </p>
      <FormularioListas />
    </>
  );
}
