import type { Metadata } from 'next'
export const metadata: Metadata = {
  title: 'Goat Lips • Back Deck Rush',
  description: 'Serve the back deck at Goat Lips in Pensacola.',
  icons: { icon: '/assets/icon.svg' }
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
