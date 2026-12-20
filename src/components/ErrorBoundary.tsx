import { TriangleAlert } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { GLOSSARY } from '../constants/labels'
import { resetDatabase } from '../services/db'

type ResetStatus = 'idle' | 'confirming' | 'working' | 'failed'

interface ErrorBoundaryState {
  hasError: boolean
  resetStatus: ResetStatus
}

const SECONDARY_BUTTON =
  'min-h-11 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60'

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, resetStatus: 'idle' }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true, resetStatus: 'idle' }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack)
  }

  retry = () => this.setState({ hasError: false, resetStatus: 'idle' })

  askToReset = () => this.setState({ resetStatus: 'confirming' })

  cancelReset = () => this.setState({ resetStatus: 'idle' })

  reset = async () => {
    this.setState({ resetStatus: 'working' })
    try {
      await resetDatabase()
      window.location.reload()
    } catch (error) {
      console.error(error)
      this.setState({ resetStatus: 'failed' })
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children

    const { resetStatus } = this.state
    const isConfirming = resetStatus === 'confirming' || resetStatus === 'working'

    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <TriangleAlert aria-hidden className="size-5" />
          </span>
          <h1 className="mt-4 text-lg font-bold text-slate-900">نمایش برنامه متوقف شد</h1>

          {isConfirming ? (
            <>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                همه اطلاعات ثبت‌شده در این مرورگر پاک می‌شود و داده‌های نمونه جای آن را می‌گیرد. ادامه
                می‌دهید؟
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={this.reset}
                  disabled={resetStatus === 'working'}
                  className="min-h-11 rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {resetStatus === 'working' ? 'در حال ریست…' : 'بله، ریست شود'}
                </button>
                <button
                  type="button"
                  onClick={this.cancelReset}
                  disabled={resetStatus === 'working'}
                  className={SECONDARY_BUTTON}
                >
                  انصراف
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                ابتدا «تلاش دوباره» را بزنید. اگر خطا تکرار شد، داده‌های آزمایشی را ریست کنید.
              </p>
              {resetStatus === 'failed' && (
                <p className="mt-2 text-sm leading-7 text-rose-700">
                  ریست انجام نشد. دسترسی مرورگر به حافظه محلی را بررسی کنید.
                </p>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={this.retry}
                  className="min-h-11 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
                >
                  تلاش دوباره
                </button>
                <button type="button" onClick={this.askToReset} className={SECONDARY_BUTTON}>
                  {GLOSSARY.resetDemoData}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }
}
