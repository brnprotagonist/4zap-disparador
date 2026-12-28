import Link from 'next/link';
import { Vazio } from '@/components/ui';
import estilos from './not-found.module.css';

export default function NaoEncontrado() {
  return (
    <main className={`casca-centro ${estilos.pagina}`}>
      <Vazio
        icone="buscar"
        titulo="Página não encontrada"
        descricao="O endereço não existe ou não está disponível para a sua Conta."
        acoes={
          <Link href="/hoje" className={`ui-button ${estilos.acao}`} data-variant="primary">
            Ir para Hoje
          </Link>
        }
      />
    </main>
  );
}
