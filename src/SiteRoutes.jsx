import { Routes, Route } from 'react-router-dom'
import App from './App'
import ArticlePage from './pages/ArticlePage'
import DocumentPage from './pages/DocumentPage'
import NotFoundPage from './pages/NotFoundPage'
import AppWaitlistPage from './pages/AppWaitlistPage'
import NewsPage from './pages/NewsPage'
import ExplainerPage from './pages/ExplainerPage'
import { DOCUMENT_PAGES } from './data/routes'

export default function SiteRoutes() {
  return <Routes>
    <Route path="/" element={<App initialLang="es" />} />
    <Route path="/en" element={<App initialLang="en" />} />
    <Route path="/blog/:slug" element={<ArticlePage lang="es" />} />
    <Route path="/en/blog/:slug" element={<ArticlePage lang="en" />} />
    <Route path="/velora" element={<AppWaitlistPage lang="es" />} />
    <Route path="/en/velora" element={<AppWaitlistPage lang="en" />} />
    <Route path="/noticias" element={<NewsPage lang="es" />} />
    <Route path="/en/news" element={<NewsPage lang="en" />} />
    <Route path="/studio/explainer/:topic" element={<ExplainerPage />} />
    {DOCUMENT_PAGES.map(page => <Route key={page.path} path={page.path} element={<DocumentPage page={page} />} />)}
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
