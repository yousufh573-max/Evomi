import type { ReactNode } from 'react';
import { Banner } from '@/ui/Feedback';
import styles from './legal.module.css';

export interface LegalSection {
  id: string;
  title: string;
  /** A shorter name for the list of sections, when the heading is long. */
  short?: string;
  body: ReactNode;
}

/** One legal document: title, date, the list of sections, and the sections themselves. */
export function LegalPage({ title, lede, updated, sections }: {
  title: string;
  lede: ReactNode;
  /** The date the text last changed, shown as written and machine-readable as `iso`. */
  updated: { label: string; iso: string };
  sections: LegalSection[];
}) {
  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lede}>{lede}</p>
        <p className={styles.updated}>Last updated <time dateTime={updated.iso}>{updated.label}</time></p>
        {/* Reviewer note kept from the first draft: remove once counsel has approved the text. */}
        <Banner tone="info" live={false} title="Draft for review">
          This text has not yet been checked by legal counsel. It should be reviewed before launch.
        </Banner>
      </header>
      <div className={styles.body}>
        <nav className={styles.toc} aria-labelledby="legal-toc-title">
          <h2 id="legal-toc-title" className={styles.tocTitle}>On this page</h2>
          <ol className={styles.tocList}>
            {sections.map((section) => (
              <li key={section.id}><a href={`#${section.id}`}>{section.short ?? section.title}</a></li>
            ))}
          </ol>
        </nav>
        <article className={styles.article}>
          {sections.map((section) => (
            <section key={section.id} id={section.id} className={styles.section} aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
