import type { ReactNode } from 'react';
import { exigirAdminOuNotFound } from '@/lib/admin/guarda';

export const dynamic = 'force-dynamic';

// Layout próprio, sem as abas do painel: /admin não aparece em nenhuma navegação.
export default async function LayoutAdmin({ children }: { children: ReactNode }) {
  await exigirAdminOuNotFound();
  return <main>{children}</main>;
}
