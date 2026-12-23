import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CornerDownLeft,
  FileText,
  KeyRound,
  Play,
  Search,
  Send,
  SquareKanban,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Kbd, avisarErro, avisarFeito } from '@/components/tua';
import { buscarGlobal, iniciarD10, type D10BuscaItem } from '@/features/d10/api';
import { portaisCall } from '@/features/portais/api';
import { useHoje } from '@/features/hoje/hoje';
import { cn } from '@/lib/utils';
import { PLATFORM_SECTIONS } from './platformSections';

export type PaletaProps = { open: boolean; onOpenChange: (open: boolean) => void };

type Grupo = 'Ir para' | 'Visões' | 'Ações' | 'Contratos e credenciais';

type Opcao = {
  id: string;
  grupo: Grupo;
  titulo: string;
  detalhe?: string;
  icone: LucideIcon;
  /** Palavras (sem acento, minúsculas) usadas para filtrar comandos. Vazio nos resultados da busca. */
  palavras: string;
  executar: () => void | Promise<void>;
};

const GRUPO_ORDEM: Grupo[] = ['Ir para', 'Visões', 'Ações', 'Contratos e credenciais'];

/** Tira acentos e caixa para comparar em pt-BR. */
function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function rotuloTipo(tipo: D10BuscaItem['tipo']) {
  return tipo === 'contrato' ? 'Contrato' : 'Credencial';
}

/**
 * Paleta de comandos (⌘K / Ctrl+K): abre seções e visões filtradas, executa ações
 * (Rodar D-10, Enviar pendências ao Galt) e busca contratos e credenciais pela RPC
 * `busca`. Navegação por teclado (↑ ↓ Enter Esc), foco preso no diálogo e rótulos em pt-BR.
 */
export function CommandPalette({ open, onOpenChange }: PaletaProps) {
  const navigate = useNavigate();
  const { atualizar } = useHoje();
  const baseId = useId();
  const listId = `${baseId}-lista`;
  const [termo, setTermo] = useState('');
  const [ativo, setAtivo] = useState(0);
  const [resultados, setResultados] = useState<D10BuscaItem[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const seq = useRef(0);
  const listaRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTermo('');
    setAtivo(0);
    setResultados([]);
    setBuscando(false);
  }, [open]);

  const ir = useCallback(
    (to: string) => {
      onOpenChange(false);
      navigate(to);
    },
    [navigate, onOpenChange],
  );

  const rodarD10 = useCallback(async () => {
    try {
      await iniciarD10();
      avisarFeito('D-10 iniciado.', 'Os logs aparecem em D-10.');
      void atualizar();
      ir('/plataforma?secao=d10');
    } catch (e) {
      avisarErro('Não foi possível rodar o D-10.', e);
      onOpenChange(false);
    }
  }, [atualizar, ir, onOpenChange]);

  const enviarGalt = useCallback(async () => {
    try {
      const r = await portaisCall<{ enviados: number }>('acessos.enviar_galt', {});
      avisarFeito(
        `${r.enviados} ${r.enviados === 1 ? 'pendência enviada' : 'pendências enviadas'} para o Galt.`,
        'O resultado volta no status de cada acesso e nos Logs.',
      );
      void atualizar();
    } catch (e) {
      avisarErro('Não foi possível enviar as pendências.', e);
    } finally {
      onOpenChange(false);
    }
  }, [atualizar, onOpenChange]);

  const comandos = useMemo<Opcao[]>(() => {
    const secoes: Opcao[] = PLATFORM_SECTIONS.map((s) => ({
      id: `secao-${s.id}`,
      grupo: 'Ir para',
      titulo: s.label,
      icone: s.icon,
      palavras: `ir abrir secao ${s.label} ${s.id}`,
      executar: () => ir(`/plataforma?secao=${s.id}`),
    }));
    const visoes: Opcao[] = [
      {
        id: 'visao-kanban',
        grupo: 'Visões',
        titulo: 'D-10 · Kanban de logins',
        detalhe: 'Logins da execução por etapa',
        icone: SquareKanban,
        palavras: 'd10 kanban logins etapa execucao quadro',
        executar: () => ir('/plataforma?secao=d10&visao=kanban'),
      },
      {
        id: 'visao-falhas',
        grupo: 'Visões',
        titulo: 'D-10 · Falhas de login',
        detalhe: 'Kanban filtrado por falha',
        icone: TriangleAlert,
        palavras: 'd10 falha falhas login erro recusado kanban',
        executar: () => ir('/plataforma?secao=d10&visao=kanban&status=falha'),
      },
      {
        id: 'visao-enviado',
        grupo: 'Visões',
        titulo: 'D-10 · Aguardando o Galt',
        detalhe: 'Logins enviados e ainda sem resultado',
        icone: CalendarClock,
        palavras: 'd10 aguardando galt enviado pendente login kanban',
        executar: () => ir('/plataforma?secao=d10&visao=kanban&status=enviado'),
      },
      {
        id: 'visao-portais-pendencia',
        grupo: 'Visões',
        titulo: 'Acessos · Com pendência',
        detalhe: 'Credenciais que precisam de correção ou novo teste',
        icone: KeyRound,
        palavras: 'acessos portais pendencia credencial situacao',
        executar: () => ir('/plataforma?secao=portais&situacao=pendencia'),
      },
    ];
    const acoes: Opcao[] = [
      {
        id: 'acao-rodar-d10',
        grupo: 'Ações',
        titulo: 'Rodar D-10',
        detalhe: 'Inicia a apuração de vencimentos agora',
        icone: Play,
        palavras: 'rodar iniciar executar d10 apuracao',
        executar: rodarD10,
      },
      {
        id: 'acao-enviar-galt',
        grupo: 'Ações',
        titulo: 'Enviar pendências ao Galt',
        detalhe: 'Pedidos de login automático para os acessos com pendência',
        icone: Send,
        palavras: 'enviar pendencia pendencias galt login automatico acessos',
        executar: enviarGalt,
      },
    ];
    return [...secoes, ...visoes, ...acoes];
  }, [enviarGalt, ir, rodarD10]);

  /* Busca global (RPC busca) com atraso curto: só a partir de 2 letras. */
  useEffect(() => {
    if (!open) return;
    const t = termo.trim();
    if (normalizar(t).length < 2) {
      seq.current += 1;
      setResultados([]);
      setBuscando(false);
      return;
    }
    setBuscando(true);
    const meu = ++seq.current;
    const timer = window.setTimeout(() => {
      buscarGlobal(t)
        .then((r) => {
          if (seq.current !== meu) return;
          setResultados(r.itens);
          setBuscando(false);
        })
        .catch(() => {
          if (seq.current !== meu) return;
          setResultados([]);
          setBuscando(false);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [termo, open]);

  const opcoes = useMemo<Opcao[]>(() => {
    const alvo = normalizar(termo);
    const palavras = alvo.split(/\s+/).filter(Boolean);
    const filtrados = palavras.length
      ? comandos.filter((c) => palavras.every((p) => c.palavras.includes(p)))
      : comandos;
    const daBusca: Opcao[] = resultados.map((item) => ({
      id: `busca-${item.tipo}-${item.id}`,
      grupo: 'Contratos e credenciais',
      titulo: item.titulo,
      detalhe: `${rotuloTipo(item.tipo)} · ${item.subtitulo}`,
      icone: item.tipo === 'contrato' ? FileText : KeyRound,
      palavras: '',
      executar: () => ir(`${item.rota}&q=${encodeURIComponent(item.termo)}`),
    }));
    return [...filtrados, ...daBusca];
  }, [comandos, ir, resultados, termo]);

  useEffect(() => {
    setAtivo(0);
  }, [termo]);

  const total = opcoes.length;
  const ativoSeguro = total === 0 ? 0 : Math.min(ativo, total - 1);
  const opcaoAtiva = total > 0 ? opcoes[ativoSeguro] : null;
  const optionId = (i: number) => `${baseId}-op-${i}`;

  useEffect(() => {
    if (!open || !opcaoAtiva) return;
    const el = document.getElementById(optionId(ativoSeguro));
    el?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativoSeguro, open, total]);

  async function escolher(opcao: Opcao) {
    if (ocupado) return;
    const ehAcao = opcao.grupo === 'Ações';
    if (!ehAcao) {
      void opcao.executar();
      return;
    }
    setOcupado(true);
    try {
      await opcao.executar();
    } finally {
      setOcupado(false);
    }
  }

  function aoTeclar(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (total > 0) setAtivo((ativoSeguro + 1) % total);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (total > 0) setAtivo((ativoSeguro - 1 + total) % total);
    } else if (event.key === 'Home' && total > 0) {
      event.preventDefault();
      setAtivo(0);
    } else if (event.key === 'End' && total > 0) {
      event.preventDefault();
      setAtivo(total - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (opcaoAtiva) void escolher(opcaoAtiva);
    }
  }

  const temBusca = normalizar(termo).length >= 2;

  let grupoAnterior: Grupo | null = null;
  const linhas: ReactNode[] = [];
  opcoes.forEach((opcao, i) => {
    if (opcao.grupo !== grupoAnterior) {
      grupoAnterior = opcao.grupo;
      linhas.push(
        <li
          key={`grupo-${opcao.grupo}`}
          role="presentation"
          className="mt-1.5 px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground first:mt-0"
        >
          {opcao.grupo}
        </li>,
      );
    }
    const Icone = opcao.icone;
    const selecionada = i === ativoSeguro;
    linhas.push(
      <li
        key={opcao.id}
        id={optionId(i)}
        role="option"
        aria-selected={selecionada}
        onMouseEnter={() => {
          if (i !== ativoSeguro) setAtivo(i);
        }}
        onClick={() => void escolher(opcao)}
        className={cn(
          'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm',
          selecionada ? 'bg-accent text-foreground' : 'text-foreground/90',
        )}
      >
        <Icone size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{opcao.titulo}</span>
          {opcao.detalhe && <span className="block truncate text-xs text-muted-foreground">{opcao.detalhe}</span>}
        </span>
        {selecionada && <CornerDownLeft size={13} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
      </li>,
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0" aria-describedby={`${baseId}-desc`}>
        <DialogTitle className="sr-only">Buscar ou agir</DialogTitle>
        <DialogDescription id={`${baseId}-desc`} className="sr-only">
          Busque contrato, operadora, cliente ou credencial, abra uma seção ou execute uma ação. Use as setas para
          navegar, Enter para abrir e Esc para fechar.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
          <Input
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={opcaoAtiva ? optionId(ativoSeguro) : undefined}
            aria-autocomplete="list"
            aria-label="Buscar ou agir"
            placeholder="Buscar ou agir…"
            autoComplete="off"
            spellCheck={false}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={aoTeclar}
            className="h-12 flex-1 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul
          ref={listaRef}
          id={listId}
          role="listbox"
          aria-label="Comandos e resultados"
          className="max-h-[54vh] overflow-y-auto p-1.5"
          onMouseDown={(e) => e.preventDefault()}
        >
          {linhas}
          {temBusca && buscando && linhas.length === 0 && (
            <li role="presentation" className="px-2.5 py-3 text-sm text-muted-foreground">
              Buscando…
            </li>
          )}
          {temBusca && !buscando && linhas.length === 0 && (
            <li role="presentation" className="px-2.5 py-3 text-sm text-muted-foreground">
              Nada encontrado para “{termo.trim()}”.
            </li>
          )}
          {!temBusca && resultados.length === 0 && linhas.length > 0 && (
            <li role="presentation" className="px-2.5 pb-1 pt-2 text-[11px] text-muted-foreground">
              Digite 2 letras para buscar contratos e credenciais.
            </li>
          )}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Kbd>
              <ArrowUp size={11} aria-hidden="true" />
            </Kbd>
            <Kbd>
              <ArrowDown size={11} aria-hidden="true" />
            </Kbd>
            navegar
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>Enter</Kbd> abrir
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>Esc</Kbd> fechar
          </span>
          {ocupado && <span role="status">Executando…</span>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
