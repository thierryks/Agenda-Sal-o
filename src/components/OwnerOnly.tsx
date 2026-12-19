import type { ComponentType } from 'react';

import { Button, EmptyState, Screen } from '@/components/ui';
import { useDb, type Me } from '@/data/store';
import { goTab } from '@/lib/nav';

/**
 * Telas que só a dona (ou quem vê o financeiro do salão) usa. O servidor já recusa a
 * gravação; aqui a pessoa que abriu o endereço direto vê um aviso em vez da tela.
 */
export function restricted<P extends object>(Screen_: ComponentType<P>, allowed: (me: Me) => boolean = (me) => me.isOwner): ComponentType<P> {
  function Guarded(props: P) {
    const { me } = useDb();
    if (!allowed(me)) {
      return (
        <Screen>
          <EmptyState
            icon="lock"
            title="Só a dona do salão abre esta tela"
            description="Peça para a dona da conta mudar esta configuração ou liberar o seu acesso."
            action={<Button label="Voltar para o início" variant="secondary" onPress={() => goTab('/')} />}
          />
        </Screen>
      );
    }
    return <Screen_ {...props} />;
  }
  Guarded.displayName = `Restricted(${Screen_.displayName ?? Screen_.name ?? 'Tela'})`;
  return Guarded;
}

export const financeAll = (me: Me) => me.financeAccess === 'all';
