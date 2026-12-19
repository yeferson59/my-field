import { reportHtml, type Report } from '@/lib/report'

/** Browser preview: opens the same document in another tab, where it can be printed. */
export async function shareReport(report: Report): Promise<void> {
  const html = reportHtml(report, '@page { size: letter; margin: 48px }')
  window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })))
}
