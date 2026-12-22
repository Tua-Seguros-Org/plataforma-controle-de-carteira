import { toast } from 'sonner';

/**
 * Avisos padronizados do kit executivo, sobre o sonner (já montado em AppProviders).
 * Formato único: frase curta, no passado, com ponto final; detalhe opcional depois.
 * Use depois que a ação der certo (salvar, editar, testar, exportar).
 *
 * @example avisarFeito('Acesso salvo.', 'O próximo login valida a credencial.');
 */
export function avisarFeito(titulo: string, detalhe?: string) {
  toast.success(detalhe ? `${titulo} ${detalhe}` : titulo);
}

/** Aviso sem erro nem confirmação de gravação, ex.: lista vazia na exportação. */
export function avisarInfo(titulo: string, detalhe?: string) {
  toast.info(detalhe ? `${titulo} ${detalhe}` : titulo);
}

/** Falha de ação: título do kit + mensagem da API, quando houver. */
export function avisarErro(titulo: string, erro?: unknown) {
  const mensagem = erro instanceof Error ? erro.message : typeof erro === 'string' ? erro : '';
  toast.error(mensagem ? `${titulo} ${mensagem}` : titulo);
}
