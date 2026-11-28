import { Component, type ReactNode } from 'react';

interface Props { children: ReactNode; label?: string; resetKey?: unknown; compact?: boolean }
interface State { error: Error | null; key: unknown }

/** Impede que um erro em uma parte da interface derrube o aplicativo inteiro. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    if (props.resetKey !== state.key) return { error: null, key: props.resetKey };
    return null;
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.compact) return <div className="visual-msg error">Erro ao exibir: {this.state.error.message}</div>;
    return (
      <div className="empty-view">
        <h2>Algo deu errado{this.props.label ? ` em ${this.props.label}` : ''}</h2>
        <p className="muted">{this.state.error.message}</p>
        <button className="btn primary" onClick={() => this.setState({ error: null })}>Tentar novamente</button>
      </div>
    );
  }
}
