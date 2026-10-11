import styles from "./FeatureHighlights.module.scss"

const features = [
  {
    number: '01',
    title: 'Ask anything',
    description:
      'Understand architecture, trace logic, and get answers grounded in your code.',
    icon: '✳',
  },
  {
    number: '02',
    title: 'Explore structure',
    description:
      'Navigate folders, files, and relationships without losing your place.',
    icon: '⌘',
  },
  {
    number: '03',
    title: 'Read with context',
    description:
      'See what a file does, how it connects, and where to look next.',
    icon: '‹›',
  },
]

export function FeatureHighlights() {
  return (
    <section
      aria-label="How RepoMind helps you"
      className={styles.rmFeatures}
      id="how-it-works"
    >
      {features.map(({ number, title, description, icon }) => (
        <article className={styles.rmFeatureCard} key={number}>
          <div className={styles.rmFeatureTopline}>
            <span className={styles.rmFeatureNumber}>{number}</span>
            <span aria-hidden="true" className={styles.rmFeatureIcon}>
              {icon}
            </span>
          </div>
          <h2>{title}</h2>
          <p>{description}</p>
        </article>
      ))}
    </section>
  )
}
