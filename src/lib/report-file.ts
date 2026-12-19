import { Directory, File, Paths } from 'expo-file-system'
import { printToFileAsync } from 'expo-print'
import * as Sharing from 'expo-sharing'
import { Platform } from 'react-native'

import { reportHtml, type Report } from '@/lib/report'

const MARGIN = 48

/** Creates the PDF on the phone, offline, and opens the share menu (WhatsApp, Files, print…). */
export async function shareReport(report: Report, name: string): Promise<void> {
  // iPhone takes the margins as an option and Android as CSS. Both together would add up.
  const isIphone = Platform.OS === 'ios'
  const { uri } = await printToFileAsync({
    html: reportHtml(report, isIphone ? '' : `@page { margin: ${MARGIN}px }`),
    ...(isIphone
      ? { margins: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN } }
      : null),
  })
  const folder = new Directory(Paths.cache, 'reports')
  if (folder.exists) folder.delete() // older documents, already shared
  folder.create({ intermediates: true })
  // The printer gives it a random name. The one who receives it needs to know what it is.
  const printed = new File(uri)
  const file = new File(folder, `${name}.pdf`)
  await printed.copy(file)
  printed.delete()
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: 'Compartir las cuentas',
  })
}
