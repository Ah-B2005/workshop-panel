import { lazy, Suspense, useEffect, type ComponentType } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { PageFallback } from './components/PageFallback'
import { ToastProvider } from './components/Toast'
import { AppProvider } from './context/AppContext'
import { useApp } from './context/useApp'
import type { AppRoute } from './types'
import { LoginView } from './views/LoginView'

type PageModule = Promise<{ default: ComponentType }>

/** Each page is its own chunk, loaded when first opened (and prefetched once the app is idle). */
const PAGE_LOADERS: Record<AppRoute, () => PageModule> = {
  dashboard: () => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
  calendar: () => import('./pages/CalendarPage').then((module) => ({ default: module.CalendarPage })),
  content: () => import('./pages/ContentHubPage').then((module) => ({ default: module.ContentHubPage })),
  sales: () => import('./pages/SalesFinancePage').then((module) => ({ default: module.SalesFinancePage })),
  website: () => import('./pages/WebsiteProjectPage').then((module) => ({ default: module.WebsiteProjectPage })),
  wednesdays: () => import('./pages/WednesdaysWikiPage').then((module) => ({ default: module.WednesdaysWikiPage })),
}

const VIEWS: Record<AppRoute, ComponentType> = {
  dashboard: lazy(PAGE_LOADERS.dashboard),
  calendar: lazy(PAGE_LOADERS.calendar),
  content: lazy(PAGE_LOADERS.content),
  sales: lazy(PAGE_LOADERS.sales),
  website: lazy(PAGE_LOADERS.website),
  wednesdays: lazy(PAGE_LOADERS.wednesdays),
}

/**
 * Warms the other pages' chunks in idle time, so switching pages later never waits on the network. Only
 * behind the login: the sign-in screen never pulls in the panel's pages.
 */
function usePrefetchPages(isSignedIn: boolean) {
  useEffect(() => {
    if (!isSignedIn) return
    const prefetch = () => {
      for (const load of Object.values(PAGE_LOADERS)) void load().catch(() => undefined)
    }
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(prefetch, { timeout: 4000 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = window.setTimeout(prefetch, 1500)
    return () => window.clearTimeout(timer)
  }, [isSignedIn])
}

function AppShell() {
  const { currentUser, route } = useApp()
  usePrefetchPages(currentUser !== null)
  if (!currentUser) return <LoginView />

  const View = VIEWS[route]
  // Suspense sits inside <main> (Layout's children), so the sidebar and header never flash while a page loads.
  return (
    <Layout>
      <Suspense fallback={<PageFallback />}>
        <View />
      </Suspense>
    </Layout>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}
