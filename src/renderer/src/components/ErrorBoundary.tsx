import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

export default class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash">
        <h3>O editor travou</h3>
        <pre>{this.state.error.message}</pre>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          Tentar de novo
        </button>
      </div>
    )
  }
}
