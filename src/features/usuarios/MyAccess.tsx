import { useState } from 'react';
import { toast } from 'sonner';
import { displayDate, type Catalog, type Detail } from './model';
import { EffectiveAccess } from './People';
import { ErrorNotice } from './shared';
import { useCommand } from './operations';
import { ConfirmDialog } from '@/components/tua';
import { Button } from '@/components/ui/button';

export function MyAccess({ me, catalog, refresh }: { me: Detail; catalog: Catalog; refresh: () => void }) {
  const [confirm, setConfirm] = useState('');
  const { pending, error, run } = useCommand();
  const proposal = me.transfer;
  const texto =
    confirm === 'accept'
      ? 'Ao aceitar, você assume a gestão de todos os usuários e o titular atual passa a membro.'
      : 'A proposta será encerrada e o titular atual será mantido.';
  return (
    <div className="grid min-w-0 gap-4">
      <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
        <h2 className="text-base font-semibold text-foreground">Permissões na TUA</h2>
        <ul className="list-disc pl-5 text-sm text-foreground">
          <li>Consultar meu vínculo e minhas carteiras</li>
          {me.capabilities.directory && <li>Consultar o diretório de usuários no meu alcance</li>}
          {me.capabilities.invite && <li>Convidar usuários autorizados</li>}
          {me.capabilities.audit && <li>Consultar o histórico no meu alcance</li>}
          {me.capabilities.owner && <li>Administrar perfis, delegações e titularidade</li>}
        </ul>
        <EffectiveAccess person={me} catalog={catalog} />
      </section>
      {proposal && (me.id === proposal.toId || me.id === proposal.fromId) && (
        <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold text-foreground">Transferência de titularidade</h2>
          <p className="text-sm text-foreground">
            {me.id === proposal.toId
              ? 'Você foi indicado para assumir a administração master da TUA.'
              : 'Sua proposta aguarda o aceite do destinatário.'}{' '}
            Prazo: {displayDate(proposal.expiresAt)}.
          </p>
          <div className="flex flex-wrap gap-2">
            {me.id === proposal.toId && (
              <Button type="button" onClick={() => setConfirm('accept')}>
                Aceitar titularidade
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setConfirm('cancel')}>
              {me.id === proposal.toId ? 'Recusar titularidade' : 'Cancelar proposta'}
            </Button>
          </div>
          <ErrorNotice error={error} />
          <ConfirmDialog
            open={Boolean(confirm)}
            onOpenChange={(open) => {
              if (!open && !pending) setConfirm('');
            }}
            title={
              confirm === 'accept' ? 'Aceitar a titularidade?' : 'Encerrar a proposta de transferência?'
            }
            description={
              <span className="grid gap-1.5">
                <span>{texto}</span>
                {error && (
                  <span role="alert" className="font-medium text-destructive">
                    {error}
                  </span>
                )}
              </span>
            }
            confirmLabel="Confirmar decisão"
            cancelLabel="Voltar"
            tone={confirm === 'cancel' ? 'destructive' : 'default'}
            loading={pending}
            onConfirm={() => {
              if (!confirm) return;
              void run('transfer.' + confirm, { id: proposal.id }, () => {
                setConfirm('');
                toast.success('Decisão registrada.');
                refresh();
              });
            }}
          />
        </section>
      )}
    </div>
  );
}
