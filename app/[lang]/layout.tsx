import { notFound } from 'next/navigation'
import Script from 'next/script'
import { LocaleProvider } from '@/components/LocaleProvider'
import { getDictionary, hasLocale, LOCALES } from '@/lib/i18n'

// Agente "Mar" en Chatbase. Para apagarlo: Chatbase > Channels > Chat bubble.
const CHATBASE_ID = 'jogDb0HtH4dKBPMJhEMH6'

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }))
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ lang: string }>
}) {
  const { lang } = await params
  if (!hasLocale(lang)) notFound()

  const dict = getDictionary(lang)

  return (
    <LocaleProvider locale={lang} dict={dict}>
      {children}
      <Script id="chatbase-loader" strategy="lazyOnload">
        {`
          (function () {
            if (!window.chatbase || window.chatbase('getState') !== 'initialized') {
              window.chatbase = (...args) => {
                if (!window.chatbase.q) window.chatbase.q = [];
                window.chatbase.q.push(args);
              };
              window.chatbase = new Proxy(window.chatbase, {
                get(target, prop) {
                  if (prop === 'q') return target.q;
                  return (...args) => target(prop, ...args);
                },
              });
            }
            if (document.getElementById('${CHATBASE_ID}')) return;
            const s = document.createElement('script');
            s.src = 'https://www.chatbase.co/embed.min.js';
            s.id = '${CHATBASE_ID}';
            s.domain = 'www.chatbase.co';
            document.body.appendChild(s);
          })();
        `}
      </Script>
    </LocaleProvider>
  )
}
