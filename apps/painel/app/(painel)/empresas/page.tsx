import FormularioEmpresas from './formulario-empresas';

export default function PaginaEmpresas() {
  return (
    <>
      <h1>Empresas</h1>
      <p>Busca de empresas: descreva o público numa frase, confira os filtros e busque no CNPJá.</p>
      <FormularioEmpresas />
    </>
  );
}
