const TEXT = 'font-serif text-[17px] leading-[1.8] text-fg-muted'
export const sectionId = (section, index) => section.id || `seccion-${index + 1}`

/** Tabla con su propio desplazamiento: en el móvil no ensancha la página. */
function DataTable({ table, label }) {
  return <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-xl border border-line my-5">
    <table className="w-full min-w-[30rem] text-left font-body text-sm">
      <thead className="bg-surface-2 text-fg"><tr>{table.head.map(cell => <th key={cell} scope="col" className="px-4 py-3 font-semibold">{cell}</th>)}</tr></thead>
      <tbody>{table.rows.map(row => <tr key={row[0]} className="border-t border-line align-top">
        {row.map((cell, index) => index === 0
          ? <th key={index} scope="row" className="px-4 py-3 font-semibold text-fg">{cell}</th>
          : <td key={index} className="px-4 py-3 text-fg-muted">{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}

/** Cuerpo por secciones, común a guías, páginas informativas y artículos. */
export default function ArticleSections({ sections }) {
  return <div className="space-y-10">
    {sections.map((section, index) => <section key={sectionId(section, index)} id={sectionId(section, index)} className="scroll-mt-28">
      <h2 className="font-display font-bold text-xl mb-4">{section.h}</h2>
      {section.p?.map(paragraph => <p key={paragraph} className={`${TEXT} mb-4`}>{paragraph}</p>)}
      {section.list && <ul className={`${TEXT} list-disc pl-6 space-y-2 mb-4 marker:text-brand-fg`}>{section.list.map(item => <li key={item}>{item}</li>)}</ul>}
      {section.table && <DataTable table={section.table} label={section.h} />}
      {section.after?.map(paragraph => <p key={paragraph} className={`${TEXT} mb-4`}>{paragraph}</p>)}
      {section.links && <ul className="space-y-3 font-body text-sm mt-5">{section.links.map(link => <li key={link.href}>
        <a href={link.href} rel={link.href.startsWith('http') ? 'noopener noreferrer' : undefined} className="text-brand-fg underline underline-offset-4 break-words">{link.label}</a>
      </li>)}</ul>}
    </section>)}
  </div>
}
