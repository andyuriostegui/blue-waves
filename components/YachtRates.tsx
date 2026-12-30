import { galleryRate } from '@/lib/bw-prices'
import type { Yacht } from '@/lib/yachts'

export default function YachtRates({ yacht, locale }: { yacht: Yacht; locale: string }) {
  const rate = galleryRate(yacht)
  const es = locale === 'es'
  if (!rate) return (
    <p className="text-sm text-zinc-600">
      {es ? 'Tarifa por confirmar' : 'Rate pending confirmation'}
    </p>
  )
  return (
    <section className="border-y border-slate-200 py-4 text-[#0A192F]">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]">
        {es ? 'Renta base' : 'Base charter'} · {rate.currency}
      </h3>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {Object.entries(rate.rates).map(([hours, price]) => (
          <div key={hours}>
            <dt className="text-xs text-zinc-600">{hours} {es ? 'horas' : 'hours'}</dt>
            <dd className="text-base font-semibold tabular-nums">${price?.toLocaleString('en-US')}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-zinc-700">
        {es
          ? `La renta cubre hasta ${rate.included} personas. El muelle se cobra aparte, $${rate.dockFee} MXN por persona.`
          : `Base rate covers up to ${rate.included} guests. Add $${rate.dockFee} MXN per guest for dock fees.`}
        {rate.max > rate.included && (es
          ? ` Cada pasajero extra paga $${rate.extraFee.toLocaleString('en-US')} MXN. Máximo ${rate.max} personas, sujeto a confirmación.`
          : ` Each additional guest costs $${rate.extraFee.toLocaleString('en-US')} MXN. Up to ${rate.max} guests, subject to approval.`)}
      </p>
    </section>
  )
}
