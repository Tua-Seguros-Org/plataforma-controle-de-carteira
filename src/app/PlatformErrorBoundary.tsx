import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from '@/components/tua';

type Props = {
  children: ReactNode;
  /** Quando muda (ex.: troca de seção), limpa o erro e tenta renderizar de novo. */
  resetKey?: string;
};

type State = { error: Error | null };

/** Fallback de erro da área de conteúdo: mostra ErrorState em vez de uma tela branca. */
export class PlatformErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro ao renderizar a seção da plataforma', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorState
          title="Não foi possível abrir esta seção"
          description="Algo deu errado ao montar a tela. Tente novamente; se continuar, recarregue a página."
          error={this.state.error}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}
