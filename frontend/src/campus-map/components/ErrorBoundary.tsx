import { Component, type ErrorInfo, type ReactNode } from 'react'

export interface ErrorBoundaryProps {
  fallback: ReactNode | ((error: Error) => ReactNode)
  onError?: (error: Error) => void
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Error boundary kecil untuk peta 3D — dipakai di pohon DOM (kanvas gagal
 * dibuat) maupun di dalam adegan R3F (satu file GLB gagal dimuat → hanya
 * gedung itu yang jatuh ke placeholder).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[campus-map]', error, info.componentStack)
    this.props.onError?.(error)
  }

  render() {
    const { error } = this.state
    if (error) return typeof this.props.fallback === 'function' ? this.props.fallback(error) : this.props.fallback
    return this.props.children
  }
}
