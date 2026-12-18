-- O vínculo usuário–Conta só nasce pelo SQL Editor ou pela service_role.
-- As políticas de insert/update/delete da 0001 deixavam um usuário
-- autenticado se vincular a qualquer Conta e ler os dados dela. A 0001 já
-- está aplicada no projeto 4zap, por isso a correção vem numa migration
-- nova. O usuário continua vendo os próprios vínculos (política de select).
drop policy if exists conta_usuarios_insert_do_usuario on public.conta_usuarios;
drop policy if exists conta_usuarios_update_do_usuario on public.conta_usuarios;
drop policy if exists conta_usuarios_delete_do_usuario on public.conta_usuarios;

revoke insert, update, delete on public.conta_usuarios from authenticated, anon;
