import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { RepoMindMark } from '../../icons'

import styles from "./SiteHeader.module.scss"

interface SiteHeaderProps {
  children: ReactNode
}

export function SiteHeader({ children }: SiteHeaderProps) {
  return (
    <header className={styles.rmTopbar}>
      <Link aria-label="RepoMind home" className={styles.rmBrand} to="/">
        <RepoMindMark className={styles.rmBrandMark} />
        <span>repomind</span>
      </Link>
      {children}
    </header>
  )
}
