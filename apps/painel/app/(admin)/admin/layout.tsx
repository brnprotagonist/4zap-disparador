import type { ReactNode } from 'react';
import { exigirAdminOuNotFound } from '@/lib/admin/guarda';
import estilos from './admin.module.css';

export const dynamic = 'force-dynamic';

// Layout próprio, sem as abas do painel: /admin aparece só no menu do Perfil de quem é admin.
export default async function LayoutAdmin({ children }: { children: ReactNode }) {
  await exigirAdminOuNotFound();
  return <main className={estilos.shell}>{children}</main>;
}
